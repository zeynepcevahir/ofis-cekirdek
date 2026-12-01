// Ofis · iki bilgisayar arası devir (Windows ana bilgisayar, Mac acil durum bilgisayarı)
// Sorun: OneDrive dosyaları eşitler ama Claude konuşmalarını eşitlemez; Mac'te çalışınca Windows'taki 👑 yönetici habersiz kalır.
// Düzen (her dosyayı tek bilgisayar yazar; OneDrive çakışma kopyası doğmaz):
//   1. Her bilgisayar paylasim/<makine>.json'a son 7 günde çalışılan odaların kısa özetini yazar (değişince en çok 5 dk'da
//      bir; değişmese de 30 dk'da bir "hâlâ açığım" için). Öbür Ofis bunu üstte şerit olarak gösterir.
//   2. Mac: bir oturumda tur bittikten SESSIZ_MS sonra (yeni bir şey yazılmadıysa) o turdan bu yana yapılanların notunu çıkarır:
//      senin isteklerin, değişen dosyalar (Edit/Write çağrıları), son özet (wrap_up recap), bekleyen soru. Konuşmada
//      "Devir notu:" diye başlayan bir yazı varsa (🛟 vekil iş bitince yazar) özet o olur. Son 24 saatte arşivlenen oturumlar da
//      taranır. Not paylasim/devir/mac/<sıra>-….json olarak bir kez yazılır, sonra değiştirilmez.
//      Mac panosundaki "Yönetici'ye not" da aynı yoldan gider (Mac gelen/ dosyalarına hiç yazmaz). Böyle bir not Windows'ta
//      NOT_BEKLE kadar bekletilir; geri alma yalnız GERI_AL_SURE içinde mümkündür (paylasim/iptal/mac/ altına iptal isteği).
//      Windows yöneticinin gelen dosyasından HİÇBİR ZAMAN satır silmez; geç gelen iptal yalnız panoda "yöneticide" kalır.
//   3. Windows: yeni notları ilgili odanın gelen/<oda>.md dosyasına "- [ ] … ‹devir:xxxxxxxxxxxx›" satırı olarak ekler.
//      Etiket notun tam kimliğinden türer ve satırın SONUNDA durur; eşleme yalnız satır sonundaki etiketle yapılır.
//      Kesinti olursa (satır eklendi ama kayıt yazılamadı) bir sonraki turda etiket dosyada bulunur, ikinci kez eklenmez.
//      Satır [x] yapılınca "işlendi"; satır (ya da dosya) YOK_TUR tur üst üste bulunmazsa "silindi" (yönetici sildi ya da
//      eşzamanlı düzenlemede kayboldu: görmemiş olabilir); satır okunmamış hâliyle geri gelirse yeniden "yöneticide" olur.
//      Aktarım kaydı bozuksa aktarım durur (yeniden teslim olmasın); kayıt yoksa paylaşılan onaydan geri kurulur.
//      Durum paylasim/islenen/windows.json'a yazılır; Mac panosu "bekliyor / yöneticide / işlendi" gösterir.
// Bozuk ya da yarım eşitlenmiş bir dosya yalnız kendisini atlatır; pano ve bildirimler devirden bağımsız sürer.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { KOK, MAC, TEK_BILGISAYAR, ANA_BILGISAYAR, OZET_NABIZ, MAKINE, KARSI, MAKINE_ADI, YEREL, PAYLASIM, BILGISAYAR_ADI,
  atomikYaz, jsonOku, kisaYol, karsiOzeti, ortakYazabilir, tekKipAskida, tekKipUyarisi, karsiAcik, tekYazici, yaziciKaydiYaz, yaziciKaydiTemizle } from './makine.mjs';
import { gelenYolu, gelenYazimDenetle, kayitlar, sonArsivlenenler, kuyrukSatirlari, insanMi, kisalt } from './topla.mjs';
import { paylasimMetniOku, paylasilanMetin, tekDevralOku, canliAyar } from './kisi.mjs';

const DK = 60 * 1000, GUN = 24 * 60 * DK;
const SESSIZ_MS = 2 * DK;          // tur bittikten bu kadar sonra not çıkar (kapak kapanmadan çıksın diye kısa)
const NOT_BEKLE = Number(process.env.OFIS_NOT_BEKLE_MS ?? 2 * DK); // (testte kısaltılır)          // Windows panodan düşülen Mac notunu ilk gördükten bu kadar sonra aktarır
const GERI_AL_SURE = 60 * 1000;    // Mac'te panodan düşülen not bu süre içinde geri alınabilir
const YOK_TUR = 3;                 // satır/dosya bu kadar tur üst üste yoksa yönetici silmiş sayılır
const SAKLA = 30 * GUN;            // sonuçlanmış notlar bu kadar sonra budanır (klasör ve kayıt büyümesin)
const DURUMLAR = new Set(['bekliyor', 'aktarildi', 'islendi', 'silindi', 'iptal', 'iptal-istendi', 'oda-yok']);
const OZET_ARALIK = 5 * DK;        // özet değişince en çok bu sıklıkta yazılır
const DEVIR_KLASOR = m => path.join(PAYLASIM, 'devir', m);
const IPTAL_KLASOR = m => path.join(PAYLASIM, 'iptal', m);
const ISLENEN = m => path.join(PAYLASIM, 'islenen', `${m}.json`);
const YAYIN = path.join(YEREL, 'veri', 'devir-yayin.json');   // Mac: hangi oturumun hangi mesajına kadar not çıktı
const ALINAN = path.join(YEREL, 'veri', 'devir-alinan.json'); // Windows: hangi not hangi gelen dosyasına aktarıldı
const KIMLIK = /^(mac|windows):local_[0-9a-f-]{36}:[0-9a-f-]{8,64}$/;
const BOS_OTURUM = 'local_00000000-0000-0000-0000-000000000000'; // panodan düşülen notun oturumu yok
const iki = n => String(n).padStart(2, '0');
const yerelZaman = ms => { const d = new Date(ms); return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())} ${iki(d.getHours())}:${iki(d.getMinutes())}`; };
const ozetle = id => crypto.createHash('sha256').update(id).digest('hex').slice(0, 12);
const etiket = id => `‹devir:${ozetle(id)}›`;
// Oda eşlemesi: biçimi bozuk kayıtlar atlanır (tek bozuk oda bütün aktarımı durdurmasın)
const esleme = () => { const e = jsonOku(path.join(KOK, 'odalar.json'), null);
  return { odalar: Array.isArray(e?.odalar) ? e.odalar.filter(o => o && typeof o.id === 'string' && (o.durumDosyasi == null || typeof o.durumDosyasi === 'string')) : [] }; };
const dizi = (x, n) => Array.isArray(x) ? x.filter(e => typeof e === 'string' && e.trim()).map(e => kisalt(e, n)) : [];
const metin = (x, n) => typeof x === 'string' && x.trim() ? kisalt(x, n) : null;
// Satır içi işaretler paragraf içinde birkaç satıra yayılabilir (boş satırı aşmaz).
const SATIRLAR = String.raw`(?:[^\r\n]|\r?\n(?![ \t]*(?:\r?\n|$)))+?`;
const KOD_VE_KACIS = new RegExp(String.raw`^[ \t]*(?<cit>${'`'}{3,}|~{3,})[^\r\n]*\r?\n(?<blok>[\s\S]*?)^[ \t]*\k<cit>[ \t]*$|\0|(?<!${'`'})(?<ayrac>${'`'}+)(?!${'`'})(?<kod>${SATIRLAR})(?<!${'`'})\k<ayrac>(?!${'`'})|\\(?<isaret>[!-/:-@[-${'`'}{-~])`, 'gm');
const KALIN = new RegExp(String.raw`(\*\*\*|___|\*\*|__)(?=\S)(${SATIRLAR})\1(?![*_])`, 'g');
const EGIK = new RegExp(String.raw`(?<![\p{L}\p{N}_])([*_])(?=\S)(${SATIRLAR})\1(?![\p{L}\p{N}_])`, 'gu');
const CIZILI = new RegExp(String.raw`~~(?=\S)(${SATIRLAR})~~`, 'g');

function devirOnizleme(ozet, sinir = 120) {
  if (typeof ozet !== 'string' || !ozet.trim()) return null;
  // Kaçışlar ve kod içindeki noktalama, Markdown işaretleri ayıklanırken korunsun.
  const parcalar = [];
  const duz = ozet
    .replace(KOD_VE_KACIS, (eslesen, ...alanlar) => {
      const { blok, kod, isaret } = alanlar.at(-1);
      return `\0${parcalar.push(blok ?? kod ?? isaret ?? eslesen) - 1}\0`;
    })
    .replace(/^[ \t]*(?:`{3,}|~{3,}).*$/gm, '')
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, '') // alıntı
    // Başvuru biçimli bağlantı: "[ref]: adres" tanım satırı silinir, "[metin][ref]" ve "[metin][]" metin olur
    .replace(/^[ \t]{0,3}\[[^\]\r\n]+\]:[ \t]*\S+(?:[ \t]+(?:"[^"\r\n]*"|'[^'\r\n]*'|\([^()\r\n]*\)))?[ \t]*$/gm, '')
    .replace(/!?\[([^\]\r\n]+)\]\[[^\]\r\n]*\]/g, '$1')
    .replace(/!?\[([^\]\r\n]+)\]\((?:[^()\r\n]|\([^()\r\n]*\))*\)/g, '$1')
    .replace(/^[ \t]*#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/gm, '$1')
    .replace(/^[ \t]*(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, '')
    .replace(CIZILI, '$1')
    .replace(KALIN, '$2')
    .replace(EGIK, '$2')
    // Eski özetler Markdown temizlenmeden kısaltılmış olabilir.
    .replace(/(?:!?\[([^\]\r\n]+)\]\([^\r\n]*|(?<![\p{L}\p{N}_])(?:\*+|_+|`+)(?=\S)([^\r\n]*))…$/u, '$1$2…')
    .replace(/\0(\d+)\0/g, (_, i) => parcalar[i]);
  return metin(duz, sinir);
}
const notOnizleme = j => Object.hasOwn(j, 'onizleme') ? metin(j.onizleme, 120) : devirOnizleme(j.ozet);

// --- gelen/<oda>.md'ye satır ekleme (ana bilgisayar; panodaki "Yönetici'ye not" da bunu kullanır) ---
const gelenGoreli = durumDosyasi => gelenYolu(durumDosyasi).replace(/\\/g, '/'); // Windows'ta da "gelen/x.md" (kayıtta tek biçim)
export function gelenSatiriEkle(oda, temiz, etiketMetni = null) {
  if (!ortakYazabilir()) return null;
  // Metne yapıştırılmış sistem etiketleri ayıklanır (eşleme yalnız sistemin eklediği son etikete bakar)
  temiz = String(temiz).replace(/‹devir:[0-9a-f]*›/g, '').replace(/\s+/g, ' ').trim() + (etiketMetni ? ` ${etiketMetni}` : '');
  const goreli = gelenGoreli(oda.durumDosyasi);
  const dosya = path.join(KOK, goreli);
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  gelenYazimDenetle(dosya); // sembolik bağ ya da gelen/ dışı: hata fırlatır, yazılmaz (topla.mjs)
  if (!fs.existsSync(dosya)) fs.writeFileSync(dosya, `# ${oda.ad} · gelen notlar\n<!-- Ofis panosundan "Yönetici'ye not" ile düşülür. Yönetici okuyunca [x] yapar ya da siler. -->\n\n`, 'utf8');
  const satir = `- [ ] ${yerelZaman(Date.now())} · ${temiz}`;
  // Dosya satır sonuyla bitmiyorsa (elle düzenlenmiş) yeni not önceki satıra yapışmasın.
  const onceki = fs.readFileSync(dosya, 'utf8');
  fs.appendFileSync(dosya, (onceki && !onceki.endsWith('\n') ? '\n' : '') + satir + '\n', 'utf8');
  return { dosya: goreli, satir };
}

// --- Not dosyaları ---
function dosyalar(klasor, desen = /^\d{6}-.*\.json$/, okunamazsa = []) {
  try { return fs.readdirSync(klasor).filter(f => desen.test(f)).sort().map(f => path.join(klasor, f)); }
  catch (h) { return h.code === 'ENOENT' ? [] : okunamazsa; } // klasör yok: boş; okunamadı: çağıran seçer
}
const iptaller = m => new Set(dosyalar(IPTAL_KLASOR(m), /^[0-9a-f]{12}\.json$/).map(f => jsonOku(f)?.id).filter(id => KIMLIK.test(id ?? '')));
function notYaz(not, yayin) {
  // Sıra, kayıttaki ve klasördeki en büyük numaradan devam eder (Mac'in yerel kaydı kaybolsa da sıra geri dönmez).
  const enBuyuk = Number(path.basename(dosyalar(DEVIR_KLASOR(MAKINE)).at(-1) ?? '0').slice(0, 6)) || 0;
  yayin.seq = Math.max(Number(yayin.seq) || 0, enBuyuk) + 1;
  const dosya = path.join(DEVIR_KLASOR(MAKINE), `${String(yayin.seq).padStart(6, '0')}-${not.oturum.slice(6, 14)}-${not.mesaj.slice(0, 8)}.json`);
  const tam = { ...not, id: `${MAKINE}:${not.oturum}:${not.mesaj}`, seq: yayin.seq, makine: MAKINE, yazildi: new Date().toISOString() };
  atomikYaz(dosya, JSON.stringify(tam, null, 2));
  return tam;
}
const yayinOku = () => { const y = jsonOku(YAYIN, null); return y && typeof y === 'object' && y.oturumlar && typeof y.oturumlar === 'object' ? y : null; };

// Acil durum bilgisayarında veya tek kip askıdayken panodaki not paylaşıma bırakılır.
const devirHedefi = TEK_BILGISAYAR ? 'devir notu (ana bilgisayar aktarır)' : "Windows'taki yöneticiye (Windows Ofis aktarır)";
const devirCevabi = satir => [200, { tamam: true, dosya: devirHedefi, satir, devir: true, tekKip: TEK_BILGISAYAR }];
export const devirNotuKimligi = id => typeof id === 'string' && KIMLIK.test(id);
const devirOnaylari = makine => jsonOku(ISLENEN(makine), {})?.devirler ?? {};
// Kaydın yazılma zamanı (iki kayıt ayrışınca hangisinin daha yeni olduğu için; okunamazsa 0)
const onayZamani = makine => Date.parse(jsonOku(ISLENEN(makine), {})?.guncellendi ?? '') || 0;
const sonucDurumu = durum => ['aktarildi', 'islendi', 'silindi', 'iptal'].includes(durum);
// İki teslim kaydı ayrışırsa (rol değişti) daha ileri olan durum gösterilir: islendi/iptal (kesin) > silindi/aktarildi > ötekiler.
// "silindi" ile "aktarıldı" geri dönebilir (satır yeniden görünürse teslim izleyicisi "aktarıldı" yazar): ikisi ayrışırsa daha
// yeni yazılmış kayıt (guncellendi) geçer; zaman bilinmiyorsa eskisi gibi "silindi" (yeniden gönderilebilir) gösterilir.
const DURUM_SIRASI = { islendi: 3, iptal: 3, silindi: 2, aktarildi: 2 };
function gidenNotDurumu(id, karsi, kendi, karsiZaman = 0, kendiZaman = 0) {
  const a = kendi[id], b = karsi[id];
  const sa = DURUM_SIRASI[a] ?? 0, sb = DURUM_SIRASI[b] ?? 0;
  if (sa !== sb) return sa > sb ? a : b;
  if (sa === 2 && a !== b) return kendiZaman && karsiZaman && kendiZaman !== karsiZaman ? (kendiZaman > karsiZaman ? a : b) : 'silindi';
  return a ?? b;
}
const gidenOnayi = id => TEK_BILGISAYAR ? gidenNotDurumu(id, devirOnaylari(KARSI), devirOnaylari(MAKINE), onayZamani(KARSI), onayZamani(MAKINE))
  : gidenNotDurumu(id, devirOnaylari(KARSI), {});
export const istekKimligi = x => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x) ? x : null;
// Aynı istek kimliğiyle daha önce devir kuyruğuna bırakılmış not (yanıt tarayıcıya ulaşmadı, form yeniden gönderildi).
// Bu bilgisayar o arada yazıcı olmuş olsa da (sunucu.mjs → notDus) ikinci kez yazılmasın diye ilk sonucun yanıtı döner.
// Doğrudan gelen/'e yazılan isteklerin sonucu da yerelde saklanır (veri/istekler.json, son 200): sunucu yeniden başlasa da
// aynı istek ikinci kez yazılmaz (sunucu.mjs → notDus). Windows'ta YEREL Ofis klasörüdür (OneDrive'a eşitlenir): kayıt not
// metnini ve satırı TUTMAZ, yalnız istek kimliği, oda, metnin karması ve gelen dosyasının adı. Tekrar istek yalnız "yazıldı"
// yanıtı alır (satır olmadan: geri alma ilk yanıttaki satırla yapılır).
const ISTEKLER = path.join(YEREL, 'veri', 'istekler.json');
export function istekSonucu(kimlik, odaId, temiz) {
  const ik = istekKimligi(kimlik); if (!ik) return null;
  const k = jsonOku(ISTEKLER, []);
  const x = Array.isArray(k) ? k.find(e => e?.ik === ik && e.oda === odaId && e.oz === ozetle(temiz)) : null;
  return x ? [200, { tamam: true, tekrar: true, ...(typeof x.dosya === 'string' ? { dosya: x.dosya } : {}) }] : null;
}
export function istekSonucuYaz(kimlik, odaId, temiz, cevap) {
  const ik = istekKimligi(kimlik); if (!ik) return;
  let k = jsonOku(ISTEKLER, []); if (!Array.isArray(k)) k = [];
  const dosya = typeof cevap?.[1]?.dosya === 'string' ? cevap[1].dosya : null;
  // Eski biçimdeki (metin taşıyan) kayıtlar atılır
  k = [...k.filter(e => e?.ik !== ik && typeof e?.oz === 'string' && !('temiz' in e) && !('cevap' in e)), { ik, oda: odaId, oz: ozetle(temiz), dosya, t: Date.now() }].slice(-200);
  try { atomikYaz(ISTEKLER, JSON.stringify(k)); } catch (h) { console.error('istek kaydı yazılamadı:', h.message); }
}
export function devirIstegi(oda, temiz, kimlik) {
  const ik = istekKimligi(kimlik); if (!ik) return null;
  const var_ = dosyalar(DEVIR_KLASOR(MAKINE)).slice(-500).map(f => jsonOku(f)).find(j => j?.istekKimligi === ik && j.oda === oda.id && j.ozet === temiz);
  return var_ ? devirCevabi(var_.id) : null;
}
export function macNotuDus(oda, temiz, istekKimligi_ = null, ham = temiz) {
  // Yanıt tarayıcıya ulaşmadıysa form yeniden gönderilir: aynı istek kimliği gelirse yeni not yazılmaz
  const ik = istekKimligi(istekKimligi_);
  const once = devirIstegi(oda, temiz, ik); if (once) return once;
  const yayin = yayinOku() ?? { seq: 0, oturumlar: {} };
  const tam = notYaz({ tur: 'not', oda: oda.id, odaAd: oda.ad, oturum: BOS_OTURUM, mesaj: crypto.randomUUID(),
    baslik: 'Panodan not', zaman: new Date().toISOString(), ozet: temiz, onizleme: devirOnizleme(ham), bilincli: true, istekler: [], dosyalar: [], soru: null,
    // tekKip: askıdaki ana bilgisayarın notu (tek kipte her iki bilgisayar; iki kipte beklemedeki Windows): yazabilen alır
    ...(TEK_BILGISAYAR || ANA_BILGISAYAR ? { tekKip: true } : {}), ...(ik ? { istekKimligi: ik } : {}) }, yayin);
  // Not paylaşıma yazıldıysa iş tamamdır; yerel sıra kaydı yazılamasa da (sıra klasörden de bulunur) hata dönülmez,
  // yoksa kullanıcı yeniden gönderir ve not iki kez gider.
  try { atomikYaz(YAYIN, JSON.stringify(yayin, null, 2)); } catch (h) { console.error('yerel sıra kaydı yazılamadı:', h.message); }
  return devirCevabi(tam.id);
}
// Geri al: not silinmez (Windows o an aktarıyor olabilir); iptal isteği bırakılır, Windows uygular.
export function macNotuGeriAl(odaId, id) {
  if (!KIMLIK.test(String(id ?? ''))) return [400, { hata: 'Geri alınamadı.' }];
  const not = dosyalar(DEVIR_KLASOR(MAKINE)).map(f => jsonOku(f)).find(j => j?.id === id && j.oda === odaId);
  if (!not) return [404, { hata: 'Not bulunamadı.' }];
  if (Date.now() - (Date.parse(not.yazildi) || 0) > GERI_AL_SURE || ['aktarildi', 'islendi', 'silindi'].includes(gidenOnayi(id)))
    return [409, { hata: TEK_BILGISAYAR ? 'Süre geçti; devir notu yöneticiye gidiyor.' : "Süre geçti; not Windows'taki yöneticiye gidiyor." }];
  atomikYaz(path.join(IPTAL_KLASOR(MAKINE), `${ozetle(id)}.json`), JSON.stringify({ id, t: new Date().toISOString() }));
  return [200, { tamam: true, iptal: true }];
}

// "Silindi" görünen notu (yönetici görmemiş olabilir) yeniden gönder: aynı içerikle yeni bir not yazılır.
export function macNotuYenidenGonder(id) {
  if (!KIMLIK.test(String(id ?? ''))) return [400, { hata: 'Geçersiz not.' }];
  if (gidenOnayi(id) !== 'silindi') return [409, { hata: 'Yalnız "silindi" görünen not yeniden gönderilir.' }];
  const j = dosyalar(DEVIR_KLASOR(MAKINE)).map(f => jsonOku(f)).find(x => x?.id === id);
  if (!j) return [404, { hata: 'Not bulunamadı.' }];
  const yayin = yayinOku() ?? { seq: 0, oturumlar: {} };
  const { id: _, seq: __, yazildi: ___, istekKimligi: ____, ...icerik } = j;
  const tam = notYaz({ ...icerik, mesaj: crypto.randomUUID(), yeniden: id }, yayin);
  try { atomikYaz(YAYIN, JSON.stringify(yayin, null, 2)); } catch {}
  return [200, { tamam: true, satir: tam.id }];
}

// --- Windows → Mac: yöneticinin son turları (Mac'teki 🛟 vekil işe başlarken okur) ---
// Windows Ofis'i her odanın 👑 yöneticisinin son turlarının kısa özetini paylasim/yonetici/<durum dosyasıyla aynı ad>.md'ye yazar
// (yalnız Windows yazar; Mac yalnız okur). Konuşmalar eşitlenmez; bu dosya yöneticinin henüz durum dosyasına işlemediği son
// gelişmeleri de vekile taşır. Yönetici kaydı değişmedikçe yeniden hesaplanmaz; içerik değişmedikçe dosya yazılmaz.
const YONETICI_KLASOR = path.join(PAYLASIM, 'yonetici');
const TUR_SAYISI = 5;
const yoneticiOnbellek = new Map(); // odaId → { anahtar, icerik }
function turlaraBol(girdiler) {
  const turlar = []; let tur = null;
  for (const j of girdiler) {
    if (insanMiD(j)) { tur = [j]; turlar.push(tur); continue; }
    if (tur) tur.push(j);
  }
  return turlar;
}
const saat = ms => { const d = new Date(ms); return `${iki(d.getDate())}.${iki(d.getMonth() + 1)} ${iki(d.getHours())}:${iki(d.getMinutes())}`; };
// Yönetici özeti paylasim/yonetici/'ye gider: serbest metin kisi.json → paylasimMetni ayarına uyar ('tam' eskisi gibi;
// 'kisa' başlık, istek, yapılan ve soru en çok 40 karakter; 'yok' yalnız zaman ve sayılar). Yazan, ortak dosyaları yazan
// ana bilgisayardır (iki kipte Windows; tek kipte o an yazabilen bilgisayar, etiketlerde onun adı geçer).
function yoneticiOzetleri(v, simdi, kip = paylasimMetniOku()) {
  const harita = kayitlar();
  const ad = MAKINE_ADI[MAKINE];
  const pm = (x, n) => paylasilanMetin(x, kisalt, n, kip);
  for (const oda of v.odalar) {
    if (oda.id === 'lobi' || !oda.durumDosyasi) continue;
    const yoneticiler = oda.oturumlar.filter(s => s.tac && harita.has(s.id) && simdi - s.sonEtkinlik < 7 * GUN);
    if (!yoneticiler.length) continue;
    const anahtar = kip + '|' + yoneticiler.map(s => { let b = 0; try { b = fs.statSync(harita.get(s.id)).size; } catch {} return `${s.id}:${b}:${s.baslik}`; }).join('|');
    if (yoneticiOnbellek.get(oda.id)?.anahtar === anahtar) continue;
    const bolumler = [];
    for (const s of yoneticiler) {
      const y = harita.get(s.id); let boyut; try { boyut = fs.statSync(y).size; } catch { continue; }
      const girdiler = kuyrukSatirlari(y, boyut, 4 * 1024 * 1024);
      const turlar = turlaraBol(girdiler).filter(t => simdi - (Date.parse(t.at(-1).timestamp) || 0) < 7 * GUN).slice(-TUR_SAYISI);
      if (!turlar.length) continue;
      const satirlar = turlar.reverse().map((t, i) => {
        const ts = taslakCikar(t, girdiler);
        const zaman = saat(Date.parse(t.at(-1).timestamp) || 0);
        const surer = i === 0 && !turBitti(t) ? ' (sürüyor)' : '';
        if (kip === 'yok') return [`- **${zaman}${surer}** · ${ts.istekler.length ? `İstek: ${ts.istekler.length}` : 'İstek: (araç/sistem turu)'}`,
          ts.dosyalar.length ? `  Değişen: ${ts.dosyalar.length} dosya` : null, ts.soru ? '  Bekleyen soru: var' : null].filter(Boolean).join('\n');
        return [`- **${zaman}${surer}** · ${ts.istekler.at(-1) ? `İstek: ${pm(ts.istekler.at(-1), 140)}` : 'İstek: (araç/sistem turu)'}`,
          ts.ozet ? `  Yapılan: ${pm(ts.ozet, 600)}` : null,
          ts.dosyalar.length ? `  Değişen: ${ts.dosyalar.map(d => path.basename(d)).join(', ')}` : null,
          ts.soru ? `  Bekleyen soru: ${pm(ts.soru, 200)}` : null].filter(Boolean).join('\n');
      });
      bolumler.push(`## ${kip === 'tam' ? s.baslik : pm(s.baslik, 200) ?? 'Yönetici oturumu'} (${ad})\n${satirlar.join('\n')}`);
    }
    if (!bolumler.length) continue;
    const icerik = `# ${oda.ad} · ${ad} yöneticisinin son turları\n<!-- ${ad} Ofis'i yazar (yalnız okunur). Mac'teki 🛟 vekil işe başlarken okur. En yeni tur üstte. -->\n<!-- paylasimMetni: ${kip} -->\n\n${bolumler.join('\n\n')}\n`;
    const dosya = path.join(YONETICI_KLASOR, path.basename(oda.durumDosyasi));
    let onceki = null; try { onceki = fs.readFileSync(dosya, 'utf8'); } catch {}
    try { if (onceki !== icerik) atomikYaz(dosya, icerik); } catch (h) { console.error('yönetici özeti yazılamadı:', path.basename(dosya), h.message); continue; }
    yoneticiOnbellek.set(oda.id, { anahtar, dosya });
  }
  // Gizlilik kipi değişince (ör. "tam" → "yok") yeniden üretilemeyen eski özetler (yöneticisi arşivlenmiş ya da 7 günden eski
  // odalar) paylaşımda eski kipteki metinle kalmasın. Her tur diskteki dosyaların kip işaretine bakılır: şimdiki kipten daha
  // çok metin taşıyan dosya kaldırılır (bu turda yazılanlar şimdiki kiptedir, dokunulmaz). İşaretsiz dosya (eski sürüm) "tam"
  // sayılır. Silme bu tur başarısız olursa sonraki tur yeniden denenir. Daha az metin taşıyan dosyaya dokunulmaz.
  const DERECE = { yok: 0, kisa: 1, tam: 2 };
  let adlar = []; try { adlar = fs.readdirSync(YONETICI_KLASOR).filter(f => f.endsWith('.md')); } catch {}
  for (const f of adlar) {
    const dosya = path.join(YONETICI_KLASOR, f);
    let ic; try { if (!fs.lstatSync(dosya).isFile()) continue; ic = fs.readFileSync(dosya, 'utf8'); } catch { continue; }
    const dosyaKipi = ic.match(/^<!-- paylasimMetni: (tam|kisa|yok) -->$/m)?.[1] ?? 'tam';
    if (DERECE[dosyaKipi] > DERECE[kip]) {
      try { fs.unlinkSync(dosya); } catch (h) { console.error('eski yönetici özeti kaldırılamadı:', f, h.message); }
      for (const [id, o] of yoneticiOnbellek) if (path.basename(o.dosya ?? '') === f) yoneticiOnbellek.delete(id);
    }
  }
}

// --- 1. Özet: bu bilgisayarda son 7 günde çalışılan odalar ---
let ozetSon = { t: 0, icerik: undefined };
function ozetYaz(v, simdi) {
  const odalar = v.odalar.filter(o => o.id !== 'lobi' && simdi - o.sonEtkinlik < 7 * GUN).map(o => {
    const s = o.oturumlar[0]; // en son çalışılan açık oturum
    return { id: o.id, ad: o.ad, kat: o.kat, son: o.sonEtkinlik, calisan: o.calisan, oturum: o.oturumlar.filter(x => simdi - x.sonEtkinlik < 7 * GUN).length,
      sonBaslik: s ? paylasilanMetin(s.baslik, kisalt, 80) : null, /* kisi.json → paylasimMetni */ vekil: o.oturumlar.some(x => x.vekil), bekleyen: o.bekleyen };
  }).sort((a, b) => b.son - a.son).slice(0, 30);
  const icerik = JSON.stringify(odalar);
  // Tek kipte nabız rolü de taşır (makine.mjs → tekKipAskida): şu an askıda mı, hangi yazıcı seçimini okudu. Değişince hemen
  // yazılır: rol değişiminde yeni yazıcı, eski yazıcının durduğunu bu işaretten görür. İki bilgisayar kipinde bu işaretler
  // yazılmaz; nabız eski düzende.
  // islenen (her kipte): bu bilgisayarın son teslim kaydının zamanı; yazıcı olan öbürü bunu görmeden teslime başlamaz (devirAl).
  const islenen = jsonOku(ISLENEN(MAKINE), null)?.guncellendi ?? null;
  const bayrak = TEK_BILGISAYAR ? { kip: 'tek', ana: ANA_BILGISAYAR, askida: tekKipAskida(), yazici: tekYazici(), islenen } : {};
  // Bırakma kaydı (makine.mjs → yaziciKaydiYaz): askıya geçiş zamanı, askıda nabızdan ÖNCE yerelde saklanır.
  // İki kipte geçici yazma engeli (ör. kisi.json bir tur okunamadı) bırakma sayılmaz; yazabilince eski kayıt silinir
  // (makine.mjs → yaziciKaydiTemizle). Yazıcılık kisi.json ile açıkça Mac'e bırakıldıysa (tek kip, tekYazici: "mac") bu
  // gerçek bir bırakmadır, kaydedilir: iki kipe dönüşte Mac'in onayı beklenir (makine.mjs → ikiKipBekliyor).
  if (TEK_BILGISAYAR) yaziciKaydiYaz(!bayrak.askida, simdi);
  else if (ANA_BILGISAYAR) {
    const a = canliAyar();
    if (ortakYazabilir()) yaziciKaydiTemizle();
    else if (!a.okunamadi && a.bilgisayarlar === 'tek' && a.tekYazici === KARSI) yaziciKaydiYaz(false, simdi);
  }
  const bayrakMetni = JSON.stringify(bayrak);
  const dosya = path.join(PAYLASIM, `${MAKINE}.json`);
  if (ozetSon.icerik === undefined) { // sunucu yeni açıldı: diskteki son yazımı bil
    const j = jsonOku(dosya, null);
    // Tek kipte açılışta ilk nabız hemen yazılır: öbür bilgisayar bu bilgisayarın açıldığını ve rolünü hemen görsün.
    // İki kipe dönüldüyse (son nabız tek kip işaretli) de hemen yazılır: öbürü "askıda" işaretli eski nabza bakıp yazmasın.
    ozetSon = { t: TEK_BILGISAYAR || j?.kip === 'tek' ? 0 : Date.parse(j?.guncellendi ?? 0) || 0, icerik: JSON.stringify(j?.odalar ?? null), bayrak: bayrakMetni };
  }
  const gecen = simdi - ozetSon.t;
  const hemen = TEK_BILGISAYAR && bayrakMetni !== ozetSon.bayrak;
  // Nabız 30 dk'da bir yenilenir (dakikalık tur için 2 dk pay); tazelik eşiği bunun iki katıdır (makine.mjs → NABIZ_TAZE).
  if (!hemen && (icerik === ozetSon.icerik ? gecen < OZET_NABIZ - 2 * DK : gecen < OZET_ARALIK)) return;
  // bilgisayarAdi: öbür bilgisayar OneDrive çakışma kopyalarını ("<ad>-<BİLGİSAYARADI>.json") tanısın (makine.mjs).
  atomikYaz(dosya, JSON.stringify({ makine: MAKINE, guncellendi: new Date(simdi).toISOString(), ...bayrak, ...(!TEK_BILGISAYAR && islenen ? { islenen } : {}),
    ...(BILGISAYAR_ADI ? { bilgisayarAdi: BILGISAYAR_ADI } : {}), odalar }, null, 2));
  ozetSon = { t: simdi, icerik, bayrak: bayrakMetni };
}

// --- 2. Mac: tur bitince devir notu ---
const metinler = j => { const c = j.message?.content; return typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter(b => b.type === 'text' && b.text).map(b => b.text) : []; };
// Senin yazdığın kısım: uygulamanın eklediği "<system-reminder>…" gibi bloklar ve satır içi etiketli ekler ayıklanır
const UYGULAMA_ETIKETI = /<(system-reminder|wake|task-notification|command-[a-z-]+|local-command-[a-z-]+|ide_[a-z_]+|user-prompt-submit-hook)\b[^>]*>[\s\S]*?<\/\1>/g;
const insanMetni = j => metinler(j).map(t => t.replace(UYGULAMA_ETIKETI, ' ')).join(' ').replace(/\s+/g, ' ').trim();
// Senin mesajın mı? Kökeni yazılmamış eski kayıtlarda uygulama etiketiyle başlayan metin de, etiket ayıklandıktan sonra
// geriye yazı kalıyorsa senin mesajındır (topla'daki insanMi bunları dışarıda bırakır)
const insanMiD = j => insanMi(j) || (j.type === 'user' && !j.origin && !j.turnOrigin && !j.isMeta && !j.isCompactSummary && Array.isArray(j.message?.content)
  && !j.message.content.some(b => b.type === 'tool_result') && !!insanMetni(j));
const araclar = j => Array.isArray(j.message?.content) ? j.message.content.filter(b => b.type === 'tool_use') : [];
const BITIREN = b => /wrap_up$/.test(b.name); // turu kapatan araç: sonucu gelince Claude kapanış yazısını yazar ya da susar
// Tur bitti mi? Son mesaj araçsız bir Claude yanıtıysa, soru kutusuysa ya da yalnız wrap_up sonucuysa bitmiştir.
// Başka bir araç çağrısı ya da sonucu Claude'un sürdüğünü (ya da onay beklediğini) gösterir; senin mesajın da öyle.
function turBitti(girdiler) {
  const son = girdiler.at(-1);
  if (!son) return false;
  if (son.type === 'assistant') return araclar(son).every(b => b.name === 'AskUserQuestion'); // wrap_up sonucu henüz gelmediyse sürüyor
  const c = son.message?.content;
  if (insanMi(son) || !Array.isArray(c) || !c.length || !c.every(b => b.type === 'tool_result')) return false;
  if (c.some(b => b.is_error === true)) return false; // hatalı sonuç: Claude yeniden deneyecek
  const kimler = new Set(c.map(b => b.tool_use_id));
  const cagri = girdiler.slice(0, -1).reverse().find(j => j.type === 'assistant' && araclar(j).some(b => kimler.has(b.id)));
  return !!cagri && araclar(cagri).filter(b => kimler.has(b.id)).every(BITIREN);
}
// "Devir notu:", "**Devir notu:**", "**Devir notu**:", "## Devir notu" (satır sonunda). Başlık sayılması için "notu" kelimesi
// bitmeli ve ardından iki nokta, uzun tire ya da satır sonu gelmeli: "Devir notunda bu oturumun…" ya da "Devir notu bırakıldı." başlık
// değildir (eskiden "notu" eşleşip özet kelime ortasından, "nda bu oturumun…" diye başlıyordu).
const DEVIR_BASLIK = /(?:^|\n)[ \t]*(?:#{1,3}[ \t]*)?\**[ \t]*devir notu(?![\p{L}\p{N}])[ \t]*\**[ \t]*(?:[:—–][ \t]*\**|(?=\r?\n|$))\s*/iu;
function taslakCikar(yeni, tumu = yeni) {
  const sonuclar = yeni.filter(j => j.type === 'user' && Array.isArray(j.message?.content)).flatMap(j => j.message.content.filter(b => b.type === 'tool_result'));
  const basarisiz = new Set(sonuclar.filter(b => b.is_error === true).map(b => b.tool_use_id));
  const sonucMetni = b => typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.filter(x => x.type === 'text').map(x => x.text).join(' ') : '';
  // Soru kutusuna verdiğin cevap da istektir (karar Windows'a ulaşsın)
  // (soru kutusu önceki notta yayımlanmış olabilir: çağrı imlecin gerisinde aranır)
  const sorular = new Map(tumu.flatMap(j => araclar(j)).filter(b => b.name === 'AskUserQuestion').map(b => [b.id, b.input?.questions?.[0]?.question ?? '']));
  const istekler = [];
  for (const j of yeni) {
    if (insanMiD(j)) { const t = kisalt(insanMetni(j), 140); if (t) istekler.push(t); continue; }
    if (j.type === 'user' && Array.isArray(j.message?.content))
      for (const b of j.message.content) if (b.type === 'tool_result' && sorular.has(b.tool_use_id) && !b.is_error) istekler.push(kisalt(`"${sorular.get(b.tool_use_id)}" → ${sonucMetni(b)}`, 140));
  }
  istekler.splice(0, Math.max(0, istekler.length - 3));
  const degisen = [];
  for (const j of yeni) for (const b of araclar(j)) {
    const y = /^(Edit|Write|NotebookEdit|MultiEdit)$/.test(b.name) ? b.input?.file_path ?? b.input?.notebook_path : null;
    if (typeof y === 'string') { const k = kisaYol(y); if (!degisen.includes(k)) degisen.push(k); }
  }
  let hamOzet = null, ozetSiniri = 600, bilincli = false;
  for (const j of yeni.slice().reverse()) { // önce bilinçli devir notu (en sonuncusu)
    if (j.type !== 'assistant') continue;
    const t = metinler(j).find(x => DEVIR_BASLIK.test(x));
    if (t) { hamOzet = t.slice(t.search(DEVIR_BASLIK)).replace(DEVIR_BASLIK, ''); bilincli = true; break; }
  }
  if (!hamOzet?.trim()) for (const j of yeni.slice().reverse()) { // yoksa son "sonraki adım" özeti
    const w = araclar(j).find(b => BITIREN(b) && typeof b.input?.recap === 'string' && !basarisiz.has(b.id));
    if (w) { hamOzet = w.input.recap; ozetSiniri = 400; break; }
  }
  if (!hamOzet?.trim()) { hamOzet = yeni.filter(j => j.type === 'assistant').flatMap(metinler).at(-1) || null; ozetSiniri = 300; }
  // Bekleyen soru: son insan mesajından sonraki son soru kutusu ya da "sonraki adım" sorusu (cevaplanmış eski sorular sayılmaz)
  let soru = null;
  const sonInsan = yeni.findLastIndex(insanMiD);
  const cevaplanan = new Set(yeni.flatMap(j => j.type === 'user' && Array.isArray(j.message?.content) ? j.message.content.filter(b => b.type === 'tool_result').map(b => b.tool_use_id) : []));
  for (const j of yeni.slice(sonInsan + 1).reverse()) {
    const b = araclar(j).find(x => (BITIREN(x) && typeof x.input?.ask === 'string' && !basarisiz.has(x.id)) || (x.name === 'AskUserQuestion' && !cevaplanan.has(x.id)));
    if (b) { soru = kisalt(b.name === 'AskUserQuestion' ? b.input?.questions?.[0]?.question ?? 'bir soru soruyor' : b.input.ask, 200); break; }
  }
  // Pano önizlemesi ham metinden çıkar; yöneticinin notundaki Markdown korunur.
  return { istekler, dosyalar: degisen.slice(-12), ozet: hamOzet ? kisalt(hamOzet, ozetSiniri) : null,
    onizleme: devirOnizleme(hamOzet), bilincli, soru };
}
const bitmemis = new Map(); // oturum → turu bitmemiş görülen kayıt boyutu (yarım kalmış oturum dakikada bir yeniden okunmasın)
function macDevirUret(v, simdi) {
  let yayin = yayinOku();
  const ilk = yayin === null; // ilk çalıştırma: 24 saatten eski turlar için not çıkarılmaz (geçmiş yağmasın)
  yayin ??= { seq: 0, oturumlar: {} };
  const harita = kayitlar();
  const adaylar = [];
  for (const [id, b] of bitmemis) if (!harita.has(id)) bitmemis.delete(id); // kapanan oturumlar önbellekten çıkar
  for (const oda of v.odalar) {
    if (oda.id === 'lobi') continue; // odası olmayan oturumun yöneticisi yok
    for (const s of oda.oturumlar) if (harita.has(s.id)) adaylar.push({ oda, s, kayit: harita.get(s.id), son: s.sonEtkinlik, soru: s.bekliyor?.metin ?? null });
  }
  const odaHaritasi = new Map(v.odalar.map(o => [o.id, o]));
  for (const a of sonArsivlenenler()) { // iş bitip hemen arşivlenen oturum
    const oda = odaHaritasi.get(a.odaId);
    if (oda && oda.id !== 'lobi') adaylar.push({ oda, s: { id: a.id, baslik: a.baslik, vekil: a.vekil }, kayit: a.kayit, son: a.sonEtkinlik, soru: null });
  }
  let degisti = ilk;
  for (const { oda, s, kayit, son: sonEtkinlik, soru } of adaylar) {
    const onceki = yayin.oturumlar[s.id];
    // Hiç görülmemiş oturum 7 günden eskiyse taranmaz; imleci bilinen oturumun yayımlanmamış turu ise Mac ne kadar kapalı kalsa da çıkar
    if (!onceki && simdi - sonEtkinlik > 7 * GUN) continue;
    let boyut; try { boyut = fs.statSync(kayit).size; } catch { continue; }
    if (onceki?.boyut === boyut || bitmemis.get(s.id) === boyut) continue; // kayıt değişmedi
    // Son nottan bu yana olan her şey okunur: kuyruk son not bulunana dek genişletilir (çok büyük araç çıktıları olabilir).
    let girdiler = [], tamam = false;
    for (const mb of [4, 16, 64]) {
      girdiler = kuyrukSatirlari(kayit, boyut, mb * 1024 * 1024);
      // Önceki not yoksa bu turun başı (senin mesajın) okunana dek genişletilir.
      tamam = (onceki ? girdiler.some(j => j.uuid === onceki.mesaj) : girdiler.some(insanMi)) || boyut <= mb * 1024 * 1024;
      if (tamam) break;
    }
    // Son tur sürüyorsa (ya da yarım kaldıysa) ondan önceki TAMAMLANMIŞ tura kadar olan iş yine devredilir:
    // senin son mesajından önceki kısım bitmiş bir turla bitiyorsa imleç oraya kadar ilerler, sürmekte olan tur sonraki nota kalır.
    if (!turBitti(girdiler)) {
      const k = girdiler.findLastIndex(insanMiD);
      const once = k > 0 ? girdiler.slice(0, k) : [];
      if (once.length && turBitti(once) && once.at(-1).uuid !== onceki?.mesaj && (!onceki || once.some(j => j.uuid === onceki.mesaj))) girdiler = once;
      else { bitmemis.set(s.id, boyut); continue; } // tur sürüyor: kayıt büyüyünce yeniden bakılır
    }
    const son = girdiler.at(-1);
    if (!son?.uuid) { bitmemis.set(s.id, boyut); continue; }
    bitmemis.delete(s.id);
    const t = Date.parse(son.timestamp) || 0;
    if (simdi - t < SESSIZ_MS) continue;
    // İlk çalıştırmada ya da hiç görülmemiş bir oturumda 24 saatten eski tur için not çıkmaz (eski işler "yeni" sanılmasın)
    if (onceki?.mesaj === son.uuid || ((ilk || !onceki) && simdi - t > GUN)) { yayin.oturumlar[s.id] = { mesaj: son.uuid, boyut }; degisti = true; continue; }
    const i = onceki ? girdiler.findIndex(j => j.uuid === onceki.mesaj) : -1;
    // İlk devirde yalnız son turun 24 saati: yeniden açılan eski oturumun önceki günlerdeki istekleri nota karışmasın
    const taslak = taslakCikar(onceki ? girdiler.slice(i + 1) : girdiler.filter(j => t - (Date.parse(j.timestamp) || 0) <= GUN), girdiler);
    // Kayıt baştan okunamadıysa (64 MB'tan uzun tur) eldekiyle yine de not çıkar: hiç not çıkmamasından iyidir.
    const yazilacak = taslak.istekler.length || taslak.dosyalar.length || taslak.bilincli || (!tamam && taslak.ozet);
    if (!yazilacak && !tamam) { bitmemis.set(s.id, boyut); continue; } // hiçbir şey çıkarılamadı: imleç ilerlemez
    if (yazilacak)
      notYaz({ tur: 'devir', oda: oda.id, odaAd: oda.ad, oturum: s.id, mesaj: son.uuid, baslik: kisalt(s.baslik, 80), vekil: !!s.vekil,
        zaman: new Date(t).toISOString(), eksik: !tamam || undefined, ...taslak, ...(TEK_BILGISAYAR ? { tekKip: true } : {}) }, yayin);
    yayin.oturumlar[s.id] = { mesaj: son.uuid, boyut };
    degisti = true;
    atomikYaz(YAYIN, JSON.stringify(yayin, null, 2)); // her nottan hemen sonra: kesinti olursa aynı not ikinci kez çıkmasın
  }
  if (degisti) atomikYaz(YAYIN, JSON.stringify(yayin, null, 2));
}

// --- 3. Windows: Mac notlarını yöneticilere aktar ---
// Paylaşımdan gelen dosya güvenilmez sayılır: alanlar tek tek denetlenir, biçimi bozuk not yalnız kendisi atlanır.
function notuDenetle(j, kaynak = KARSI) {
  if (!j || typeof j !== 'object' || !devirNotuKimligi(j.id) || !j.id.startsWith(`${kaynak}:`) || j.makine !== kaynak || typeof j.oda !== 'string') return null;
  const tur = j.tur === 'not' ? 'not' : 'devir';
  return { id: j.id, oturum: typeof j.oturum === 'string' ? j.oturum : '', oda: j.oda, tur, baslik: metin(j.baslik, 80) ?? '(adsız)', odaAd: metin(j.odaAd, 80), vekil: j.vekil === true, bilincli: j.bilincli === true,
    ozet: tur === 'not' ? (typeof j.ozet === 'string' ? j.ozet.replace(/\s+/g, ' ').trim().slice(0, 1000) : '') : metin(j.ozet, 600),
    istekler: dizi(j.istekler, 140).slice(-3), dosyalar: dizi(j.dosyalar, 160).slice(-12), soru: metin(j.soru, 200),
    zaman: typeof j.zaman === 'string' && !Number.isNaN(Date.parse(j.zaman)) ? j.zaman : null, eksik: j.eksik === true, tekKip: j.tekKip === true };
}
// Aynı oturumun aynı anda gelen birden çok notu tek satırda birleştirilir (gün boyu Mac'te çalışılınca yönetici onlarca satır
// görmesin): son notun özeti ve sorusu, son 3 istek, bütün değişen dosyalar; etiket son notun.
function birlestir(grup) {
  if (grup.length === 1) return grup[0];
  const son = grup.at(-1);
  return { ...son, turSayisi: grup.length, bilincli: grup.some(j => j.bilincli), eksik: grup.some(j => j.eksik),
    istekler: grup.flatMap(j => j.istekler).slice(-3), dosyalar: [...new Set(grup.flatMap(j => j.dosyalar))].slice(-12) };
}
function satirMetni(j) {
  return [
    // Tek kipte panodan not, doğrudan gelen/'e düşülmüş gibi öneksiz yazılır (tek kullanıcı, tek pano); iki kipte önek kalır.
    j.tur === 'not' ? (j.tekKip ? j.ozet : `💻 ${j.id.startsWith('windows:') ? "Windows'tan" : "Mac'ten"} not: ${j.ozet}`)
      : `💻 ${j.id.startsWith('windows:') ? "Windows'ta" : "Mac'te"} çalışıldı (${j.vekil ? '🛟 ' : ''}${j.baslik}${j.turSayisi > 1 ? `, ${j.turSayisi} tur` : ''}${j.bilincli ? ', devir notu' : ''}): ${j.ozet ?? '(özet yok)'}`,
    j.soru ? `bekleyen soru: ${j.soru}` : null,
    j.istekler.length ? `istek: ${j.istekler.join(' / ')}` : null,
    j.dosyalar.length ? `değişen: ${j.dosyalar.map(d => path.basename(d)).join(', ')}` : null,
    j.eksik ? '(konuşma çok uzun; özet eksik olabilir)' : null,
  ].filter(Boolean).join(' | ');
}
const satirlarOku = goreli => { // null: okunamadı (dokunma); 'yok': dosya yok
  try { return fs.readFileSync(path.join(KOK, goreli), 'utf8').split(/\r?\n/); }
  catch (h) { return h.code === 'ENOENT' ? 'yok' : null; }
};
// Satırın kendi etiketi: içindeki SON etiket (yönetici etiketin arkasına not ekleyebilir; metne yapıştırılmış eski etiket öndedir).
const etiketliSatir = (satirlar, id) => { const e = etiket(id); return Array.isArray(satirlar) ? satirlar.findIndex(l => l.match(/‹devir:[0-9a-f]{12}›/g)?.at(-1) === e) : -1; };
// Aktarım kaydı: bozuksa null (aktarım durur); yoksa paylaşılan onaydan geri kurulur (işlenmiş notlar yeniden teslim edilmesin).
function alinanOku() {
  let ham;
  try { ham = fs.readFileSync(ALINAN, 'utf8'); }
  catch (h) {
    if (h.code !== 'ENOENT') return null;
    // Kayıt yok: ilk kurulum mu, kayıp mı? Paylaşılan onay varsa ondan geri kurulur; onay var ama okunamıyorsa beklenir.
    let onayHam;
    try { onayHam = fs.readFileSync(ISLENEN(MAKINE), 'utf8'); } catch (e) { return e.code === 'ENOENT' ? {} : null; }
    let onay; try { onay = JSON.parse(onayHam); } catch { return null; }
    if (!onay || typeof onay.devirler !== 'object' || onay.devirler === null || Array.isArray(onay.devirler)) return null; // biçimi bozuk onay: bekle
    const d = onay.devirler;
    const yer = onay?.dosyalar && typeof onay.dosyalar === 'object' ? onay.dosyalar : {};
    const tem = onay?.temsiller && typeof onay.temsiller === 'object' ? onay.temsiller : {};
    return Object.fromEntries(Object.entries(d).filter(([id, x]) => KIMLIK.test(id) && DURUMLAR.has(x))
      .map(([id, x]) => [id, { durum: x, t: 0, geriKuruldu: true, ...(typeof yer[id] === 'string' && /^gelen[\/\\][^/\\]+\.md$/.test(yer[id]) ? { dosya: yer[id].replace(/\\/g, '/') } : {}), ...(KIMLIK.test(tem[id] ?? '') ? { temsil: tem[id] } : {}) }]));
  }
  try { const j = JSON.parse(ham); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; }
}
function devirAl() {
  // İki kipinde Windows her zamanki gibi Mac notlarını alır. Askıda bırakılmış panodaki notları yazabilen ana bilgisayar alır.
  // Tek kipte iki klasörün bütün notları adaydır: askıdaki bilgisayarın notları tekKip işaretlidir; işaretsizler iki kipten
  // kalmıştır (Mac bıraktı, Windows kip değişmeden teslim almadı). Kendi iki kip notlarımızı öbür bilgisayarın (iki kipteki
  // alıcının) teslim kaydına bakarak alırız: o kayıt okunamıyorsa alınmaz (teslim edilmiş not yinelenmesin).
  const adaylar = [];
  // Öbür bilgisayarın teslim kaydı bir kez okunur ve biçimi denetlenir ({ devirler: null } ya da dizi geçersiz sayılır).
  const nesneMi = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const karsiKayit = (() => { const j = jsonOku(ISLENEN(KARSI), null); return nesneMi(j) && nesneMi(j.devirler) ? j : null; })();
  const karsiKaydiVar = !!karsiKayit;
  // Rol değişimi: eski yazıcı durduğunda nabzına son teslim kaydının zamanını (islenen) yazar. Bu bilgisayar o kaydı (ya da
  // daha yenisini) görmeden teslime başlamaz: kayıt nabızdan geç eşitlenirse teslim edilmiş not yeniden eklenmesin.
  // Kaydın biçimi bozuk olsa da zamanı sayılır (bozuk kayıt beklemeyi süresiz uzatmasın; içeriği kullanılmaz). Elle devralmada
  // (kisi.json → tekDevral) devralmadan önce yazılmış nabzın beklediği kayıt aranmaz.
  const karsiNabiz = karsiOzeti(), beklenenKayit = Date.parse(karsiNabiz?.islenen ?? '');
  const hamKayitZamani = Date.parse(jsonOku(ISLENEN(KARSI), null)?.guncellendi ?? '');
  const devral = tekDevralOku(), nabizZamani = Date.parse(karsiNabiz?.guncellendi ?? '');
  if (Number.isFinite(beklenenKayit) && !(hamKayitZamani >= beklenenKayit) && !(devral !== null && nabizZamani <= devral)) {
    console.log(`devir: öbür bilgisayarın (${MAKINE_ADI[KARSI]}) son teslim kaydı henüz eşitlenmedi; aktarım bekliyor.`); return;
  }
  for (const kaynak of [KARSI, MAKINE]) for (const f of dosyalar(DEVIR_KLASOR(kaynak))) {
    const ham = jsonOku(f);
    if (TEK_BILGISAYAR) { if (ham?.tekKip !== true && kaynak === MAKINE && !karsiKaydiVar) continue; }
    // İki kipte kendi notlarımız yalnız tek kipten kalmış olabilir (askıdayken bırakılan panodan not ve oturum notu)
    else if (kaynak === MAKINE && ham?.tekKip !== true) continue;
    adaylar.push({ f, ham, kaynak });
  }
  if (TEK_BILGISAYAR && !adaylar.length) return;
  const alinan = alinanOku();
  if (!alinan) { console.error('devir-alinan.json bozuk: aktarım durduruldu (yeniden teslim olmasın). Dosyayı onarın ya da silin.'); return; }
  let degisti = !fs.existsSync(ALINAN); // geri kurulan kayıt diske yazılsın
  const kaydet = () => atomikYaz(ALINAN, JSON.stringify(alinan, null, 2));
  const odalar = esleme().odalar ?? [];
  const iptal = new Set([...iptaller(KARSI), ...iptaller(MAKINE)]);
  const karsiOnay = karsiKayit?.devirler ?? {};
  const karsiYer = nesneMi(karsiKayit?.dosyalar) ? karsiKayit.dosyalar : {}, obTemsil = nesneMi(karsiKayit?.temsiller) ? karsiKayit.temsiller : {};
  const simdi = Date.now();
  const teslim = [];
  // Aynı (oda, oturum) oturum notları tek satırda birleşir ve satırda yalnız grubun son notunun etiketi durur. Bir notun daha
  // önce teslim edilip edilmediği, kendi etiketiyle ve gruptaki sonraki notların etiketleriyle aranır (kayıt kaybolsa ya da
  // öbür bilgisayarın kaydı geç eşitlense de birleşik satırın erken üyeleri yeniden eklenmez).
  const grupIdleri = new Map();
  for (const { ham, kaynak } of adaylar) { const j0 = notuDenetle(ham, kaynak); if (j0?.tur === 'devir') { const k = `${j0.oda}|${j0.oturum}`; (grupIdleri.get(k) ?? grupIdleri.set(k, []).get(k)).push(j0.id); } }
  // Birleştirilmiş satırın temsilcisi: kesinti sonrası uzlaştırmada grubun herhangi bir notu temsilcinin etiketiyle bulunur
  for (const { f, ham, kaynak } of adaylar) {
    try {
      const j = notuDenetle(ham, kaynak); // yarım eşitlenmiş ya da bozuk: bu tur atlanır, sonra yeniden denenir
      if (!j) continue;
      // Öbür bilgisayar teslim etmiş olabilir: tek kipte önceki yazıcı ya da iki kipteki alıcı; iki kipte, tek kipteyken yazıcı olan Mac.
      // Öbürünün "aktarıldı" (henüz okunmamış) kaydı izlemeye devralınır (bizde "bekliyor" ya da "oda-yok" kalmış olsa da): yönetici satırı [x] yapınca ya da silince durum
      // burada güncellenir (askıdaki eski yazıcı artık bakmaz). Teslim yinelenmez.
      if (sonucDurumu(karsiOnay[j.id])) {
        const yer = karsiYer[j.id];
        if (karsiOnay[j.id] === 'aktarildi' && (!alinan[j.id] || ['bekliyor', 'oda-yok'].includes(alinan[j.id].durum)) && typeof yer === 'string' && /^gelen[\/\\][^/\\]+\.md$/.test(yer)) {
          alinan[j.id] = { durum: 'aktarildi', oda: j.oda, odaAd: j.odaAd, dosya: yer.replace(/\\/g, '/'), t: simdi, onizleme: notOnizleme(ham), zaman: j.zaman,
            kaynak: path.basename(f), devralindi: true, ...(KIMLIK.test(obTemsil[j.id] ?? '') ? { temsil: obTemsil[j.id] } : {}) };
          degisti = true;
        }
        continue;
      }
      const a = alinan[j.id];
      const uzlastir = a?.geriKuruldu && !a.dosya && a.durum === 'aktarildi'; // dosyası bilinmeyen geri kurulmuş kayıt
      if (a && !uzlastir && !['oda-yok', 'bekliyor'].includes(a.durum)) continue;
      const oda = odalar.find(o => o.id === j.oda && !o.gizli && o.durumDosyasi);
      if (!oda && !uzlastir && iptal.has(j.id)) { alinan[j.id] = { durum: 'iptal', t: simdi }; degisti = true; continue; } // hiç teslim edilmedi
      if (!oda) { // eşleme gelince yeniden denenir; teslim edilmiş kayıt ve bekleme başlangıcı korunur
        if (!uzlastir && a?.durum !== 'oda-yok') { alinan[j.id] = { durum: 'oda-yok', t: simdi, ilk: a?.ilk ?? simdi, kaynak: path.basename(f) }; degisti = true; }
        continue;
      }
      const goreli = gelenGoreli(oda.durumDosyasi);
      const mevcut = satirlarOku(goreli);
      if (mevcut === null) continue; // okunamadı: sonra
      const kayit = { durum: 'aktarildi', oda: oda.id, odaAd: oda.ad, dosya: goreli, t: simdi, onizleme: notOnizleme(ham), zaman: j.zaman, kaynak: path.basename(f) };
      // Kesintiden sonra: satır zaten eklenmişse (kayıt yazılamamıştı) yalnız kayda geçirilir, iptal artık uygulanmaz.
      const esler = j.tur === 'devir' ? grupIdleri.get(`${j.oda}|${j.oturum}`) ?? [j.id] : [j.id];
      // Sonraki bir notun etiketli satırı bu notu ancak satırın üye listesinde (‹üyeler:…›) adı geçiyorsa kapsar: tek başına
      // teslim edilmiş sonraki not, geç gelen önceki notu "teslim edildi" saydırmasın.
      const bulunan = esler.slice(Math.max(0, esler.indexOf(j.id))).find(id => { const i = etiketliSatir(mevcut, id);
        return i >= 0 && (id === j.id || (mevcut[i].match(/‹üyeler:([0-9a-f,]+)›/)?.[1].split(',') ?? []).includes(ozetle(j.id))); });
      if (bulunan) { alinan[j.id] = { ...kayit, ...(bulunan !== j.id ? { temsil: bulunan } : {}) }; kaydet(); degisti = true; continue; }
      if (uzlastir) { alinan[j.id] = kayit; degisti = true; continue; } // aktarılmıştı, satır şimdi yok: olağan yokluk sayacına bırakılır
      if (iptal.has(j.id)) { alinan[j.id] = { durum: 'iptal', t: simdi }; degisti = true; continue; }
      // Panodan düşülen not: geri alınabilsin diye ilk görüldükten NOT_BEKLE sonra aktarılır.
      if (j.tur === 'not') {
        if (!a?.ilk) { alinan[j.id] = { durum: 'bekliyor', ilk: simdi, t: simdi, kaynak: path.basename(f) }; degisti = true; continue; }
        if (simdi - a.ilk < NOT_BEKLE) { if (a.durum !== 'bekliyor') { a.durum = 'bekliyor'; degisti = true; } continue; }
      }
      teslim.push({ j, oda, kayit });
    } catch (h) { console.error('devir notu aktarılamadı:', path.basename(f), h.message); }
  }
  // Teslim: panodan notlar tek tek; oturum notları (oda, oturum) başına tek satır (temsilci: grubun son notu)
  const gruplar = new Map();
  for (const x of teslim) { const k = x.j.tur === 'not' ? x.j.id : `${x.oda.id}|${x.j.oturum}`; (gruplar.get(k) ?? gruplar.set(k, []).get(k)).push(x); }
  for (const grup of gruplar.values()) {
    try {
      const temsil = grup.at(-1).j.id;
      // Birleşik satır üyelerinin kısa kimliklerini taşır (kurtarmada hangi notları kapsadığı bilinsin)
      const uyeler = grup.length > 1 ? ` ‹üyeler:${grup.map(x => ozetle(x.j.id)).join(',')}›` : '';
      if (!gelenSatiriEkle(grup[0].oda, satirMetni(birlestir(grup.map(x => x.j))) + uyeler, etiket(temsil))) break;
      for (const x of grup) alinan[x.j.id] = { ...x.kayit, ...(x.j.id !== temsil ? { temsil } : {}) };
      kaydet(); degisti = true;
    } catch (h) { console.error('devir notu aktarılamadı:', grup.at(-1).j.id, h.message); }
  }
  // Yönetici okudu mu? [x] → işlendi. Satır ya da dosya YOK_TUR tur üst üste yok → silindi; okunmamış satır geri gelirse yöneticide.
  const okunan = new Map();
  for (const [id, a] of Object.entries(alinan)) {
    if (!a?.dosya || !['aktarildi', 'silindi'].includes(a.durum)) continue;
    if (!okunan.has(a.dosya)) okunan.set(a.dosya, satirlarOku(a.dosya));
    const satirlar = okunan.get(a.dosya); if (satirlar === null) continue; // okunamadı: dokunma
    const i = etiketliSatir(satirlar, a.temsil ?? id); // birleştirilmiş satırda temsilcinin etiketi
    if (i >= 0 && /^[-*]\s+\[[xX]\]/.test(satirlar[i])) { Object.assign(a, { durum: 'islendi', islendi: simdi }); delete a.yok; degisti = true; continue; }
    if (i >= 0) { // okunmamış satır yerinde
      if (a.durum !== 'aktarildi' || a.yok) { a.durum = 'aktarildi'; delete a.yok; degisti = true; }
      continue;
    }
    if (a.durum === 'silindi') continue;
    // Satır [x] olmadan kayboldu: yönetici sildi ya da (eşzamanlı düzenlemede) üzerine yazıldı. "İşlendi" sayılmaz;
    // "silindi" olarak ayrı gösterilir (yönetici görmemiş olabilir). Düzenleyici o an yazıyor olabilir: birkaç tur beklenir.
    a.yok = (a.yok ?? 0) + 1; degisti = true;
    if (a.yok >= YOK_TUR) { Object.assign(a, { durum: 'silindi', silindi: simdi }); delete a.yok; }
  }
  if (degisti) kaydet();
  // Paylaşılan onay: yereldeki kayıttan farklıysa (önceki yazım başarısız olduysa da) yeniden yazılır.
  // dosyalar: kayıt kaybolursa geri kurulan kaydın hangi gelen dosyasında aranacağı
  const gecerli = Object.entries(alinan).filter(([, a]) => a?.durum && a.durum !== 'bekliyor');
  const devirler = Object.fromEntries(gecerli.map(([id, a]) => [id, a.durum]));
  const yerler = Object.fromEntries(gecerli.filter(([, a]) => a.dosya).map(([id, a]) => [id, a.dosya]));
  const temsiller = Object.fromEntries(gecerli.filter(([, a]) => a.temsil).map(([id, a]) => [id, a.temsil]));
  const onceki = jsonOku(ISLENEN(MAKINE), {});
  if (JSON.stringify(onceki?.devirler ?? null) !== JSON.stringify(devirler) || JSON.stringify(onceki?.dosyalar ?? null) !== JSON.stringify(yerler)
    || JSON.stringify(onceki?.temsiller ?? null) !== JSON.stringify(temsiller))
    atomikYaz(ISLENEN(MAKINE), JSON.stringify({ makine: MAKINE, guncellendi: new Date().toISOString(), devirler, dosyalar: yerler, temsiller }, null, 2));
}

// Budama (günde bir): her bilgisayar yalnız kendi yazdığını siler. Mac: Windows'un sonuçlandırdığı (işlendi/iptal) ve
// SAKLA'dan eski notları ve iptal isteklerini. Windows: kaynağı artık olmayan ve SAKLA'dan eski aktarım kayıtlarını.
// Tek kipte ikisi birden: kendi notlarının durumu iki "islenen" dosyasından alınır (iki bilgisayar da aktarmış olabilir);
// aktarım kaydında kendi panosundan düşülmüş notlar da vardır (kaynağı kendi devir klasörü).
let sonBudama = 0;
function buda(simdi) {
  if (simdi - sonBudama < GUN) return;
  sonBudama = simdi;
  if (MAC || TEK_BILGISAYAR) {
    const karsi = devirOnaylari(KARSI), kendi = TEK_BILGISAYAR ? devirOnaylari(MAKINE) : {};
    for (const f of dosyalar(DEVIR_KLASOR(MAKINE))) {
      const j = jsonOku(f);
      // "silindi" budanmaz: yönetici görmemiş olabilir, kaynak kalsın
      if (!j || simdi - (Date.parse(j.yazildi) || simdi) < SAKLA || !['islendi', 'iptal'].includes(gidenNotDurumu(j.id, karsi, kendi))) continue;
      try { fs.unlinkSync(f); fs.rmSync(path.join(IPTAL_KLASOR(MAKINE), `${ozetle(j.id)}.json`), { force: true }); } catch {}
    }
  }
  if (!MAC || TEK_BILGISAYAR) {
    const alinan = alinanOku(); if (!alinan || !fs.existsSync(ALINAN)) return;
    // Kaynak dosya adlarıyla bakılır (okunamayan not "yok" sayılmaz); klasör okunamazsa o kaynağın budaması yapılmaz.
    const kaynaklar = new Map();
    for (const m of TEK_BILGISAYAR ? [KARSI, MAKINE] : [KARSI]) {
      if (!fs.existsSync(DEVIR_KLASOR(m))) continue; // klasör o an görünmüyor (eşitleme): budama ertelenir
      const liste = dosyalar(DEVIR_KLASOR(m), undefined, null); if (!liste) continue;
      kaynaklar.set(m, new Set(liste.map(f => path.basename(f))));
    }
    let degisti = false;
    // Kaynak iki ayrı budama gününde (en az 1 gün arayla) yoksa silinir; bir kez eksik görünen liste kaydı sildirmez.
    for (const [id, a] of Object.entries(alinan)) {
      const kaynak = kaynaklar.get(id.split(':')[0]);
      if (!kaynak || !a?.kaynak || simdi - (a.t || 0) <= SAKLA || !['islendi', 'iptal'].includes(a.durum)) continue;
      if (kaynak.has(a.kaynak)) { if (a.kaynakYok) { delete a.kaynakYok; degisti = true; } continue; }
      if (!a.kaynakYok) { a.kaynakYok = simdi; degisti = true; }
      else if (simdi - a.kaynakYok >= GUN - DK) { delete alinan[id]; degisti = true; }
    }
    if (degisti) atomikYaz(ALINAN, JSON.stringify(alinan, null, 2));
  }
}

// Ortak dosyaları yazan bilgisayarın turu: teslim ve yönetici özeti birbirinden bağımsız. Teslim hata verse de (ör. teslim
// kaydı yazılamadı) yönetici özetinin gizlilik süpürmesi çalışır: eski kipteki metin paylaşımda kalmasın.
function yazicininTuru(v, simdi) {
  try { devirAl(); } catch (h) { console.error('devir notları aktarılamadı:', h.message); }
  try { yoneticiOzetleri(v, simdi); } catch (h) { console.error('yönetici özeti yazılamadı:', h.message); }
}
export function devirTuru(v) {
  const simdi = Date.now();
  try { ozetYaz(v, simdi); } catch (h) { console.error('özet yazılamadı:', h.message); }
  // Tek kip: yazıcı (kisi.json → tekYazici) devir notlarını alır. Askıdaki bilgisayar iki kipteki Mac gibi kendi
  // oturumlarının devir notlarını çıkarır (yazıcı seçilmemişse ikisi de: notlar seçim yapılınca aktarılır).
  // Tek kipte de ortak dosyaları yazan bilgisayar yönetici özetini yazar: askıdaki bilgisayarın 🛟 vekili
  // paylasim/yonetici/ özetini okur (vekil talimatı, madde 1b).
  if (TEK_BILGISAYAR) {
    if (ortakYazabilir()) yazicininTuru(v, simdi);
    else macDevirUret(v, simdi);
  }
  else {
    // Windows da yalnız yazabildiğinde (iki kipe dönüşte Mac durana dek beklenir: makine.mjs → ikiKipBekliyor)
    if (MAC) macDevirUret(v, simdi);
    else if (ortakYazabilir()) yazicininTuru(v, simdi);
  }
  try { buda(simdi); } catch (h) { console.error('budama hatası:', h.message); }
}

// Panoya: öbür bilgisayarın son çalışmaları ve son devir notları. Paylaşımdaki dosyalar güvenilmez: biçim denetlenir.
export function devirDurumu() {
  const k = karsiOzeti();
  // askida: bu bilgisayar yazmıyor; acik: öbür bilgisayar tek kipte açık (Windows ana kalsa da şerit ve uyarı gösterilir)
  const askida = tekKipAskida(k), acik = karsiAcik(k);
  const karsiOdalar = Array.isArray(k?.odalar) ? k.odalar.filter(o => o && typeof o.id === 'string' && Number.isFinite(o.son)).slice(0, 12)
    .map(o => ({ id: o.id, ad: metin(o.ad, 80) ?? o.id, son: o.son, calisan: Number(o.calisan) || 0, vekil: o.vekil === true, sonBaslik: metin(o.sonBaslik, 80) })) : [];
  const guncellendi = typeof k?.guncellendi === 'string' && !Number.isNaN(Date.parse(k.guncellendi)) ? k.guncellendi : null;
  let notlar;
  if (MAC || TEK_BILGISAYAR) {
    const karsi = devirOnaylari(KARSI), kendi = TEK_BILGISAYAR ? devirOnaylari(MAKINE) : {};
    const kz = onayZamani(KARSI), bz = TEK_BILGISAYAR ? onayZamani(MAKINE) : 0;
    const durum = id => gidenNotDurumu(id, karsi, kendi, kz, bz);
    const iptal = iptaller(MAKINE);
    // Son 10 not; "silindi" görünenler daha eski olsa da listede kalır (yeniden gönderilebilsinler)
    const tum = dosyalar(DEVIR_KLASOR(MAKINE)).reverse().map(f => jsonOku(f))
      .filter(j => devirNotuKimligi(j?.id)); // önceki kipten kalan (işaretsiz) kendi notlarımız da görünür
    notlar = tum.filter((j, i) => i < 10 || durum(j.id) === 'silindi').map(j => {
      const onay = durum(j.id);
      return { id: j.id, oda: String(j.oda), odaAd: metin(j.odaAd, 80), tur: j.tur, zaman: j.zaman, ozet: notOnizleme(j),
        durum: DURUMLAR.has(onay) ? onay : iptal.has(j.id) ? 'iptal-istendi' : 'bekliyor' };
    });
  } else {
    const a = jsonOku(ALINAN, {});
    notlar = Object.entries(a && typeof a === 'object' ? a : {}).filter(([, x]) => x?.oda).sort((x, y) => y[1].t - x[1].t).slice(0, 10)
      .map(([id, x]) => ({ id, oda: x.oda, odaAd: x.odaAd, zaman: x.zaman, ozet: notOnizleme(x), durum: DURUMLAR.has(x.durum) ? x.durum : 'bekliyor' }));
  }
  // Askıdaki bilgisayar öbürü kapalıyken de askıdadır (makine.mjs → tekKipAskida): uyarı yine görünür.
  if (TEK_BILGISAYAR && !acik && !askida && !notlar.length) return null;
  return { makine: MAKINE, makineAdi: MAKINE_ADI[MAKINE], karsiAdi: MAKINE_ADI[KARSI],
    karsi: guncellendi && (!TEK_BILGISAYAR || acik) ? { guncellendi, odalar: karsiOdalar } : null, notlar,
    ...(TEK_BILGISAYAR ? { tekKip: true, askida, uyari: acik || askida ? tekKipUyarisi(k) : null } : {}) };
}

// Testler için (araclar/devir-testi.mjs)
export const _test = { turBitti, taslakCikar, notuDenetle, satirMetni, etiket, yoneticiOzetleri, devirOnizleme };
