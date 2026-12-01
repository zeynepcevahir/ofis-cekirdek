// Ofis veri toplayıcı: hiçbir şeyi değiştirmez, yalnız okur. Claude token'ı harcamaz.
// Kaynaklar:
//   1. Masaüstü uygulamasının oturum kayıtları (başlık, klasör, son etkinlik, arşiv durumu)
//   2. ~/.claude/projects altındaki konuşma kayıtlarının (.jsonl) boyutu → devir alarmı
//   3. odalar.json (oturum → oda eşlemesi)
//   4. durum/*.md (her odanın sıradaki işleri, bekleyenler, son tarihler)

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bellekEsle } from './bellek.mjs';
import { MAC, TEK_BILGISAYAR, YEREL, KARSI, MAKINE_ADI, yolAnahtari, altinda, atomikYaz, ortakYazabilir, cakismaKopyalari, karsiOzeti, nabizSaatSupheli, MAKINE, tekYazici, karsiYaziyor, tekKipUyarisi, YAZICI_SECILMEDI, ikiKipBekliyor } from './makine.mjs';
import { KISI, kisiYolu } from './kisi.mjs';
import { takvimTopla } from './takvim.mjs';
import { yoldaOku, yoldaTopla } from './yolda.mjs';
import { temasTopla } from './gunluk.mjs';

// Sunucu dakikada bir bellek ölçer (bellek.mjs, PowerShell) ve sonucu buraya verir; topla() kendisi ölçmez.
let bellekSon = null;
export function bellekAyarla(b) { if (b) bellekSon = b; }

const KOK = path.dirname(fileURLToPath(import.meta.url));
const EV = os.homedir();
// Windows: %LOCALAPPDATA%\Claude-Data\<x>\claude-code-sessions; Mac: ~/Library/Application Support/<Claude|Claude-3p>/claude-code-sessions
const OTURUM_DEPOSU = MAC ? path.join(EV, 'Library', 'Application Support')
  : path.join(process.env.LOCALAPPDATA ?? path.join(EV, 'AppData', 'Local'), 'Claude-Data');
const PROJELER = path.join(EV, '.claude', 'projects');

// CLAUDE.md'deki devir kuralları
const MB = 1024 * 1024;
const ESIK = { uyariMB: 25, devirMB: 30 };
const CALISIYOR_MS = 3 * 60 * 1000;
const GUN = 24 * 60 * 60 * 1000;
const BOSTA_MS = 7 * GUN;      // bu kadar süredir dokunulmamış açık oturum arşiv adayıdır
const TAC = ['👑', '🏢'];   // yönetici simgeleri: oda yöneticisi 👑, bütün ofisin yöneticisi 🏢
// Mac'teki vekil yönetici: odanın işini Mac'te sürdürür, durum/agac/gelen dosyalarına yazmaz, iş bitince devir notu bırakır.
// Taç sayılmaz (tek taç kuralına girmez); asıl yönetici Windows'taki 👑'dir.
const VEKIL = '🛟';

function guvenliOku(dosya) {
  try { return fs.readFileSync(dosya, 'utf8'); } catch { return null; }
}

// --- 1. Oturum kayıtları --------------------------------------------------
function oturumDosyalari() {
  const sonuc = [];
  // Her klasör okuması ayrı ayrı korunur: okunamayan (izinsiz, o an silinen) tek klasör ötekileri düşürmez.
  const oku = (klasor, secenek) => { try { return fs.readdirSync(klasor, secenek); } catch { return []; } };
  for (const h of oku(OTURUM_DEPOSU, { withFileTypes: true })) {
    if (!h.isDirectory()) continue;
    const kok = path.join(OTURUM_DEPOSU, h.name, 'claude-code-sessions');
    // claude-code-sessions/<hesap>/<kurulum>/local_*.json
    for (const a of oku(kok, { withFileTypes: true })) {
      if (!a.isDirectory()) continue;
      for (const b of oku(path.join(kok, a.name), { withFileTypes: true })) {
        if (!b.isDirectory()) continue;
        const klasor = path.join(kok, a.name, b.name);
        const dosyalar = oku(klasor).filter(f => f.startsWith('local_') && f.endsWith('.json')).map(f => path.join(klasor, f));
        // Eski hesap/kurulum klasörleri (30 gündür hiçbir oturumu değişmemiş) uygulamada görünmez; sayılmaz.
        const enYeni = Math.max(0, ...dosyalar.map(f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }));
        if (Date.now() - enYeni > 30 * GUN) continue;
        sonuc.push(...dosyalar);
      }
    }
  }
  return sonuc;
}

// Oturum kaydının alanları türüyle denetlenir: Claude uygulaması bir alanın türünü değiştirirse (ör. title sayı olur)
// bozuk kayıt atlanır ve sayılır (saglikDenetimi uyarır); bütün tur düşmez.
// Dönen: kayıt nesnesi, okunamadıysa null (dosya o an yazılıyor/silinmiş), biçimi bozuksa { bozuk: 'neden' }.
const zamanCevir = x => typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? (/^\d+$/.test(x.trim()) ? Number(x) : Date.parse(x)) : NaN;
function oturumOku(dosya) {
  const ham = guvenliOku(dosya);
  if (!ham) return null;
  let j;
  try { j = JSON.parse(ham); } catch { return { bozuk: 'JSON çözülemedi' }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { bozuk: 'nesne değil' };
  if (typeof j.sessionId !== 'string' || !j.sessionId) return { bozuk: 'sessionId' };
  if (j.title != null && typeof j.title !== 'string') return { bozuk: 'title' };
  if (j.cwd != null && typeof j.cwd !== 'string') return { bozuk: 'cwd' };
  if (j.cliSessionId != null && typeof j.cliSessionId !== 'string') return { bozuk: 'cliSessionId' };
  const olusturma = j.createdAt == null ? 0 : zamanCevir(j.createdAt);
  const son = j.lastActivityAt == null ? olusturma : zamanCevir(j.lastActivityAt);
  if (!Number.isFinite(son)) return { bozuk: 'lastActivityAt' };
  return {
    id: j.sessionId,
    cli: j.cliSessionId ?? null,
    baslik: j.title ?? '(adsız)',
    klasor: j.cwd ?? '',
    sonEtkinlik: son,
    olusturma: Number.isFinite(olusturma) ? olusturma : 0,
    arsiv: !!j.isArchived,
    model: typeof j.model === 'string' ? j.model : null,
  };
}

// --- 2. Konuşma kaydı boyutu --------------------------------------------
const kodla = k => k.replace(/[^A-Za-z0-9]/g, '-');
let projeKlasorleri = null;
function kayitYolu(o) {
  if (!o.cli) return null;
  const dogrudan = path.join(PROJELER, kodla(o.klasor), o.cli + '.jsonl');
  if (fs.existsSync(dogrudan)) return dogrudan;
  projeKlasorleri ??= (() => { try { return fs.readdirSync(PROJELER); } catch { return []; } })();
  for (const d of projeKlasorleri) {
    const y = path.join(PROJELER, d, o.cli + '.jsonl');
    if (fs.existsSync(y)) return y;
  }
  return null;
}

// Kaydın son 64 KB'ındaki en son "timestamp" alanı = son gerçek mesajın zamanı.
// Satırlar JSON olarak çözülür; yalnız gerçek kullanıcı/asistan mesajlarının zamanı sayılır (araç çıktısının içindeki
// "timestamp" ya da ayar satırları yanıltmaz). Son 64 KB'ta mesaj yoksa (çok büyük araç çıktısı) son 1 MB'a bakılır.
// Dosya boyutu değişmedikçe sonuç önbellekten gelir.
const zamanOnbellek = new Map();
// Son toplamadaki oturum → konuşma kaydı yolu (devir.mjs okur)
let kayitHaritasi = new Map();
export const kayitlar = () => kayitHaritasi;
// Son 24 saatte arşivlenmiş oturumlar (devir.mjs: iş bitip hemen arşivlenen Mac oturumunun notu kaybolmasın)
let arsivListesi = [];
export const sonArsivlenenler = () => arsivListesi;
function sonMesajZamani(dosya, boyut) {
  if (!boyut) return 0;
  const onceki = zamanOnbellek.get(dosya);
  if (onceki && onceki.boyut === boyut) return onceki.t;
  let girdiler = kuyrukSatirlari(dosya, boyut, 64 * 1024);
  if (!girdiler.length && boyut > 64 * 1024) girdiler = kuyrukSatirlari(dosya, boyut, 1024 * 1024);
  const t = girdiler.length ? Date.parse(girdiler.at(-1).timestamp) || 0 : 0;
  zamanOnbellek.set(dosya, { boyut, t });
  return t;
}

// --- 3. "Sıra sende": oturum kullanıcının cevabını mı bekliyor? ---------
// Kaydın sonundaki son gerçek mesaja bakılır (yan zincirler, ekler, istek kopyaları atlanır):
//   soru: Claude turu bir soruyla bitirmiş: AskUserQuestion, wrap_up'ta "ask" ya da son cümle "?" ile bitiyor
//   onay: Claude bir araç çağırmış, ONAY_MS'dir sonuç gelmemiş: büyük olasılıkla izin bekliyor
// Sonuç (dosya boyutu değişmedikçe) önbellekte tutulur; büyük kayıtlarda yalnız son kısım okunur.
const ONAY_MS = 5 * 60 * 1000;
const bekleyisOnbellek = new Map();
export function kuyrukSatirlari(dosya, boyut, uzunluk) {
  const n = Math.min(boyut, uzunluk);
  const tampon = Buffer.alloc(n);
  const fd = fs.openSync(dosya, 'r');
  try { fs.readSync(fd, tampon, 0, n, boyut - n); } finally { fs.closeSync(fd); }
  const satirlar = tampon.toString('utf8').split('\n');
  if (n < boyut) satirlar.shift(); // yarım ilk satır
  const sonuc = [];
  for (const l of satirlar) {
    if (!l.startsWith('{"') || !(l.includes('"type":"assistant"') || l.includes('"type":"user"'))) continue;
    // Alan türleri denetlenir (bozuk satır atlanır): message nesne, content metin ya da dizi, zaman metin.
    try {
      const j = JSON.parse(l), c = j?.message?.content;
      if ((j.type !== 'user' && j.type !== 'assistant') || j.isSidechain || !j.message || typeof j.message !== 'object') continue;
      if ((c != null && typeof c !== 'string' && !Array.isArray(c)) || (j.timestamp != null && typeof j.timestamp !== 'string')) continue;
      if (Array.isArray(c)) j.message.content = c.filter(b => b && typeof b === 'object');
      sonuc.push(j);
    } catch {}
  }
  return sonuc;
}
// Kullanıcının kendi yazdığı mesaj mı? (başka oturumdan gelen mesaj origin.kind = "peer", araç sonucu, sistem notu değil)
export function insanMi(j) {
  if (j.type !== 'user') return false;
  if (j.isCompactSummary) return false; // bağlam özeti "human" kökenli yazılır ama senin mesajın değildir
  const koken = j.origin?.kind ?? j.turnOrigin;
  if (koken) return koken === 'human';
  if (j.isMeta) return false;
  const c = j.message.content;
  if (typeof c === 'string') return !c.startsWith('<');
  return Array.isArray(c) && c.some(b => b.type === 'text' && b.text && !b.text.startsWith('<')) && !c.some(b => b.type === 'tool_result');
}
export const kisalt = (t, n = 160) => { t = String(t ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// Metni cümlelere böler. Kısaltma ("s.", "c.", "Dr.", "vb."), sayı ("1.", "3.2") ve tek harften sonra bölmez.
export function cumleler(metin) {
  // Markdown işaretleri silinir; kelime içindeki alt çizgi (dosya adı: Vize_Odevi.docx) korunur.
  const t = String(metin ?? '').replace(/[*`#>]+/g, '').replace(/(^|\s)_+|_+(?=\s|$|[.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  const sonuc = []; let bas = 0;
  for (const m of t.matchAll(/[.!?:](?=\s+[«"“(]?[A-ZÇĞİÖŞÜÂÎÛ0-9])/g)) {
    const onceki = t.slice(bas, m.index).split(' ').at(-1) ?? '';
    if (m[0] === '.' && (onceki.length <= 3 || /^\d+$/.test(onceki) || /^(vb|vs|bkz|yy|çev|haz|nşr|ör)$/i.test(onceki))) continue;
    sonuc.push(t.slice(bas, m.index + 1).trim()); bas = m.index + 1;
  }
  const kalan = t.slice(bas).trim(); if (kalan) sonuc.push(kalan);
  return sonuc;
}
// Son cümle soru mu? ("?" sonrasındaki kapanış işaretleri ve kısa ek not "(…)" hoş görülür.)
// Dönen: { soru, baglam } — bağlam, sorudan önceki cümle (ör. "okuyayım mı?" neyi okuyacağını söyler).
function sonSoru(metin) {
  const c = cumleler(metin);
  if (!c.length) return null;
  let i = c.length - 1;
  if (/^\(.{0,80}\)\.?$/.test(c[i]) && i > 0) i--; // "...edeyim mi? (5 dosya etkilenir.)"
  const soru = c[i].replace(/[)"”»\s]+$/, '');
  if (!soru.endsWith('?')) return null;
  return { soru: kisalt(soru), baglam: i > 0 ? kisalt(baglamCumlesi(c, i - 1), 200) : null };
}
// Bağlam cümlesi ":" ile bitiyorsa (ör. "Yazım iskeleti hazır:") tek başına bir şey söylemez: arkasındaki cümle eklenir.
function baglamCumlesi(c, i) {
  let t = c[i];
  if (t?.endsWith(':') && c[i + 1] && !c[i + 1].endsWith('?')) t += ' ' + c[i + 1];
  if (t?.endsWith(':') && i > 0) t = c[i - 1] + ' ' + t; // arkası soru ise öncesi alınır
  return t;
}
function bekleyisOku(dosya, boyut, simdi) {
  const onceki = bekleyisOnbellek.get(dosya);
  let girdiler, insan;
  if (onceki && onceki.boyut === boyut) ({ girdiler, insan } = onceki);
  else {
    girdiler = kuyrukSatirlari(dosya, boyut, 512 * 1024);
    let genisOkundu = false;
    if (!girdiler.length && boyut > 512 * 1024) { girdiler = kuyrukSatirlari(dosya, boyut, 4 * 1024 * 1024); genisOkundu = true; }
    // Son insan mesajının zamanı; okunan kuyrukta yoksa kuyruğun başından eski demektir (üst sınır olarak o alınır).
    let insanlar = girdiler.filter(insanMi);
    let bas = girdiler[0]?.timestamp;
    if (!insanlar.length && boyut > 512 * 1024 && !genisOkundu) { // uzun bir Claude turu: senin mesajın daha geride, 4 MB'a bak
      const genis = kuyrukSatirlari(dosya, boyut, 4 * 1024 * 1024);
      insanlar = genis.filter(insanMi); bas = genis[0]?.timestamp ?? bas;
    }
    insan = insanlar.length ? Date.parse(insanlar.at(-1).timestamp) || 0 : -(Date.parse(bas) || 0);
    girdiler = girdiler.slice(-60);
    bekleyisOnbellek.set(dosya, { boyut, girdiler, insan });
  }
  return { insan, bekliyor: girdiler.length ? bekleyisBul(girdiler, simdi) : null };
}
// Araç adları teknik; panoda gündelik Türkçe karşılığı yazılır.
function aracAdi(ad) {
  const a = ad.replace(/^mcp__[^_]+(?:_[^_]+)*?__/, '');
  if (/^(Bash|PowerShell|run_in_terminal)$/.test(a)) return 'bir komut çalıştırmak';
  if (/^(Edit|Write|NotebookEdit)$/.test(a)) return 'bir dosyayı değiştirmek';
  if (/^(WebFetch|WebSearch|navigate|computer|browser_batch)$/.test(a) || /chrome|Browser/.test(ad)) return 'tarayıcıda işlem yapmak';
  if (/session|SendMessage/.test(ad)) return 'başka bir oturumla ilgili işlem';
  return 'bir işlem';
}
function bekleyisBul(girdiler, simdi) {
  const son = girdiler.at(-1);
  const zaman = Date.parse(son.timestamp) || 0;
  const bloklar = j => Array.isArray(j.message.content) ? j.message.content : [{ type: 'text', text: String(j.message.content ?? '') }];
  if (son.type === 'user') return null; // kullanıcı ya da araç sonucu son sözde: Claude çalışıyor ya da yarıda kalmış
  // kesin: Claude açıkça karar istedi (soru kutusu, sonraki adım kutusundaki soru, araç onayı).
  // kesin değil ("belki"): yalnız son cümlesi "?" ile bitiyor; nezaket/sohbet sorusu da olabilir.
  const araclar = bloklar(son).filter(b => b.type === 'tool_use');
  if (araclar.length) {
    const sor = araclar.find(b => b.name === 'AskUserQuestion');
    if (sor) {
      const q = sor.input?.questions?.[0];
      const secenek = (q?.options ?? []).map(o => o.label).filter(Boolean).slice(0, 4).join(' / ');
      return { tur: 'soru', kesin: true, metin: kisalt(q?.question ?? 'Bir soru soruyor'), baglam: secenek ? kisalt(`Seçenekler: ${secenek}`, 200) : null, zaman };
    }
    if (simdi - zaman > ONAY_MS) return { tur: 'onay', kesin: true, metin: `${aracAdi(araclar[0].name)} için onayını bekliyor olabilir`, baglam: null, zaman };
    return null;
  }
  // Tur metinle bitti: aynı turdaki wrap_up sorusuna, yoksa son cümleye bak.
  let sonMetin = null;
  tur: for (let i = girdiler.length - 1; i >= 0; i--) {
    const g = girdiler[i];
    if (g.type === 'user') { if (insanMi(g) || g.origin) break; continue; } // turun başı
    for (const b of bloklar(g).slice().reverse()) {
      if (b.type === 'text' && b.text?.trim() && sonMetin == null) sonMetin = b.text;
      if (b.type === 'tool_use' && /wrap_up$/.test(b.name) && b.input?.ask) {
        const rc = cumleler(b.input.recap ?? '');
        const ozet = rc.length ? baglamCumlesi(rc, 0) : null; // sonraki adım kutusunun özeti bağlam olur
        return { tur: 'soru', kesin: true, metin: kisalt(b.input.ask), baglam: ozet ? kisalt(ozet, 200) : null, zaman };
      }
      if (b.type === 'tool_use' && b.name === 'AskUserQuestion') break tur; // cevaplanmış eski soru: daha geriye bakılmaz
    }
  }
  const s = sonSoru(sonMetin);
  return s ? { tur: 'soru', kesin: false, metin: s.soru, baglam: s.baglam, zaman } : null;
}

// --- 4. Durum dosyası ----------------------------------------------------
// Biçim:  "anahtar: değer" satırları, "- [ ] iş" / "- [x] iş" listeleri, gerisi serbest not.
// Durum dosyası yalnız durum/ altında olabilir (odalar.json OneDrive'dan gelir, güvenilmez sayılır): "..", mutlak yol ya da
// dışarıyı gösteren sembolik bağ okunmaz. durum/ kökünün kendisi de bağ olamaz: gerçek yolu, gerçek Ofis klasörünün
// "durum" alt klasörü olmalı. Dosya (ya da ara klasörü) henüz yoksa var olan en yakın üst klasörün gerçek yolu denetlenir.
// durum/ hiç yoksa yalnız yol denetlenir (okunacak bir şey yok; açan araç gerçek klasör olarak açar).
const icindeMi = (kok, yol) => { const r = path.relative(kok, yol); return !!r && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); };
const ayniYol = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
export function durumYoluGuvenli(goreliYol) {
  if (typeof goreliYol !== 'string' || !goreliYol) return false;
  // Mutlak yol (ve Windows sürücü önekli "C:x") baştan reddedilir: okuyan ve yazan path.join kullanır, denetlenen yol ile
  // kullanılan yol ayrışmasın.
  if (path.isAbsolute(goreliYol) || path.win32.isAbsolute(goreliYol) || /^[a-z]:/i.test(goreliYol)) return false;
  const kok = path.join(KOK, 'durum'), tam = path.resolve(KOK, goreliYol);
  if (!icindeMi(kok, tam)) return false;
  let gercekKok;
  try { gercekKok = fs.realpathSync(kok); } catch (h) { return h.code === 'ENOENT'; }
  try { if (!ayniYol(gercekKok, path.join(fs.realpathSync(KOK), 'durum'))) return false; } catch { return false; }
  for (let y = tam; ; y = path.dirname(y)) {
    try { return icindeMi(gercekKok, fs.realpathSync(y)) || (y !== tam && ayniYol(fs.realpathSync(y), gercekKok)); }
    catch (h) { if (h.code !== 'ENOENT' || !icindeMi(kok, path.dirname(y)) && path.dirname(y) !== kok) return false; }
  }
}
function durumOku(goreliYol) {
  if (!goreliYol || !durumYoluGuvenli(goreliYol)) return null;
  const ham = guvenliOku(path.join(KOK, goreliYol));
  if (ham == null) return null;
  const alanlar = {}; const isler = []; const notlar = [];
  for (const satir of ham.split(/\r?\n/)) {
    const t = satir.trim();
    if (!t || t.startsWith('#') || t.startsWith('<!--') || /^[-*]\s*\[.?\]\s*$/.test(t)) continue;
    const is = t.match(/^[-*]\s+\[( |x|X)\]\s+(.*)$/);
    if (is) { const yol = yoldaOku(is[2]); isler.push({ bitti: is[1] !== ' ', metin: is[2], ...(yol ? { yolda: yol } : kararOku(is[2])) }); continue; }
    // Yalnız bilinen anahtarlar alan sayılır; "Hatice: …" gibi serbest not satırları notlarda kalır.
    // Anahtar Türkçe küçük harfe çevrilip noktalı/noktasız ı-i farkı silinerek karşılaştırılır ("İlerleme", "SIRADAKI" de tanınsın).
    const iki = t.indexOf(':');
    const anahtar = iki > 0 ? t.slice(0, iki).trim().toLocaleLowerCase('tr').replace(/ı/g, 'i') : '';
    const BILINEN = Object.assign(Object.create(null), { siradaki: 'sıradaki', bekleyen: 'bekleyen', 'son tarih': 'son tarih', ilerleme: 'ilerleme', evre: 'evre', hedef: 'hedef',
      'son temas': 'son temas', 'sonraki görüşme': 'sonraki görüşme', 'sonraki gorusme': 'sonraki görüşme' }); // temas: danışmanlık izi (gunluk.mjs)
    // Odada birden çok ayrı çalışma varsa: "evre · Kısa ad: meyve", "hedef · Kısa ad: …" (akademik ağaçta ayrı dal)
    // Danışmanlık izi de öğrenci başına: "son temas · Ad: 2026-11-19", "sonraki görüşme · Ad: 2026-12-05"
    const alt = anahtar.match(/^(evre|hedef|son temas|sonraki görüşme|sonraki gorusme)\s*·\s*(.{1,40})$/);
    if (alt) { const d = t.slice(iki + 1).trim(); if (d) alanlar[`${BILINEN[alt[1]] ?? alt[1]} · ${t.slice(0, iki).split('·').slice(1).join('·').trim()}`] = d; continue; }
    if (BILINEN[anahtar]) { const d = t.slice(iki + 1).trim(); if (d) alanlar[BILINEN[anahtar]] = d; continue; }
    notlar.push(t);
  }
  const sonTarih = alanlar['son tarih'] ?? null;
  const bekleyenSende = !!alanlar.bekleyen && seniBekliyorMu(alanlar.bekleyen);
  return { alanlar, isler, notlar, sonTarih, bekleyenSende, guncellendi: fs.statSync(path.join(KOK, goreliYol)).mtimeMs };
}

// --- Karar kutusu (29.11): Hoca'nın kararını bekleyen işler ---
// Açık biçim (yönetici yazar):  "- [ ] karar · 10 dk · <soru> · <bekleyen iş>"  (dakika ve bekleyen iş isteğe bağlı).
// Eski, serbest satırlar için tahmin: Hoca (kullanıcının kendi adıyla da: kisi.json → ad, hitap) / uzman / karar / onay geçen
// açık iş "seni bekliyor" sayılır.
// Başka birinin adıyla gelen "X Hoca" (Murat Hoca'ya gönderim) sayılmaz; tahmin panoda ayrı, soluk bölümde durur.
export function kararOku(metin) {
  const m = String(metin).match(/^karar\s*·\s*(.*)$/i);
  if (m) {
    // Ayraç "·" boşluksuz da yazılabilir ("10 dk·soru"); boş alan yerini korur ("karar ·  · iş": soru boş, iş "iş").
    const parca = m[1].split(/\s*·\s*/).map(s => s.trim());
    while (parca.length && !parca.at(-1)) parca.pop();
    const dkM = parca[0]?.match(/^(\d{1,3})\s*(dk|dakika)\.?$/i);
    const dk = dkM ? Number(dkM[1]) : null;
    if (dkM) parca.shift();
    return { karar: { soru: parca[0] ?? '', engel: parca.slice(1).filter(Boolean).join(' · ') || null, dk } };
  }
  return seniBekliyorMu(metin) ? { seniBekler: true } : {};
}
// Kullanıcının adı kodda yazılı değildir: kisi.json → ad ("Ayşe") ve hitap ("Ayşe Hoca"; sondaki "Hoca" atılır). Çok sözcüklü
// adda son sözcük de ad sayılır ("Ayşe Nur Hoca": "Hoca"dan önceki sözcük "Nur"). Ad yoksa yalnız "hoca" kalıbı kalır.
const regKacis = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KENDI_ADLAR = (() => {
  const adlar = new Set();
  for (const x of [KISI.ad, KISI.hitap]) {
    const a = String(x ?? '').trim().replace(/\s+hoca$/i, '').trim();
    if (!a || /^hoca$/i.test(a)) continue;
    adlar.add(a); adlar.add(a.split(/\s+/).at(-1));
  }
  return [...adlar];
})();
const KENDI_HOCA = KENDI_ADLAR.length ? new RegExp(`(?<![\\p{L}])(?:${KENDI_ADLAR.map(a => regKacis(a).replace(/\s+/g, '\\s+')).join('|')})\\s+hoca`, 'iu') : null;
const KENDI_AD = KENDI_ADLAR.length ? new RegExp(`^(?:${KENDI_ADLAR.map(regKacis).join('|')})$`, 'iu') : null;
export function seniBekliyorMu(metin) {
  const t = String(metin);
  if (KENDI_HOCA?.test(t)) return true;
  // Geçmiş zaman ("onaylandı", "karar verildi") ve "uzmanlık" bekleme sayılmaz.
  if (/\buzman(?!lı[kğ])|\bkarar(?!\s*ver(ildi|ilmiş|ilmis|di|miş|mis)(?![a-zçğıöşü]))|\bonay(?!lan(dı|mış|di|mis))/i.test(t)) return true;
  // "Hoca kararı", "hocaya sorulacak", "Hoca gönderecek": önünde başka birinin adı yoksa. Ad: büyük harfle başlayan
  // sözcük (tamamı büyük, Â/Î/Û ile başlayan da), baştaki ayraç ve tırnak soyulur ("(Murat Hoca'dan").
  for (const h of t.matchAll(/(\S+)?\s*\(?\bhoca/gi)) {
    const ad = (h[1] ?? '').replace(/^[("'“‘«]+/, '');
    if (!ad || !/^[A-ZÇĞİÖŞÜÂÎÛ][\p{L}]+$/u.test(ad) || KENDI_AD?.test(ad)) return true;
  }
  return false;
}

// --- Gelen notlar: panodaki "Yönetici'ye not" kutusu gelen/<oda>.md dosyasına "- [ ] tarih · not" satırı ekler ---
export function gelenYolu(durumDosyasi) {
  return durumDosyasi ? path.join('gelen', path.basename(durumDosyasi)) : null;
}
// gelen/ yazımı sembolik bağı izlemez: gelen/ klasörü Ofis klasörünün gerçek alt klasörü, dosya (varsa) düz dosya olmalı.
// Uymazsa hata fırlatır (yazan yazmaz; devir.mjs → gelenSatiriEkle, sunucu.mjs → notGeriAl).
export function gelenYazimDenetle(dosya) {
  const esit = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  if (!esit(fs.realpathSync(path.dirname(dosya)), path.join(fs.realpathSync(KOK), 'gelen')))
    throw new Error('gelen/ klasörü Ofis klasörü dışını gösteriyor (sembolik bağ); not yazılmadı.');
  let st = null; try { st = fs.lstatSync(dosya); } catch (h) { if (h.code !== 'ENOENT') throw h; }
  if (st && !st.isFile()) throw new Error('gelen/ dosyası düz dosya değil (sembolik bağ olabilir); not yazılmadı.');
}
function gelenOku(durumDosyasi) {
  const y = gelenYolu(durumDosyasi);
  const ham = y && guvenliOku(path.join(KOK, y));
  if (!ham) return [];
  return ham.split(/\r?\n/).map(t => t.match(/^[-*]\s+\[( |x|X)\]\s+(.*)$/)).filter(Boolean)
    .map(m => ({ okundu: m[1] !== ' ', metin: m[2] }));
}

// --- Kota ----------------------------------------------------------------
// Masaüstü uygulaması kotayı diske yazmaz. İki kaynak:
//   1. Ofis/kota.json: Claude get_usage ile her ölçtüğünde yazar (CLAUDE.md'deki kota takibi).
//   2. ~/.claude/usage-state.json: yalnız terminal CLI statusline'ı koşarken tazedir.
function kotaOku() {
  const elle = guvenliOku(path.join(KOK, 'kota.json'));
  if (elle) {
    try {
      const j = JSON.parse(elle);
      return { durum: 'olcum', olculdu: j.olculdu, hafta: j.hafta, bes: j.bes ?? null, sifirlanma: j.sifirlanma ?? null };
    } catch {}
  }
  const ham = guvenliOku(path.join(EV, '.claude', 'usage-state.json'));
  if (!ham) return { durum: 'yok' };
  try {
    const j = JSON.parse(ham);
    const degisti = Date.parse(j.rate_limits_changed_at ?? 0);
    const taze = Date.now() - degisti < 10 * 60 * 1000;
    return {
      durum: taze ? 'taze' : 'eski',
      olculdu: j.rate_limits_changed_at ?? null,
      bes: j.rate_limits?.five_hour?.used_percentage ?? null,
      hafta: j.rate_limits?.seven_day?.used_percentage ?? null,
    };
  } catch { return { durum: 'yok' }; }
}

// --- Geçmiş: sunucu 5 dakikada bir hangi odalarda iş döndüğünü veri/gecmis.jsonl'a yazar ---
const ORNEK_DK = 5;
const GECMIS = path.join(YEREL, 'veri', 'gecmis.jsonl'); // makineye özgü (Windows'ta eskisi gibi Ofis/veri)

// --- Akademik ağaç (yalnız 03 katı): çalışmanın evresi ----------------------
// İki kaynak: durum dosyasındaki "evre:" satırı (oda yöneticisi yazar) ve veri/agac.json (kullanıcı çekmeceden seçer,
// ya da Claude'un "ağacı güncelle" bakışı). İkisi de varsa DAHA YENİ olan geçerli (durum dosyasının değişme zamanı ile
// kaydın zamanı karşılaştırılır). Hiçbiri yoksa tahmin.
export const EVRELER = ['filiz', 'yaprak', 'cicek', 'meyve', 'olgun'];
// "tomurcuk" filizin eş anlamlısı sayılır (ağaçta filiz zaten tomurcuk biçiminde çizilir); yazılınca dal kaybolmasın.
const EVRE_ADI = Object.assign(Object.create(null), { filiz: 'filiz', tomurcuk: 'filiz', yaprak: 'yaprak', cicek: 'cicek', meyve: 'meyve', olgun: 'olgun' });
// "Çiçek açtı", "MEYVE.", "FILIZ", "evre: çiçek (yazım)" → cicek, meyve, filiz…: küçült, ı→i, ç→c, ilk kelime, noktalama at
export const evreAdi = d => EVRE_ADI[String(d ?? '').trim().toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ç/g, 'c').split(/[^a-zğüşöâîû]/)[0]] ?? null;
export const AGAC = path.join(KOK, 'veri', 'agac.json');
// Bir odanın durum dosyasındaki "evre:" (sunucu, çekmeceden seçilince anlık görüntü olarak saklar)
export const durumEvresi = goreliYol => { try { return goreliYol ? evreAdi(durumOku(goreliYol)?.alanlar?.evre) : null; } catch { return null; } };
function agacOku() { try { return JSON.parse(fs.readFileSync(AGAC, 'utf8')); } catch { return {}; } }
let agacKirli = false;
// Yazılamayan "aşıldı" işaretleri bellekte bekler: odaId → işaretlenen kaydın "guncellendi" damgası.
// Ortak yazma izni yokken (Mac, tek kip askıda, açılış beklemesi) işaret kaybolursa evre A→B→A dönünce eski elle seçim
// geri gelirdi. Her turda yeniden uygulanır; kayıt bu arada değiştiyse (yeni seçim ya da öbür bilgisayar işaretledi) düşer.
const bekleyenAsildi = new Map();
function agacYazGerekirse(agac) {
  if (!agacKirli) return;
  if (!ortakYazabilir()) return; // veri/agac.json'u ortak dosyalara yazabilen ana bilgisayar yazar; işaretler izin gelince yazılır
  try { atomikYaz(AGAC, JSON.stringify(agac, null, 2)); agacKirli = false; bekleyenAsildi.clear(); } catch {} // yazılamadıysa sonraki turda yeniden
}
// Proje ağacı: bir kitabın / makalenin kendi başlıkları. Odanın yöneticisi yazar, Ofis yalnız okur:
//   agac/<durum dosyasıyla aynı ad>.md   (ör. agac/03 Tez.md)
// Satır biçimi:  "- 1 Giriş: meyve"  "- 1.2 Tarihsel Arka Plan: filiz | not: kaynak taraması sürüyor"
//   numara hiyerarşiyi verir (1.2 → 1'in alt başlığı); numarasız satır üst başlıktır, 2+ boşlukla girintiliyse
//   bir öncekinin alt başlığı. "evre · 1.2 Ad: filiz" biçimi de okunur. Odada birden çok proje varsa "# Proje adı".
// Evresi tanınmayan başlık atlanmaz: filiz çizilir, evreYok işaretlenir (önizlemede "evre yazılmamış").
// Evre satırın sonundaki ": <evre>" ile tanınır (isteğe bağlı "| not: …" ardından); böylece başlıktaki ":" ve "|"
// başlığı bölmez ("Kur'an: Tarih: meyve", "Kaynak | Yöntem: meyve"). Evre yazılmamışsa satırın tamamı başlıktır.
// Büyük harf ("ÇİÇEK") ve sondaki noktalama ("meyve.") da tanınır: eşleşme Türkçe küçük harfe çevrilmiş kopyada yapılır
// (İ→i tek karakter kalır, konumlar değişmez), başlık özgün metinden alınır.
// [iı]: büyük harfli ASCII "FILIZ" / "CICEK" Türkçe küçük harfe "fılız" / "cıcek" olur
const EVRE_SONU = /^(.*?):\s*(f[iı]l[iı]z|tomurcuk|yaprak|[cç][iı][cç]ek|meyve|olgun)[\s.,;!]*(?:\|\s*(?:not\s*:\s*)?(.*))?$/;
const evreSonuBul = t => { const m = t.toLocaleLowerCase('tr').match(EVRE_SONU); return m ? { bas: t.slice(0, m[1].length), evre: m[2], not: m[3] != null ? t.slice(t.length - m[3].length) : null } : null; };
// Yazım hatalı evre ("yaprk", "cicekk") başlığa karışmasın (aşağıdaki evreDenemesi ölçütüyle)
const EVRE_SOZ = ['filiz', 'tomurcuk', 'yaprak', 'cicek', 'çiçek', 'meyve', 'olgun'];
const uzaklik = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let o = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, o + (a[i - 1] === b[j - 1] ? 0 : 1)); o = t; } } return d[b.length]; };
// Sıkı: en az 4 harf ve en çok 1 harf fark ("yaprk", "meyva" evre denemesi; "Fikir", "Olgu" başlık sözcüğü kalır)
// Yalnız tümü küçük ya da tümü büyük yazılmış sözcük: "Olgu" gibi baş harfi büyük sözcük başlığın parçasıdır
const evreDenemesi = s => s.length >= 4 && (s === s.toLocaleLowerCase('tr') || s === s.toLocaleUpperCase('tr')) && EVRE_SOZ.some(e => uzaklik(s.toLocaleLowerCase('tr').replace(/ı/g, 'i'), e) <= 1);
function basliktanOge(t) {
  const m = evreSonuBul(t);
  let baslik, e = null, not = null;
  if (m) { baslik = m.bas.trim(); e = evreAdi(m.evre); not = m.not?.trim() || null; }
  else {
    const n = t.match(/^(.*?)\s+\|\s*not\s*:\s*(.*)$/i); // evresiz ama notlu
    baslik = (n ? n[1] : t).trim(); not = n ? n[2].trim() || null : null;
    const bil = baslik.match(/^(.*):\s*([^\s:]+)[\s.,;!]*$/);
    if (bil && evreDenemesi(bil[2])) baslik = bil[1].trim(); // "Arka plan: yaprk" → başlık "Arka plan", evre yazılmamış
  }
  const nm = baslik.match(/^(\d+(?:\.\d+)*)\.?\s+(.+)$/);
  const ad = (nm ? nm[2] : baslik).slice(0, 80).trim();
  return ad ? { no: nm ? nm[1] : null, ad, evre: e ?? 'filiz', evreYok: !e, not, alt: [] } : null;
}
export function projeAgaciAyristir(ham, varsayilanAd) {
  // 1. geçiş: satırlar projelere ve sıraya göre toplanır; 2. geçiş: alt başlıklar bölümlerine bağlanır
  // (böylece "1.1" "1"den önce yazılmışsa da yerini bulur).
  const projeler = []; let proje = null;
  const yeni = ad => { proje = { ad, ogeler: [] }; projeler.push(proje); };
  let yorumda = false; // <!-- … --> açıklamaları (birkaç satır sürebilir) okunmaz
  for (const satir of String(ham).replace(/^﻿/, '').split(/\r?\n/)) {
    if (yorumda) { if (satir.includes('-->')) yorumda = false; continue; }
    if (satir.trim().startsWith('<!--')) { if (!satir.includes('-->')) yorumda = true; continue; }
    if (!satir.trim()) continue;
    // Proje adı yalnız tek "#" ile; "## …" / "### …" ve evreli "# 1 Giriş: meyve" başlıktır (bölüm)
    const bas = satir.match(/^\s*#\s+(.+?)\s*$/);
    if (bas && !evreSonuBul(bas[1])) { yeni(bas[1].slice(0, 60)); continue; }
    const girinti = satir.match(/^(\s*)/)[1].replace(/\t/g, '  ').length;
    if (/^\s*[-*]\s*\[.?\]/.test(satir)) continue; // "- [ ] iş" satırları başlık değildir
    const tireli = /^\s*[-*#]/.test(satir);
    const t = satir.trim().replace(/^(#{1,3}|[-*])\s+/, '').replace(/^evre\s*·\s*/i, '');
    // Durum dosyası alanları (sıradaki, bekleyen, …) başlık değildir: dosya durum dosyasından kopyalanmış olabilir.
    // Yalnız tiresiz satırlarda: "- Hedef: meyve" adlı bir bölüm olabilir.
    if (!tireli && /^(s[ıi]radaki|bekleyen|son tarih|ilerleme|hedef|evre|son temas|sonraki g[öo]r[üu][şs]me)\s*(·[^:]*)?:/i.test(t)) continue;
    const oge = basliktanOge(t); if (!oge) continue;
    if (!proje) yeni(varsayilanAd);
    proje.ogeler.push({ oge, alt: oge.no ? oge.no.includes('.') : girinti >= 2 });
  }
  for (const p of projeler) {
    p.bolumler = []; let sonUst = null;
    const ustler = p.ogeler.filter(x => !x.alt).map(x => x.oge);
    for (const { oge, alt } of p.ogeler) {
      if (!alt) { p.bolumler.push(oge); sonUst = oge; continue; }
      // Numaralıda üst başlık numaradan bulunur ("1.2" → "1"; aynı numara iki kez yazılmışsa öncekine en yakın olan);
      // "1" hiç yazılmamışsa 1.x'ler kendi başına dal olur. 1.2.3 gibi derin başlıklar da bölümün ince dalıdır.
      let ust = null;
      if (oge.no) { const k = oge.no.split('.')[0]; const aday = ustler.filter(b => b.no === k); ust = aday.includes(sonUst) ? sonUst : aday[0] ?? null; }
      else ust = sonUst;
      if (ust) ust.alt.push(oge); else { p.bolumler.push(oge); sonUst = oge; }
    }
    delete p.ogeler;
  }
  return projeler.filter(p => p.bolumler.length);
}
function projeAgaciOku(durumDosyasi) {
  if (!durumDosyasi) return {};
  const goreli = 'agac/' + path.basename(durumDosyasi);
  const tam = path.join(KOK, 'agac', path.basename(durumDosyasi));
  const ham = guvenliOku(tam); if (ham == null) return {};
  const varsayilan = path.basename(durumDosyasi, '.md').replace(/^\d\d\s+/, '').replace(/^Akademik\s*·\s*/, '');
  let guncellendi = null; try { guncellendi = fs.statSync(tam).mtimeMs; } catch {}
  return { projeAgaclari: projeAgaciAyristir(ham, varsayilan), projeAgaciDosyasi: goreli, projeAgaciGuncellendi: guncellendi };
}
function evreBul(oda, agac, sonEtkinlik, acikSayisi, simdi) {
  if (oda.kat !== '03') return {};
  let durumda = evreAdi(oda.durum?.alanlar?.evre);
  const kayit = agac[oda.id], kayitEvre = evreAdi(kayit?.evre);
  // İkisi de varsa: kayıt, yazıldığı anda durum dosyasında gördüğü evreyi (durumEvre) saklar. Yönetici "evre:" satırını
  // o zamandan beri DEĞİŞTİRMEDİYSE kayıt kazanır (dosyanın başka satırlarının düzenlenmesi seçimi geri almaz).
  // durumEvre'si olmayan eski kayıtlarda daha yeni olan kazanır (dosyanın değişme zamanı ile kaydın zamanı).
  // Yönetici satırı bir kez değiştirdiyse kayıt "aşıldı" olarak işaretlenir (diske yazılır; yazma izni yoksa bellekte
  // bekler): sonradan eski değere dönse bile (A→B→A) yöneticinin son yazdığı geçerli kalır.
  // Daha önce görülüp diske yazılamamış işaret, kayıt hâlâ aynıysa yeniden uygulanır.
  const bekleyen = bekleyenAsildi.get(oda.id);
  if (bekleyen !== undefined) {
    if (kayit && !kayit.asildi && (kayit.guncellendi ?? null) === bekleyen) { kayit.asildi = true; agacKirli = true; }
    else bekleyenAsildi.delete(oda.id);
  }
  if (kayitEvre && kayit.durumEvre !== undefined && !kayit.asildi && durumda !== evreAdi(kayit.durumEvre)) {
    kayit.asildi = true; agacKirli = true; bekleyenAsildi.set(oda.id, kayit.guncellendi ?? null);
  }
  if (durumda && kayitEvre) {
    const kayitYeni = kayit.durumEvre !== undefined ? !kayit.asildi && evreAdi(kayit.durumEvre) === durumda : Date.parse(kayit.guncellendi ?? 0) > (oda.durum?.guncellendi ?? 0);
    if (kayitYeni) durumda = null;
  }
  // Kimse evre yazmadıysa ve çalışmanın proje ağacı varsa evre bölümlerinden türer (ortanca; tahminden iyidir):
  // böylece "bölümleri çiçek açmış kitap ağaçta yaprak" çelişkisi çıkmaz.
  let basliktan = null;
  const bol = oda.projeAgaclari?.[0]?.bolumler ?? [];
  if (!durumda && !kayitEvre && bol.length) {
    const s = bol.map(b => EVRELER.indexOf(b.evre)).filter(i => i >= 0).sort((a, b) => a - b);
    if (s.length) basliktan = EVRELER[s[Math.floor((s.length - 1) / 2)]];
  }
  const evre = durumda ?? kayitEvre ?? basliktan ?? (!acikSayisi && simdi - sonEtkinlik > 30 * GUN ? 'filiz' : 'yaprak');
  // Odada birden çok ayrı çalışma: "evre · Ad: meyve" satırları → ağaçta her biri ayrı dal (hedefiyle)
  const a = oda.durum?.alanlar ?? {};
  const calismalar = Object.keys(a).filter(k => k.startsWith('evre · ')).map(k => {
    const ad = k.slice(7);
    const e = evreAdi(a[k]);
    return e ? { ad, evre: e, hedef: a[`hedef · ${ad}`] ?? null } : null;
  }).filter(Boolean);
  return { evre, evreKaynak: durumda ? 'durum' : kayitEvre ? (kayit.kim == null ? 'elle' : /^Claude/.test(kayit.kim) ? String(kayit.kim) : 'kullanici') : basliktan ? 'proje ağacı (bölümlerin ortancası)' : 'tahmin', evreNot: durumda ? null : kayitEvre ? kayit.not ?? null : null,
    evreTarih: durumda ? new Date(oda.durum.guncellendi).toISOString() : kayitEvre ? kayit.guncellendi ?? null : basliktan && oda.projeAgaciGuncellendi ? new Date(oda.projeAgaciGuncellendi).toISOString() : null,
    hedef: a.hedef ?? null, calismalar };
}
const gunAnahtari = ms => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// Geçmiş dosyası 5 dakikada bir büyür; boyutu ve gün değişmedikçe aynı sayaç kullanılır.
let gecmisOnbellek = { anahtar: '', sayac: null };
function gecmisOku(simdi) {
  let boyut = 0; try { boyut = fs.statSync(GECMIS).size; } catch {}
  const anahtar = `${boyut}|${gunAnahtari(simdi)}`;
  if (gecmisOnbellek.anahtar === anahtar && gecmisOnbellek.sayac) return gecmisOnbellek.sayac;
  const sayac = gecmisSay(simdi);
  gecmisOnbellek = { anahtar, sayac };
  return sayac;
}
function gecmisSay(simdi) {
  const sayac = new Map(); // "odaId|gün" -> örnek sayısı
  const ham = guvenliOku(GECMIS);
  if (!ham) return sayac;
  for (const satir of ham.split('\n')) {
    if (!satir) continue;
    try {
      const { t, aktif } = JSON.parse(satir);
      if (simdi - t > 8 * GUN) continue;
      for (const id of aktif) { const k = `${id}|${gunAnahtari(t)}`; sayac.set(k, (sayac.get(k) ?? 0) + 1); }
    } catch {}
  }
  return sayac;
}

// Son 7 gün (bugün en sonda): her gün için yaklaşık çalışma dakikası.
// Geçmiş kaydı başlamadan önceki günler için oturumların açılış/son etkinlik zamanı "iz" olarak sayılır (-1).
function gunSeridi(oda, gecmis, simdi) {
  const izler = new Set();
  for (const s of oda.oturumlar) { izler.add(gunAnahtari(s.sonEtkinlik)); if (s.olusturma) izler.add(gunAnahtari(s.olusturma)); }
  const seri = [];
  for (let i = 6; i >= 0; i--) {
    const g = gunAnahtari(simdi - i * GUN);
    const n = gecmis.get(`${oda.id}|${g}`) ?? 0;
    seri.push(n ? n * ORNEK_DK : izler.has(g) ? -1 : 0);
  }
  return seri;
}

export function ornekYaz(veri) {
  const t = Date.parse(veri.olusturuldu);
  const aktif = veri.odalar.filter(o => o.oturumlar.some(s => t - s.sonEtkinlik < ORNEK_DK * 60 * 1000)).map(o => o.id);
  fs.mkdirSync(path.dirname(GECMIS), { recursive: true });
  fs.appendFileSync(GECMIS, JSON.stringify({ t, aktif }) + '\n', 'utf8');
  return aktif.length;
}

// --- Öz denetim: ölçümler beklenmedik biçimde boş ya da eskiyse açıkça söyle ---
function saglikDenetimi(c, simdi) {
  const u = [];
  // Tek kip: öbür bilgisayarın nabzı SAAT_PAYI'ndan (5 dk) ileri tarihliyse taze sayılmaz (makine.mjs → nabizTaze).
  if (TEK_BILGISAYAR) {
    let k = null; try { k = karsiOzeti(); } catch {}
    // Yazıcı seçilmemiş ya da rol değişiminde eski yazıcı henüz durmamış: hiçbir yere yazılmıyor olabilir, açıkça söylenir.
    const y = tekYazici();
    if (!y) u.push(YAZICI_SECILMEDI);
    else if (y === MAKINE && karsiYaziyor(k)) u.push(tekKipUyarisi(k));
    if (nabizSaatSupheli(k)) u.push(`Saat şüpheli: öbür bilgisayarın (${MAKINE_ADI[KARSI]}) nabzı ${Math.round((Date.parse(k.guncellendi) - simdi) / 60000)} dk ileri tarihli. Bu nabız taze sayılmıyor (iki bilgisayar birlikte yazabilir); iki bilgisayarın saatini denetleyin.`);
  }
  // İki kipe dönüşte Mac'in son nabzı hâlâ tek kip yazıcısı: Windows bekliyor (makine.mjs → ikiKipBekliyor)
  try { if (ikiKipBekliyor()) u.push(tekKipUyarisi()); } catch {}
  if (!c.dosya) u.push('Claude oturum kayıtları bulunamadı. Uygulama güncellendiyse kayıtların yeri değişmiş olabilir; Ofis şu an hiçbir oturumu göremiyor.');
  else if (c.acik >= 5 && c.kayit / c.acik < 0.5) u.push(`Açık ${c.acik} oturumun yalnız ${c.kayit} tanesinin konuşma kaydı bulunabildi; "sıra sende" ve zamanlar eksik olabilir (kayıt klasörü değişmiş olabilir).`);
  // Biçimi bozuk oturum kayıtları atlanır; çoksa (≥3 ya da toplamın %20'si) Claude biçimi değiştirmiş olabilir.
  if (c.atlanan >= 3 || (c.atlanan > 0 && c.atlanan / c.dosya >= 0.2)) {
    const neden = Object.entries(c.atlananNeden ?? {}).map(([k, n]) => `${k}: ${n}`).join(', ');
    u.push(`${c.dosya} oturum kaydının ${c.atlanan} tanesi biçimi beklenmedik olduğu için atlandı${neden ? ` (${neden})` : ''}; Claude uygulaması kayıt biçimini değiştirmiş olabilir. Bu oturumlar panoda görünmez.`);
  }
  if (c.okunan >= 5 && c.insanli === 0) u.push('Son günlerdeki konuşma kayıtlarında senin mesajın hiç tanınamadı; kayıt biçimi değişmiş olabilir. "Sıra sende" güvenilir olmayabilir.');
  if (c.yakin >= 3 && !bellekSon) u.push(`Bellek ölçülemedi (${MAC ? 'ps' : 'PowerShell'} ölçümü başarısız).`);
  else if (bellekSon && c.yakin >= 3 && !bellekSon.oturumSurecleri.length) u.push('Hiçbir oturum süreci bulunamadı; Claude Code süreç yolu değişmiş olabilir, bellek bilgisi eksik.');
  else if (bellekSon && simdi - bellekSon.olculdu > 10 * 60 * 1000) u.push('Bellek ölçümü 10 dakikadan eski.');
  else if (bellekSon && bellekSon.oturumSurecleri.length && !bellekSon.claudeMB) u.push('Claude uygulamasının belleği okunamadı (kurulum yolu değişmiş olabilir).');
  // OneDrive çakışma kopyaları (yalnız gösterilir; uzlaştırma yapılmaz): içlerinde bir not ya da onay kalmış olabilir.
  let kopyalar = []; try { kopyalar = cakismaKopyalari(); } catch {}
  if (kopyalar.length) u.push(`OneDrive çakışma kopyası: ${kopyalar.slice(0, 5).join(', ')}${kopyalar.length > 5 ? ` ve ${kopyalar.length - 5} dosya daha` : ''}. Ofis bu kopyaları okumaz; içlerindeki değişiklikleri elle asıl dosyaya aktarıp kopyayı silin.`);
  const k = kotaOku();
  if (k.olculdu && simdi - Date.parse(k.olculdu) > 3 * GUN) u.push(`Kota ölçümü ${Math.round((simdi - Date.parse(k.olculdu)) / GUN)} gün eski; güncel değil.`);
  return { uyarilar: u, sayac: c };
}

// --- Kat adları ve renkleri masaüstünden ------------------------------------
// Masaüstündeki "NN …" klasörleri katlardır. Kat adı o kattaki "NN <ad> Arşivi" klasöründen gelir
// (ör. "02 Eğitim-Öğretim Arşivi" → "Eğitim-Öğretim"); Arşivi klasörü yoksa odalar.json'daki ad kalır.
// Kat rengi klasörlerin OneDrive rengidir: desktop.ini → IconResource=…OneDrive.exe,<sıra>; renk verilmemiş klasör
// Windows'un sarı klasörüdür. Katın birden çok rengi varsa en sık olanı alınır.
const MASAUSTU = kisiYolu('masaustu');
const ONEDRIVE_RENK = { 8: '#d62e1f', 9: '#e56000', 10: '#33852c', 11: '#12858a', 12: '#036dc9', 13: '#7e54b8', 14: '#d0569a', 15: '#96a3a7' };
const VARSAYILAN_KLASOR = '#d9a520';
function iniOku(dosya) {
  try {
    const b = fs.readFileSync(dosya);
    return b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b.toString('utf8');
  } catch { return ''; }
}
function masaustuKatlari() {
  const katlar = {}, renkSay = {};
  if (!MASAUSTU) return { katlar, renkler: {} };
  let klasorler = [];
  // Mac dosya adlarını ayrışık (NFD: "ş" = "s" + "̧") verebilir; "Arşivi" araması için birleşik biçime çevrilir.
  try { klasorler = fs.readdirSync(MASAUSTU, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name.normalize('NFC')); } catch { return { katlar, renkler: {} }; }
  for (const ad of klasorler) {
    const m = ad.match(/^(\d{2}) (.+)$/); if (!m) continue;
    const [, no, geri] = m;
    const arsiv = geri.match(/^(.+?)\s+Arşivi$/); if (arsiv) katlar[no] = arsiv[1].trim();
    if (MAC) continue; // Mac'te desktop.ini yok; renkler arayüzdeki yedek tablodan (Finder etiketleriyle aynı renkler)
    const sira = iniOku(path.join(MASAUSTU, ad, 'desktop.ini')).match(/IconResource=[^\r\n]*OneDrive\.exe,\s*(\d+)/i)?.[1];
    const renk = ONEDRIVE_RENK[sira] ?? VARSAYILAN_KLASOR;
    (renkSay[no] ??= {})[renk] = (renkSay[no][renk] ?? 0) + 1;
  }
  const renkler = Object.fromEntries(Object.entries(renkSay).map(([no, say]) => [no, Object.entries(say).sort((a, b) => b[1] - a[1])[0][0]]));
  return { katlar, renkler };
}

// --- Birleştir -----------------------------------------------------------
let sonSaglamEsleme = null;
export function topla() {
  const simdi = Date.now();
  // odalar.json yarım eşitlenmiş ya da bozuksa son sağlam eşleme kullanılır (pano ve bildirimler durmasın).
  // Okuma hatası (OneDrive o an tutuyor) ile dosyanın hiç olmaması ayrılır; her oda kaydı biçimce denetlenir.
  let eslem, eslemeHatasi = null;
  const yolUyarilari = [];
  try {
    let ham;
    try { ham = fs.readFileSync(path.join(KOK, 'odalar.json'), 'utf8'); }
    catch (h) { if (h.code !== 'ENOENT' || sonSaglamEsleme) throw h; ham = '{"katlar":{},"odalar":[]}'; }
    eslem = JSON.parse(ham);
    if (!eslem || !Array.isArray(eslem.odalar)) throw new Error('odalar listesi yok');
    const metinDizisi = x => x == null || (Array.isArray(x) && x.every(e => typeof e === 'string'));
    const metinYaDaBos = x => x == null || typeof x === 'string';
    if (!eslem.odalar.every(o => o && typeof o.id === 'string' && typeof o.ad === 'string' && metinYaDaBos(o.kat) && metinYaDaBos(o.durumDosyasi)
      && metinYaDaBos(o.kisaAd) && metinDizisi(o.klasorler) && metinDizisi(o.oturumlar)))
      throw new Error('biçimi bozuk oda kaydı');
    for (const o of eslem.odalar) { o.klasorler ??= []; o.oturumlar ??= []; }
    // Durum dosyası durum/ dışını gösteriyorsa bu kayıt (durum ve ağaç) atlanır, oda yine görünür; sağlık şeridi uyarır.
    for (const o of eslem.odalar) if (o.durumDosyasi && !durumYoluGuvenli(o.durumDosyasi)) { yolUyarilari.push(o.ad); o.durumDosyasi = null; }
    eslem.katlar ??= {};
    sonSaglamEsleme = eslem;
  } catch (h) { eslemeHatasi = h.message; eslem = sonSaglamEsleme ?? { katlar: {}, odalar: [] }; }
  const masaustu = masaustuKatlari();
  const odaBul = new Map();
  for (const oda of eslem.odalar) for (const id of oda.oturumlar) odaBul.set(id, oda.id);
  // Eşlemede olmayan (yeni) oturum: klasörü uyan odalar arasından, başlığında oda adı geçen seçilir
  // (ör. üç ayrı makale aynı klasörü paylaşabilir). Başlık bir şey söylemezse en uzun klasör eşleşmesi.
  const kucuk = s => s.toLocaleLowerCase('tr');
  const tamYol = s => kucuk(s).replace(/[\\/]+$/, '').replace(/\\/g, '/'); // eski Windows karşılaştırmasıyla aynı sonuç
  const klasorIleBul = (klasor, baslik = '') => {
    const adaylar = [];
    // Klasör ya birebir aynı ya da onun alt klasörü olmalı ("…\tez" → "…\tez2" eşleşmez).
    for (const oda of eslem.odalar) for (const k of oda.klasorler) {
      // Windows'ta eskisi gibi tam yol (sürücü dahil); Mac'te odalar.json'daki Windows yolu Mac yoluna anahtarla eşlenir
      // (D:\OneDrive - … ↔ ~/Library/CloudStorage/OneDrive-…).
      const a = MAC ? yolAnahtari(klasor) : tamYol(klasor), e = MAC ? yolAnahtari(k) : tamYol(k);
      if (altinda(a, e)) adaylar.push({ oda, uzunluk: k.length });
    }
    if (!adaylar.length) return null;
    // Gizli oda yalnız tek aday olduğunda seçilir (bilerek gizlenen iş); görünür bir oda da uyuyorsa o kazanır.
    if (adaylar.some(a => !a.oda.gizli)) for (let i = adaylar.length - 1; i >= 0; i--) if (adaylar[i].oda.gizli) adaylar.splice(i, 1);
    const b = kucuk(baslik);
    // Genel ön adlar ("Akademik", "Doktora" …) birçok odada geçtiği için ayırt edici sayılmaz.
    const GENEL = new Set((Array.isArray(KISI.genelOnAdlar) ? KISI.genelOnAdlar : []).map(x => kucuk(String(x))));
    const adla = adaylar.filter(a => kucuk(a.oda.ad).split(/\s*·\s*/).some(p => p.length > 2 && !GENEL.has(p) && b.includes(p)));
    const secim = (adla.length ? adla : adaylar).sort((x, y) => y.uzunluk - x.uzunluk)[0];
    return secim.oda.id;
  };

  const odalar = new Map(eslem.odalar.filter(o => !o.gizli).map(o => [o.id, {
    id: o.id, ad: o.ad, kisaAd: o.kisaAd ?? null, kat: o.kat, klasorler: o.klasorler, durumDosyasi: o.durumDosyasi,
    durum: durumOku(o.durumDosyasi), gelen: gelenOku(o.durumDosyasi), oturumlar: [],
    ...projeAgaciOku(o.durumDosyasi),
  }]));
  const lobi = { id: 'lobi', ad: 'Lobi (gruplanmamış)', kat: '00', klasorler: [], durumDosyasi: null, durum: null, gelen: [], oturumlar: [] };

  // Öz denetim sayaçları: Ofis, Claude'un belge dışı dosya biçimlerine dayanır; bir güncelleme bunları değiştirirse
  // sessizce boş göstermek yerine üstte uyarı verir (saglikDenetimi).
  const sayac = { dosya: 0, acik: 0, yakin: 0, kayit: 0, okunan: 0, insanli: 0, atlanan: 0 };
  const atlananNeden = {};
  const gorulenKayitlar = new Set();
  const yeniKayitlar = new Map(), yeniArsiv = [];
  projeKlasorleri = null; // kayıt klasörleri listesi her turda yeniden okunur (sunucu açıkken yeni klasör doğabilir)
  for (const dosya of oturumDosyalari()) {
    sayac.dosya++;
    const o = oturumOku(dosya);
    if (!o) continue;
    if (o.bozuk) { sayac.atlanan++; atlananNeden[o.bozuk] = (atlananNeden[o.bozuk] ?? 0) + 1; continue; }
    // Beklenmedik bir hata da yalnız bu kaydı atlatır (bütün tur ve pano düşmesin).
    try {
      // Arşivlenme anı: oturum dosyası arşivlenince yeniden yazılır; değişme zamanı "son etkinlik"ten yenidir.
      if ((MAC || TEK_BILGISAYAR) && o.arsiv) { try { o.dosyaDegisti = fs.statSync(dosya).mtimeMs; } catch {} }
      // Son 24 saatte arşivlenmiş oturum (devir.mjs için; görünümden bağımsız). Arşivlenme anı bilinmez: kaydın son
      // değişme zamanı da hesaba katılır (uzun süre boşta kalıp iş bitince arşivlenen oturum kaçmasın).
      // Devir notunu acil durum bilgisayarı (Mac) ya da tek kipte askıdaki bilgisayar üretir; iki kipte Windows'ta bu tarama yapılmaz.
      if ((MAC || TEK_BILGISAYAR) && o.arsiv && simdi - Math.max(o.sonEtkinlik, o.dosyaDegisti ?? 0) < 30 * GUN) {
        const odaA = odaBul.get(o.id) ?? klasorIleBul(o.klasor, o.baslik);
        const y = odaA && odalar.has(odaA) ? kayitYolu(o) : null;
        // Kaydın son MESAJININ zamanı (dosyanın değişme zamanı değil: arşivleme kayda satır ekleyip onu tazeler)
        let degisme = 0; try { degisme = y ? sonMesajZamani(y, fs.statSync(y).size) : 0; } catch {}
        // 30 gün aday kalır: devir.mjs imleci bilinen oturumda yayımlanmamış turu çıkarır, hiç görülmemişte 24 saatten eskiyi atlar
        if (y && simdi - Math.max(o.sonEtkinlik, degisme) < 30 * GUN) yeniArsiv.push({ id: o.id, odaId: odaA, baslik: o.baslik,
          sonEtkinlik: Math.max(o.sonEtkinlik, degisme), vekil: o.baslik.startsWith(VEKIL), kayit: y });
      }
      if (o.klasor.includes('scratch-workspaces') && o.arsiv) continue;
      const odaId = odaBul.get(o.id) ?? (o.arsiv ? null : klasorIleBul(o.klasor, o.baslik));
      const oda = odaId ? odalar.get(odaId) : (o.arsiv ? null : lobi);
      if (!oda) continue;
      let boyut = 0, yazildi = 0, okuma = null;
      if (!o.arsiv) { const y = kayitYolu(o); if (y) { gorulenKayitlar.add(y); yeniKayitlar.set(o.id, y); try {
        const st = fs.statSync(y); boyut = st.size; yazildi = sonMesajZamani(y, st.size);
        // "Sıra sende" ve "senin son mesajın" yalnız son 7 günde dokunulmuş oturumlar için okunur.
        if (simdi - Math.max(o.sonEtkinlik, yazildi) < BOSTA_MS) okuma = bekleyisOku(y, st.size, simdi);
        sayac.kayit++; if (okuma) { sayac.okunan++; if (okuma.insan > 0) sayac.insanli++; }
      } catch {} } }
      if (!o.arsiv) { sayac.acik++; if (simdi - o.sonEtkinlik < 2 * GUN) sayac.yakin++; }
      // Claude yanıt yazarken kayda mesaj eklenir; son mesajın zamanı uygulamanın "son etkinlik"inden taze olabilir.
      // Dosyanın değiştirilme zamanı kullanılmaz: uygulama kayda ayar satırları da yazar, o zaman yanıltır.
      const sonEtkinlik = Math.max(o.sonEtkinlik, yazildi);
      oda.oturumlar.push({
        id: o.id, cli: o.cli, baslik: o.baslik, sonEtkinlik, olusturma: o.olusturma, arsiv: o.arsiv,
        // Yönetici simgesi: odaların yöneticisi 👑, bütün ofisin (06 Ofis) yöneticisi 🏢
        tac: TAC.some(t => o.baslik.startsWith(t)),
        vekil: o.baslik.startsWith(VEKIL),
        simge: TAC.find(t => o.baslik.startsWith(t)) ?? null,
        bekliyor: okuma?.bekliyor ?? null,
        // Kullanıcının bu oturuma son yazdığı an (>0 kesin; <0 "en geç bu an"; null bilinmiyor)
        sonSenden: okuma?.insan ?? null,
        calisiyor: !o.arsiv && simdi - sonEtkinlik < CALISIYOR_MS && !okuma?.bekliyor,
        kayitMB: +(boyut / MB).toFixed(1),
        alarm: boyut >= ESIK.devirMB * MB ? 'devir' : boyut >= ESIK.uyariMB * MB ? 'uyari' : null,
      });
    } catch (h) { sayac.atlanan++; atlananNeden.hata = (atlananNeden.hata ?? 0) + 1; console.error('oturum kaydı atlandı:', path.basename(dosya), h.message); }
  }
  sayac.atlananNeden = atlananNeden;

  // Bellek: her açık oturuma süreç belleği (MB) eşlenir; süreci olmayan oturum bellekte değildir.
  if (bellekSon) bellekEsle([...odalar.values(), lobi].flatMap(o => o.oturumlar.filter(s => !s.arsiv)), bellekSon);
  // "Onay bekliyor" yalnız süreci açık oturumda olabilir: süreci olmayan oturum yarıda kalmıştır (uygulama kapandı,
  // oturum düştü), kimseyi beklemez. Bellek ölçümü taze ve süreç bulunamadıysa uyarı kaldırılır.
  if (bellekSon && simdi - bellekSon.olculdu < 15 * 60 * 1000 && bellekSon.oturumSurecleri.length)
    for (const oda of [...odalar.values(), lobi]) for (const s of oda.oturumlar)
      if (s.bekliyor?.tur === 'onay' && !s.bellekMB) s.bekliyor = null;
  // Önbellek budama: bu turda görülmeyen kayıt dosyaları (arşivlenmiş, silinmiş) bellekten atılır.
  kayitHaritasi = yeniKayitlar; arsivListesi = yeniArsiv;
  for (const harita of [zamanOnbellek, bekleyisOnbellek]) for (const k of harita.keys()) if (!gorulenKayitlar.has(k)) harita.delete(k);

  const gecmis = gecmisOku(simdi);
  const agac = agacOku();
  const tumOdalar = [...odalar.values(), ...(lobi.oturumlar.length ? [lobi] : [])].map(oda => {
    const acik = oda.oturumlar.filter(s => !s.arsiv).sort((a, b) => b.sonEtkinlik - a.sonEtkinlik);
    // Odanın son etkinliği açık oturumlardan; hiç açık yoksa arşivlenmişlerden (arşivlemek odayı "yeni" göstermesin).
    const sonEtkinlik = Math.max(0, ...(acik.length ? acik : oda.oturumlar).map(s => s.sonEtkinlik));
    // "Devir zamanı" yalnız güncel 👑 yöneticinin kaydına bakar (birden çok taç varsa en son çalışanı).
    // Yakında çalışmış büyük kol oturumları yalnız uyarı verir; eski, devredilmiş oturumlar arşiv adayıdır.
    // Bir grupta birden çok proje olabilir (ör. bir odada dört çalışma, her birinin kendi 👑 yöneticisi): tek taç kuralı
    // proje başınadır. Proje adı başlıktan çıkar: "👑 03 Makale · Yönetici" → "makale". Uyarı yalnız aynı projede iki taç varsa.
    // Mac'te 👑 yok; odanın 🛟 vekili yönetici gibi sayılır (devir zamanı uyarısı, tek vekil kuralı)
    const taclar = acik.filter(s => s.tac || (MAC && s.vekil));
    // Kalıba uymayan başlıklar da aynı projeye düşsün: "👑 03 Tez yöneticisi (devir 23 Kas)", "👑 02 Yönetici: Edebiyat Tarihi …"
    const projeAdi = b => {
      let s = b.replace(/^\S+\s+(\d\d\s+)?/, '').replace(/\([^)]*\)/g, ' ');
      s = s.replace(/^\s*yönetici(si)?\s*:\s*/i, '').split(/\s+·\s+|:/)[0];
      return s.replace(/\s+yönetici(si)?\b.*$/i, '').trim().toLocaleLowerCase('tr');
    };
    const projeSay = {};
    for (const s of taclar) projeSay[projeAdi(s.baslik)] = (projeSay[projeAdi(s.baslik)] ?? 0) + 1;
    const tacCakisma = Object.entries(projeSay).filter(([, n]) => n > 1).map(([ad, n]) => ({ ad, n }));
    // Devir uyarısı her projenin yöneticisine bakar: en ağır durumdaki yönetici odanın "tac"ı olur
    const tac = taclar.find(s => s.alarm === 'devir') ?? taclar.find(s => s.alarm === 'uyari') ?? taclar[0] ?? null;
    // Uyarı yorgunluğuna karşı: oda alarmı yalnız yönetici kaydından gelir. Büyük kol oturumları çekmecede MB olarak görünür.
    const alarm = tac?.alarm === 'devir' ? 'devir' : tac?.alarm === 'uyari' ? 'uyari' : null;
    const bekleyen = acik.filter(s => s.bekliyor).sort((a, b) => b.bekliyor.zaman - a.bekliyor.zaman);
    // Senin son mesajın: kesin zaman varsa en yenisi; yoksa okunan kuyruğun başı ("en geç bu an", gerçeği daha eski)
    const kesin = acik.map(s => s.sonSenden).filter(t => t > 0);
    const ust = acik.map(s => s.sonSenden).filter(t => t < 0).map(t => -t);
    // Arşiv adayı: 7 gündür boşta, ya da başlığı "devretti/devredildi" diyen ve 1 saattir dokunulmamış eski yönetici/kol.
    // Yedek yönetici oturumları ("… Yedek 1") bilerek boşta bekler, aday değildir.
    for (const s of acik) s.bosta = !s.tac && !s.vekil && !/\bYedek\s*\d/i.test(s.baslik)
      && (simdi - s.sonEtkinlik > BOSTA_MS || (/devret|devredil/i.test(s.baslik) && simdi - s.sonEtkinlik > 3600e3));
    return {
      ...oda,
      oturumlar: acik,
      arsivSayisi: oda.oturumlar.length - acik.length,
      ...evreBul(oda, agac, sonEtkinlik, acik.length, simdi),
      tac,
      tacCakisma, yoneticiSayisi: taclar.length,
      calisan: acik.filter(s => s.calisiyor).length,
      sonEtkinlik,
      bekleyen: bekleyen.length,
      bellekMB: acik.reduce((t, s) => t + (s.bellekMB ?? 0), 0),
      sonSenden: kesin.length ? Math.max(...kesin) : ust.length ? Math.max(...ust) : null,
      sonSendenKesin: kesin.length > 0,
      alarm,
      arsivAdayi: acik.filter(s => s.bosta).length,
      gunler: gunSeridi(oda, gecmis, simdi),
    };
  });
  agacYazGerekirse(agac); // yöneticinin aştığı çekmece seçimleri işaretlendiyse

  return {
    olusturuldu: new Date(simdi).toISOString(),
    katlar: { ...eslem.katlar, ...masaustu.katlar },
    katRenkleri: masaustu.renkler,
    esleme: eslem.guncellendi,
    esik: ESIK,
    kota: kotaOku(),
    saglik: (() => { const d = saglikDenetimi(sayac, simdi); // Durum dosyası bulunamayan oda (30.11: grup adı değişmiş, dosya eski adla kalmıştı; teslimi panoya hiç düşmedi)
      const kayip = tumOdalar.filter(o => !o.gizli && o.durumDosyasi && o.durum == null && !fs.existsSync(path.join(KOK, o.durumDosyasi))).map(o => o.ad);
      if (kayip.length) d.uyarilar.push(`Durum dosyası bulunamadı (oda adı değişmiş olabilir; odalar.json → durumDosyasi ya da dosya adını eşitle): ${kayip.slice(0, 5).join(', ')}${kayip.length > 5 ? ` ve ${kayip.length - 5} oda daha` : ''}.`);
      if (yolUyarilari.length) d.uyarilar.push(`Durum dosyası yolu durum/ klasörü dışını gösteriyor, okunmadı: ${yolUyarilari.slice(0, 5).join(', ')}${yolUyarilari.length > 5 ? ` ve ${yolUyarilari.length - 5} oda daha` : ''} (odalar.json → durumDosyasi).`); if (eslemeHatasi) d.uyarilar.unshift(`odalar.json okunamadı (${eslemeHatasi}); ${sonSaglamEsleme ? 'son sağlam eşleme kullanılıyor' : 'odalar boş görünüyor'}.`); return d; })(),
    bellek: bellekSon ? { olculdu: bellekSon.olculdu, ozel: bellekSon.ozel, claudeMB: bellekSon.claudeMB, toplamMB: bellekSon.toplamMB, bosMB: bellekSon.bosMB, surecSayisi: bellekSon.oturumSurecleri.length } : null,
    odalar: tumOdalar,
    takvim: takvimTopla(tumOdalar, path.join(KOK, 'takvim.md'), simdi),
    yolda: yoldaTopla(tumOdalar, simdi),
    temas: temasTopla(tumOdalar, simdi),
  };
}

// Doğrudan çalıştırılırsa veri/ofis.json'a yazar.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t0 = Date.now();
  const veri = topla();
  // Makineye özgü klasöre (Windows'ta eskisi gibi Ofis/veri; Mac'te OneDrive dışı): iki bilgisayar aynı dosyayı yazmasın.
  fs.mkdirSync(path.join(YEREL, 'veri'), { recursive: true });
  fs.writeFileSync(path.join(YEREL, 'veri', 'ofis.json'), JSON.stringify(veri, null, 2), 'utf8');
  const n = veri.odalar.reduce((t, o) => t + o.oturumlar.length, 0);
  console.log(`${veri.odalar.length} oda, ${n} açık oturum, ${Date.now() - t0} ms`);
}
