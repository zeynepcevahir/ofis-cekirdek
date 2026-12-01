// Ofis'i yerelde sunar: http://localhost:3737
// Yalnız bu bilgisayardan erişilir (127.0.0.1). Veriyi her istekte en fazla dakikada bir yeniden toplar.
// Yazma uçları yalnız panonun kendi sayfasından (POST + JSON + aynı köken):
//   POST /ac       {klasor}           → odalar.json'da kayıtlı bir klasörü Dosya Gezgini'nde açar (başka yol açılmaz)
//   POST /oturum   {id}               → oturumu Claude uygulamasında açar (claude:// işleyicisi)
//   POST /not      {oda, metin}       → gelen/<oda>.md dosyasına "- [ ] tarih · not" satırı ekler (oturum başlatmaz)
//   POST /not-geri {oda, satir}       → az önce düşülen notu geri alır
//   POST /soru     {...}              → "gördüm" / "ertele" kararı (ayarlar.json → gorulen, ertelenen)
//   POST /odak     {odalar}           → Bugünün odağı (ayarlar.json → odak, en çok 3)
//   POST /evre     {oda, evre}        → ağaçtaki evre (veri/agac.json; yalnız 03 katı)
//   POST /ayar     {...}              → bildirim / sessiz süre
// Okuma: GET /veri.json, GET /kitaplik.json (yayınlar + raflar), GET /kapak/<anahtar>.jpg (yalnız kitaplıktaki kapaklar)
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { topla, ornekYaz, gelenYolu, gelenYazimDenetle, bellekAyarla, EVRELER, AGAC, durumEvresi } from './topla.mjs';
import { bellekOlc } from './bellek.mjs';
import { MAC, ANA_BILGISAYAR, TEK_BILGISAYAR, YEREL, atomikYaz, kosulluYaz, jsonOku, yerelYol, ortakYazabilir, yazmaEngeli, tekKipUyarisi } from './makine.mjs';
import { vekilOnerisi } from './vekil.mjs';
import { KISI } from './kisi.mjs';
import { kitaplikVerisi, kapakYolu } from './kitaplik.mjs';
import { docentlikOzeti } from './yolda.mjs';
import { bugunAdaylari } from './gunluk.mjs';
import { devirTuru, devirDurumu, devirNotuKimligi, macNotuDus, macNotuGeriAl, macNotuYenidenGonder, gelenSatiriEkle, devirIstegi, istekKimligi, istekSonucu, istekSonucuYaz } from './devir.mjs';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.OFIS_PORT ?? 3737);
// Port doluysa orada gerçekten Ofis mi çalışıyor? /veri.json Ofis'in yanıtına benziyorsa "zaten açık" (çıkış 0: başlatıcı
// yeniden denemesin); değilse başka bir program portu tutuyor (çıkış 1, OFIS_PORT ile başka port seçilebilir).
function portDolu() {
  const bitir = (ofis, neden = '') => {
    if (ofis) { console.log(`Ofis zaten açık: http://localhost:${PORT}`); process.exit(0); }
    console.error(`Port ${PORT} dolu ve orada Ofis çalışmıyor${neden}. Portu tutan programı kapatın ya da başka bir port seçin (ör. OFIS_PORT=3738).`);
    process.exit(1);
  };
  const istek = http.get({ host: '127.0.0.1', port: PORT, path: '/veri.json', headers: { host: `localhost:${PORT}` }, timeout: 15_000 }, y => {
    let ham = ''; y.setEncoding('utf8');
    y.on('data', p => { if (ham.length < 4e6) ham += p; });
    y.on('end', () => { let j = null; try { j = JSON.parse(ham); } catch {}
      // Veri toplanamıyorsa Ofis 500 ve kendi iletisini döner: yine Ofis'tir.
      bitir((y.statusCode === 200 && !!j && Array.isArray(j.odalar) && typeof j.olusturuldu === 'string') || (y.statusCode === 500 && ham === 'veri toplanamadı')); });
  });
  istek.on('timeout', () => istek.destroy(new Error('yanıt yok')));
  istek.on('error', h => bitir(false, ` (${h.message})`));
}
let onbellek = null, zaman = 0;
const OTURUM_KIMLIGI = /^local_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// atomikYaz: makine.mjs (önce geçici dosya, sonra ad değiştirme).
// Geçmiş kaydı (veri/gecmis.jsonl) yalnız son 30 günü tutar; açılışta ve günde bir kırpılır.
function gecmisiKirp() {
  const dosya = path.join(YEREL, 'veri', 'gecmis.jsonl');
  try {
    const sinir = Date.now() - 30 * 24 * 3600 * 1000;
    const satirlar = fs.readFileSync(dosya, 'utf8').split('\n').filter(Boolean);
    const kalan = satirlar.filter(l => { try { return JSON.parse(l).t >= sinir; } catch { return false; } });
    if (kalan.length < satirlar.length) atomikYaz(dosya, kalan.join('\n') + '\n');
  } catch {}
}
gecmisiKirp();
setInterval(gecmisiKirp, 24 * 3600 * 1000);
// Genel CLAUDE.md, OneDrive'daki ortak kural dosyalarından üretilir (claude-md.mjs): açılışta ve 10 dakikada bir.
// Yalnız kişisel Ofis'te (KURALLAR-genel.md varsa): açık sürümde (ofis-cekirdek) ve testlerin geçici kopyalarında çalışmaz.
let claudeMdUret = null;
if (fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'KURALLAR-genel.md'))) { try { ({ claudeMdUret } = await import('./claude-md.mjs')); } catch {} }
const claudeMdTazele = () => { if (!claudeMdUret) return; try { const r = claudeMdUret(); if (r.durum !== 'güncel') console.log(`CLAUDE.md: ${r.durum}${r.neden ? ` (${r.neden})` : ''}`); } catch (h) { console.log(`CLAUDE.md üretilemedi: ${h.message}`); } };
claudeMdTazele(); setInterval(claudeMdTazele, 10 * 60 * 1000);
// Haftalık özet (haftalik.mjs): her gün işlerin anlık görüntüsü, Cuma 16:00 sonrası kapanış özeti. Yalnız ortak dosyaları
// yazabilen bilgisayarda (Windows); modül yoksa (açık sürüm, test kopyası) atlanır.
let haftalikTur = null;
try { ({ haftalikTur } = await import('./haftalik.mjs')); } catch {}

// --- Windows bildirimi: bir oturum cevabını beklemeye başlayınca (sayfa kapalı olsa da) ---
// Tarayıcı bildirimleri Claude uygulamasının içindeki tarayıcıda çalışmadığı için bildirimi sunucu gösterir
// (araclar/bildirim.ps1). Bir soru bir kez bildirilir; bildirilenler veri/bildirilen.json'da tutulur.
// Açıp kapamak: panodaki 🔔 düğmesi ya da ayarlar.json → { "bildirim": false }.
// ayarlar.json ve bildirilen.json makineye özgüdür (YEREL; Windows'ta eskisi gibi Ofis klasörü). Mac'te ilk açılışta
// Bugünün odağı Windows'un ayarlarından bir kez kopyalanır.
const AYAR = path.join(YEREL, 'ayarlar.json');
const BILDIRILEN = path.join(YEREL, 'veri', 'bildirilen.json');
if (MAC && !fs.existsSync(AYAR)) {
  const win = jsonOku(path.join(KOK, 'ayarlar.json'), {});
  atomikYaz(AYAR, JSON.stringify({ bildirim: true, odak: Array.isArray(win.odak) ? win.odak : [] }, null, 2));
}
const SORU_OMRU = 3 * 24 * 3600 * 1000;
function ayarOku() { try { return { bildirim: true, ...JSON.parse(fs.readFileSync(AYAR, 'utf8')) }; } catch { return { bildirim: true }; } }
function ayarYaz(a) { atomikYaz(AYAR, JSON.stringify(a, null, 2)); }
// Panoda "Gördüm" (×) ya da "Ertele" denen sorular sunucuda da tutulur: hatırlatma gelmesin, başka tarayıcıda da gizli olsun.
// ayarlar.json → gorulen: [anahtar…] (son 300), ertelenen: { anahtar: bitişZamanı }
// Bugünün odağı (en çok 3 oda) sunucuda: bütün tarayıcılarda ve telefon sayfasında aynı. ayarlar.json → odak: [odaId…]
function odakYaz(odalar) {
  if (!Array.isArray(odalar)) return [400, { hata: 'Geçersiz liste.' }];
  const gecerli = new Set(eslemeOku().odalar.filter(o => !o.gizli).map(o => o.id));
  const temiz = [...new Set(odalar.map(String))].filter(id => gecerli.has(id)).slice(0, 3);
  const a = ayarOku(); a.odak = temiz; ayarYaz(a);
  onbellek = null; // "Bugün 3 iş" odağa bakar: bir sonraki istekte yeniden hesaplansın
  return [200, { odak: temiz }];
}
// Akademik ağaç: bir çalışmanın evresini elle değiştir (yalnız 03 katındaki odalar). veri/agac.json
function evreYaz(odaId, evre) {
  if (!ortakYazabilir()) return [409, { hata: yazmaEngeli() ?? (TEK_BILGISAYAR ? tekKipUyarisi() : "Evre yalnız Windows'taki Ofis'ten değiştirilir (veri/agac.json'u tek bilgisayar yazar).") }];
  const oda = eslemeOku().odalar.find(o => o.id === odaId && !o.gizli && o.kat === '03');
  if (!oda) return [404, { hata: 'Akademik katta böyle bir oda yok.' }];
  if (!EVRELER.includes(evre)) return [400, { hata: 'Geçersiz evre.' }];
  let agac = {}; try { agac = JSON.parse(fs.readFileSync(AGAC, 'utf8')); } catch {}
  // durumEvre: şu an durum dosyasında yazan evre (yoksa null). Yönetici o satırı değiştirene dek bu seçim geçerli kalır.
  agac[odaId] = { ...(agac[odaId] ?? {}), evre, kim: 'kullanici', not: null, durumEvre: durumEvresi(oda.durumDosyasi), asildi: false, guncellendi: new Date().toISOString() };
  atomikYaz(AGAC, JSON.stringify(agac, null, 2));
  onbellek = null;
  return [200, { evre }];
}
function soruDurumu(g) {
  const a = ayarOku();
  const anahtar = String(g.anahtar ?? '').slice(0, 200);
  if (!/^local_[0-9a-f-]{36}\|\d+$/.test(anahtar)) return [400, { hata: 'Geçersiz soru anahtarı.' }];
  const gorulen = new Set(a.gorulen ?? []);
  const ertelenen = Object.fromEntries(Object.entries(a.ertelenen ?? {}).filter(([, t]) => t > Date.now()));
  if (g.islem === 'gordum') gorulen.add(anahtar);
  else if (g.islem === 'ertele') ertelenen[anahtar] = Math.min(Number(g.bitis) || 0, Date.now() + 7 * 24 * 3600e3);
  else if (g.islem === 'geri') { gorulen.delete(anahtar); delete ertelenen[anahtar]; }
  else return [400, { hata: 'Geçersiz işlem.' }];
  a.gorulen = [...gorulen].slice(-300); a.ertelenen = ertelenen;
  ayarYaz(a);
  // Ertelenen ya da geri alınan soru "bildirildi" listesinden çıkar: süre bitince (hâlâ cevapsızsa) yine hatırlatılabilsin.
  if (g.islem === 'ertele') try { // "geri" çıkarmaz: gördüm→geri al ikinci hatırlatma doğurmasın
    const bilinen = JSON.parse(fs.readFileSync(BILDIRILEN, 'utf8'));
    if (bilinen.includes(anahtar)) atomikYaz(BILDIRILEN, JSON.stringify(bilinen.filter(k => k !== anahtar)));
  } catch {}
  return [200, { gorulen: a.gorulen, ertelenen: a.ertelenen }];
}
// Metinler komut satırı yerine ortam değişkeniyle gider (başlıktaki tırnak vb. argüman çözümlemeyi bozmasın);
// XML'de yasak denetim karakterleri silinir.
const temizMetin = t => String(t ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').slice(0, 500).toWellFormed(); // kesimde yarım kalan emoji XML'i bozmasın
function windowsBildirimi(baslik, metin, bag) {
  if (MAC) { // Mac: Bildirim Merkezi (tıklayınca oturum açılmaz; metinler argüman olarak gider, betiğe karışmaz)
    spawn('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run',
      temizMetin(baslik), temizMetin(metin)], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', path.join(KOK, 'araclar', 'bildirim.ps1')],
    { detached: true, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, OFIS_BASLIK: temizMetin(baslik), OFIS_METIN: temizMetin(metin), OFIS_BAG: temizMetin(bag) } }).unref();
}
// HATIRLATMA, anlık uyarı değil: Claude uygulaması soru gelince zaten kendi bildirimini gösterir. Ofis yalnız
// HATIRLAT_MS'dir cevapsız kalan soruyu bir kez hatırlatır (çift bölünme olmasın).
// Odak modu (ayarlar.json → sessizBitis): o ana kadar hiç bildirim gösterilmez; bitince hâlâ bekleyenler tek bir
// toplu hatırlatmayla gelir (bildirilmemiş sayıldıkları için).
const HATIRLAT_MS = 30 * 60 * 1000;
function bildirimKontrol(v) {
  const simdi = Date.now();
  const bekleyen = v.odalar.flatMap(o => o.oturumlar
    // Yalnız kesin sorular (soru kutusu, sonraki adım sorusu, araç onayı) hatırlatılır; "?" ile biten sohbet cümlesi değil.
    .filter(s => s.bekliyor?.kesin && simdi - s.bekliyor.zaman < SORU_OMRU)
    .map(s => ({ o, s, anahtar: `${s.id}|${s.bekliyor.zaman}` })));
  let bilinen = null;
  try { bilinen = new Set(JSON.parse(fs.readFileSync(BILDIRILEN, 'utf8'))); } catch {}
  const ilkKez = bilinen === null;
  bilinen ??= new Set();
  if (ilkKez) { // ilk çalıştırmada var olan sorular için bildirim yağdırılmaz
    for (const b of bekleyen) bilinen.add(b.anahtar);
    atomikYaz(BILDIRILEN, JSON.stringify([...bilinen].slice(-500)));
    return;
  }
  const ayar = ayarOku();
  if (!ayar.bildirim || simdi < (ayar.sessizBitis ?? 0)) return; // kapalı ya da odak modunda: bildirilmiş sayılmaz
  // Panoda "Gördüm" ya da ertelenmiş sorular hatırlatılmaz.
  const gorulen = new Set(ayar.gorulen ?? []), ertelenen = ayar.ertelenen ?? {};
  const hatirlat = bekleyen.filter(b => !bilinen.has(b.anahtar) && simdi - b.s.bekliyor.zaman >= HATIRLAT_MS
    && !gorulen.has(b.anahtar) && !((ertelenen[b.anahtar] ?? 0) > simdi));
  if (!hatirlat.length) return;
  for (const b of hatirlat) bilinen.add(b.anahtar);
  atomikYaz(BILDIRILEN, JSON.stringify([...bilinen].slice(-500)));
  if (hatirlat.length > 2) {
    windowsBildirimi(`Hatırlatma · ${hatirlat.length} soru cevabını bekliyor`, hatirlat.map(b => b.o.ad).join(', '), `http://localhost:${PORT}/`);
    return;
  }
  for (const { o, s } of hatirlat) {
    const ne = Math.round((simdi - s.bekliyor.zaman) / 60000);
    const bag = OTURUM_KIMLIGI.test(s.id) ? `claude://claude.ai/epitaxy/${s.id}` : `http://localhost:${PORT}/`;
    windowsBildirimi(`Hatırlatma · ${o.ad} · ${ne} dk'dır bekliyor`, `${s.baslik.replace(/^[👑🏢]\s*/u, '')} — ${s.bekliyor.metin}`, bag);
  }
}
// Devir şeridi verisi okunamazsa pano ve bildirimler yine çalışır (şerit gizlenir).
function devirGuvenli() { try { return devirDurumu(); } catch (h) { console.error('devir durumu okunamadı:', h.message); return null; } }
// Dakikada bir: belleği ölç, veriyi topla, hatırlatmaları denetle; her 5. turda hangi odalarda iş döndüğünü geçmişe yaz.
// Toplanan veriye eklenenler (iki yolda da: dakikalık tur ve /veri.json): doçentlik satırı (yolda.mjs; Kitaplık
// okunamazsa satır çıkmaz), Bugün 3 iş (gunluk.mjs), Mac'te vekil önerisi. Biri düşerse veri toplama düşmez.
function docentlikEkle(v) { try { v.docentlik = docentlikOzeti(kitaplikVerisi()); } catch (h) { v.docentlik = null; console.error('doçentlik özeti:', h.message); }
  // Bugün 3 iş (gunluk.mjs): odak listesi sunucuda (ayarlar.json); hata panoyu düşürmez
  try { v.bugun3 = bugunAdaylari(v, { odak: ayarOku().odak ?? [] }); } catch (h) { v.bugun3 = []; console.error('bugün 3 iş:', h.message); }
  // Vekil önerisi (Mac): dakikalık turda ve /veri.json yeniden toplamasında aynı
  if (!ANA_BILGISAYAR) try { const o = vekilOnerisi(v); v.vekilOnerisi = { ac: o.ac.map(x => ({ odaId: x.odaId, baslik: x.baslik, dk: x.dk })), cikar: o.cikar }; } catch (h) { console.error('vekil önerisi:', h.message); }
}
let tur = 0, turSuruyor = false;
async function dakikalik() {
  if (turSuruyor) return; // yavaş ölçümde iki tur üst üste binmesin
  turSuruyor = true;
  try {
    bellekAyarla(await bellekOlc()); // ~1 sn, arka planda (PowerShell / ps); ölçülemezse eski ölçüm kalır
    const v = topla();
    // Her kipte özet yaz; devir notlarını kip ve nabza göre işle (devir.mjs).
    try { devirTuru(v); } catch (h) { console.error('devir hatası:', h.message); }
    v.devir = devirGuvenli(); v.kisi = { ad: String(KISI.ad ?? '') }; docentlikEkle(v);
    onbellek = JSON.stringify(v); zaman = Date.now();
    if (tur++ % 5 === 0) ornekYaz(v);
    bildirimKontrol(v);
    if (haftalikTur && ortakYazabilir()) try { haftalikTur(v, { yerel: YEREL, bildir: (b, m) => windowsBildirimi(b, m, `http://localhost:${PORT}/`) }); } catch (h) { console.error('haftalık özet:', h.message); }
  } catch (h) { console.error('dakikalık iş hatası:', h.message); }
  finally { turSuruyor = false; }
}
dakikalik();
setInterval(dakikalik, 60 * 1000);

// --- Yazma uçları için güvenlik: başka bir siteden ya da DNS yeniden bağlama ile gelen istekleri reddet ---
const KOKENLER = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
// Okuma uçları da (veri.json, ayar, sayfa) yalnız localhost adıyla gelen istekleri yanıtlar: DNS yeniden bağlama
// (başka bir sitenin adını 127.0.0.1'e çevirip veriyi okuması) Host başlığı yabancı olduğu için reddedilir.
const hostUygun = istek => KOKENLER.has(`http://${istek.headers.host}`);
// Yazma istekleri: tarayıcı POST'ta her zaman Origin gönderir; Origin'i olmayan (ör. başka bir programdan) istek reddedilir.
function guvenliIstek(istek) {
  if (istek.method !== 'POST') return false;
  if (!hostUygun(istek)) return false;
  if (!KOKENLER.has(istek.headers.origin)) return false;
  const site = istek.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return false;
  return (istek.headers['content-type'] ?? '').startsWith('application/json');
}
// Bütün yanıtlarda: başka bir site Ofis'i görünmez çerçeveye alıp tıklatamaz (clickjacking); tür tahmini yok.
const GUVENLIK_BASLIKLARI = {
  'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'content-security-policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
};
function govdeOku(istek) {
  return new Promise((coz, reddet) => {
    let ham = '';
    istek.setEncoding('utf8');
    istek.on('data', p => { ham += p; if (ham.length > 8192) { reddet(new Error('çok uzun')); istek.destroy(); } });
    istek.on('end', () => { try { coz(JSON.parse(ham)); } catch { reddet(new Error('bozuk JSON')); } });
    istek.on('error', reddet);
  });
}
function eslemeOku() {
  return JSON.parse(fs.readFileSync(path.join(KOK, 'odalar.json'), 'utf8'));
}
function cevap(yanit, kod, nesne) {
  yanit.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  yanit.end(JSON.stringify(nesne));
}

// Yalnız odalar.json'da birebir yazılı klasörler açılır.
function klasorAc(klasor) {
  const izinli = eslemeOku().odalar.some(o => (o.klasorler ?? []).includes(klasor));
  if (!izinli) return [403, { hata: "Bu klasör odalar.json'da yok." }];
  const yerel = yerelYol(klasor); // Mac'te D:\OneDrive - … → ~/Library/CloudStorage/OneDrive-…
  if (!fs.existsSync(yerel) || !fs.statSync(yerel).isDirectory()) return [404, { hata: 'Klasör bulunamadı.' }];
  spawn(MAC ? 'open' : 'explorer.exe', [yerel], { detached: true, stdio: 'ignore' }).unref();
  return [200, { tamam: true }];
}

// Oturumu Claude uygulamasında açar. Tarayıcılar claude:// bağlantısını çoğu zaman sessizce engeller ya da soru sorar;
// bu yüzden bağlantıyı Windows'a sunucu verir (kayıtlı claude: işleyicisi → Claude.exe). Yalnız oturum kimliği biçimi kabul edilir.
function oturumAc(id) {
  if (!OTURUM_KIMLIGI.test(String(id ?? ''))) return [400, { hata: 'Geçersiz oturum kimliği.' }];
  spawn(MAC ? 'open' : 'explorer.exe', [`claude://claude.ai/epitaxy/${id}`], { detached: true, stdio: 'ignore' }).unref();
  // Yedek uç: pano 28.11'den beri bağlantıyı Chrome'a açtırıyor (arka plan sürecinin açtığı Claude öne gelmiyordu;
  // araclar/claude-one-getir.ps1 ile öne getirme denemesi güvenilmez çıktı, bırakıldı).
  return [200, { tamam: true }];
}

function notDus(odaId, metin, kimlik) {
  const oda = eslemeOku().odalar.find(o => o.id === odaId && !o.gizli);
  if (!oda?.durumDosyasi) return [404, { hata: 'Oda bulunamadı.' }];
  if (typeof metin !== 'string') return [400, { hata: 'Not metin olmalı.' }];
  const ham = metin;
  const temiz = ham.replace(/\s+/g, ' ').trim().slice(0, 1000);
  if (!temiz) return [400, { hata: 'Not boş.' }];
  // Yanıtı tarayıcıya ulaşmamış istek yeniden gönderilirse (aynı istek kimliği) ikinci kez yazılmaz: ilk sonuç döner.
  // İlk istek devir kuyruğuna (askıdayken) ya da doğrudan gelen/'e (yazıcıyken) gitmiş olabilir; arada rol değişmiş olabilir.
  const ik = istekKimligi(kimlik);
  if (ik) {
    const once = istekSonucu(ik, oda.id, temiz); if (once) return once;
    const kuyrukta = devirIstegi(oda, temiz, ik); if (kuyrukta) return kuyrukta;
  }
  // Ortak dosyaya yazma izni yoksa not paylaşıma bırakılır.
  const sonuc = gelenSatiriEkle(oda, temiz);
  onbellek = null; // bir sonraki istekte yeni not görünsün
  const cevap = sonuc ? [200, { tamam: true, ...sonuc }] : macNotuDus(oda, temiz, kimlik, ham);
  if (ik && cevap[0] === 200 && sonuc) istekSonucuYaz(ik, oda.id, temiz, cevap); // devir kuyruğundaki not kendi kimliğiyle bulunur
  return cevap;
}
// Yanlış düşülen notu geri al: yalnız o odanın dosyasındaki, henüz okunmamış ([ ]) birebir aynı son satır silinir.
// Okuma ile yazma arasında dosya değiştiyse (yönetici o an düzenliyor, OneDrive eşitledi) yazılmaz: 409 döner.
function notGeriAl(odaId, satir) {
  // Devir kuyruğundaki not (askıdayken bırakılan; kipten bağımsız) kimliğiyle geri alınır
  if (!ANA_BILGISAYAR || devirNotuKimligi(satir)) { onbellek = null; return macNotuGeriAl(odaId, satir); }
  if (!ortakYazabilir()) return [409, { hata: yazmaEngeli() ?? tekKipUyarisi() }];
  const oda = eslemeOku().odalar.find(o => o.id === odaId && !o.gizli);
  if (!oda?.durumDosyasi || !/^- \[ \] \d{4}-\d\d-\d\d \d\d:\d\d · /.test(String(satir ?? ''))) return [400, { hata: 'Geri alınamadı.' }];
  const dosya = path.join(KOK, gelenYolu(oda.durumDosyasi));
  let metin, once;
  try { gelenYazimDenetle(dosya); } catch (h) { return h.code === 'ENOENT' ? [404, { hata: 'Not dosyası yok.' }] : [400, { hata: h.message }]; }
  try { once = fs.statSync(dosya); metin = fs.readFileSync(dosya, 'utf8'); } catch { return [404, { hata: 'Not dosyası yok.' }]; }
  const ayrac = metin.includes('\r\n') ? '\r\n' : '\n'; // elle Windows biçiminde kaydedilmiş dosya da olur
  const satirlar = metin.split(/\r?\n/);
  const i = satirlar.lastIndexOf(satir);
  if (i < 0) return [409, { hata: 'Not bulunamadı (okunmuş ya da değişmiş olabilir).' }];
  satirlar.splice(i, 1);
  // Değiştirmeden hemen önce içerik okunduğu andaki gibi mi? (makine.mjs → kosulluYaz: geçici dosya önce yazılır, içerik
  // son anda yeniden karşılaştırılır). Okunan metnin boyutu da tutmalı (yarım okunmuş dosya).
  const degisti = [409, { hata: 'Not dosyası bu arada değişti; geri alınmadı. Yeniden deneyin.' }];
  if (Buffer.byteLength(metin, 'utf8') !== once.size) return degisti;
  try { gelenYazimDenetle(dosya); } catch (h) { return [400, { hata: h.message }]; }
  if (!kosulluYaz(dosya, satirlar.join(ayrac), metin)) return degisti;
  onbellek = null;
  return [200, { tamam: true }];
}

const TURLER = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

async function isle(istek, yanit) {
  if (!hostUygun(istek)) { yanit.writeHead(403); return yanit.end('yalnız localhost'); }
  const url = new URL(istek.url, 'http://localhost');
  if (url.pathname === '/ayar' && istek.method === 'GET') return cevap(yanit, 200, ayarOku());
  if (url.pathname === '/ayar') {
    if (!guvenliIstek(istek)) return cevap(yanit, 403, { hata: 'Yalnız panonun kendi sayfasından.' });
    try {
      const g = await govdeOku(istek);
      // Türler zorlanmaz, denetlenir: "false" yazısı bildirimleri açmasın. Hatalı alan varsa hiçbir ayar yazılmaz.
      if (!g || typeof g !== 'object' || Array.isArray(g)) return cevap(yanit, 400, { hata: 'Ayar bir JSON nesnesi olmalı.' });
      for (const alan of ['bildirim', 'dene'])
        if (alan in g && typeof g[alan] !== 'boolean') return cevap(yanit, 400, { hata: `${alan} true ya da false olmalı.` });
      if ('sessizDk' in g && !(typeof g.sessizDk === 'number' && Number.isFinite(g.sessizDk) && g.sessizDk >= 0))
        return cevap(yanit, 400, { hata: 'sessizDk 0 ya da artı bir sayı olmalı.' });
      const a = ayarOku();
      if ('bildirim' in g) a.bildirim = g.bildirim;
      // Odak modu: g.sessizDk dakika boyunca bildirim yok (0 → kapat)
      if ('sessizDk' in g) a.sessizBitis = g.sessizDk > 0 ? Date.now() + Math.min(g.sessizDk, 24 * 60) * 60000 : 0;
      ayarYaz(a);
      if (g.dene) windowsBildirimi('Ofis · bildirimler açık', "Bir soru 30 dk'dır cevapsız kalınca böyle bir hatırlatma gelecek.", `http://localhost:${PORT}/`);
      return cevap(yanit, 200, a);
    } catch (h) { return cevap(yanit, 400, { hata: h.message }); }
  }
  const UCLAR = { '/ac': g => klasorAc(g.klasor), '/oturum': g => oturumAc(g.id), '/not': g => notDus(g.oda, g.metin, g.kimlik),
    '/not-geri': g => notGeriAl(g.oda, g.satir), '/soru': g => soruDurumu(g), '/odak': g => odakYaz(g.odalar), '/evre': g => evreYaz(g.oda, g.evre),
    '/devir-yeniden': g => (!ANA_BILGISAYAR || TEK_BILGISAYAR) ? (onbellek = null, macNotuYenidenGonder(g.id)) : [404, { hata: "Devir notları yalnız acil durum bilgisayarından yeniden gönderilir." }] };
  if (Object.hasOwn(UCLAR, url.pathname)) {
    if (!guvenliIstek(istek)) return cevap(yanit, 403, { hata: 'Yalnız panonun kendi sayfasından.' });
    try {
      const g = await govdeOku(istek);
      const [kod, nesne] = UCLAR[url.pathname](g);
      return cevap(yanit, kod, nesne);
    } catch (h) { return cevap(yanit, 400, { hata: h.message }); }
  }
  if (url.pathname === '/veri.json') {
    // "tazele" yalnız panonun kendi sayfasından ve en çok 5 sn'de bir (başka bir site diski yoramasın).
    const tazele = url.searchParams.has('tazele') && (istek.headers['sec-fetch-site'] ?? 'same-origin') === 'same-origin' && Date.now() - zaman > 5000;
    if (!onbellek || Date.now() - zaman > 60_000 || tazele) {
      try { const v = topla(); v.devir = devirGuvenli(); v.kisi = { ad: String(KISI.ad ?? '') }; docentlikEkle(v); onbellek = JSON.stringify(v); zaman = Date.now(); }
      catch (h) { console.error('toplama hatası:', h.stack ?? h); yanit.writeHead(500); return yanit.end('veri toplanamadı'); }
    }
    yanit.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    return yanit.end(onbellek);
  }
  if (url.pathname === '/kitaplik.json' && istek.method === 'GET') {
    try { return cevap(yanit, 200, kitaplikVerisi()); }
    catch (h) { console.error('kitaplık:', h.message); return cevap(yanit, 500, { hata: 'Kitaplık okunamadı.' }); }
  }
  { const m = /^\/kapak\/([A-Za-z0-9_-]{1,80})\.jpg$/.exec(url.pathname);
    if (m && istek.method === 'GET') {
      const dosya = kapakYolu(m[1]);
      if (!dosya) { yanit.writeHead(404); return yanit.end('yok'); }
      // Başlık dosya açılınca yazılır: açılamazsa (silinmiş, kilitli) 200 yerine 404 döner
      const akis = fs.createReadStream(dosya);
      akis.on('open', () => { yanit.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=86400' }); akis.pipe(yanit); });
      akis.on('error', () => { if (!yanit.headersSent) { yanit.writeHead(404); yanit.end('yok'); } else yanit.destroy(); });
      return;
    } }
  // Durağan dosyalar: yalnız arayuz/ içindeki düz dosyalar; bozuk adres ya da klasör sunucuyu düşürmez.
  let ad;
  try { ad = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); }
  catch { yanit.writeHead(400); return yanit.end('bozuk adres'); }
  const kok = path.join(KOK, 'arayuz') + path.sep;
  const dosya = path.join(kok, ad);
  // Sembolik bağ izlenmez: dosyanın gerçek yolu da arayuz/ içinde olmalı (arayuz/ içine konmuş bir bağ dışarıyı sunmasın).
  let st = null, gercek = null;
  try { st = fs.statSync(dosya); gercek = fs.realpathSync(dosya); } catch {}
  let gercekKok = null; try { gercekKok = fs.realpathSync(kok) + path.sep; } catch {}
  if (!dosya.startsWith(kok) || !st?.isFile() || !gercekKok || !gercek?.startsWith(gercekKok)) { yanit.writeHead(404); return yanit.end('yok'); }
  // Sayfa için sıkı içerik politikası: yalnız kendi dosyaları ve sayfadaki satır içi betiklerin (importmap) özetleri.
  // Özet her istekte hesaplanır: index.html değişince sunucuyu yeniden başlatmak gerekmez.
  let html = null;
  if (path.extname(dosya) === '.html') {
    html = fs.readFileSync(dosya, 'utf8');
    const ozetler = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
      .map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
    yanit.setHeader('content-security-policy', `default-src 'self'; script-src 'self' ${ozetler}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; ${GUVENLIK_BASLIKLARI['content-security-policy']}`);
  }
  yanit.writeHead(200, { 'content-type': TURLER[path.extname(dosya)] ?? 'application/octet-stream' });
  if (html != null) return yanit.end(html); // sayfa zaten okundu (CSP özeti için)
  fs.createReadStream(dosya).on('error', () => yanit.destroy()).pipe(yanit);
}

http.createServer((istek, yanit) => {
  for (const [k, d] of Object.entries(GUVENLIK_BASLIKLARI)) yanit.setHeader(k, d);
  // Hiçbir istek hatası arka plandaki sunucuyu düşürmesin (bildirimler sessizce durur).
  isle(istek, yanit).catch(h => {
    console.error('istek hatası:', h?.message ?? h);
    try { if (!yanit.headersSent) yanit.writeHead(500); yanit.end(); } catch {}
  });
}).on('error', h => {
  if (h.code === 'EADDRINUSE') { portDolu(); return; }
  throw h;
}).listen(PORT, '127.0.0.1', () => console.log(`Ofis açık: http://localhost:${PORT}`));
