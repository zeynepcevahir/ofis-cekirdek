// Ofis · hangi bilgisayardayız? (iki bilgisayar kipinde Windows ana, Mac acil durum bilgisayarı)
// Ofis klasörü OneDrive'da, iki bilgisayarda aynıdır. Çakışma kopyası doğmasın diye kural: her dosyayı tek bilgisayar yazar.
//   Ortak (OneDrive):   kod, arayuz/, odalar.json, durum/, agac/, gelen/, kota.json, veri/agac.json (yazan taraf ana bilgisayar)
//   Makineye özgü:      ayarlar.json, veri/gecmis.jsonl, veri/bildirilen.json, devir kayıtları → YEREL
//                       Windows'ta YEREL = Ofis klasörünün kendisi (eskisi gibi, hiçbir şey taşınmadı);
//                       Mac'te ~/Library/Application Support/Ofis (OneDrive dışında).
//   Paylaşım (OneDrive): paylasim/<makine>.json (o bilgisayarın son çalışmaları; yalnız o yazar),
//                       paylasim/devir/<makine>/*.json (devir notları; yazan bilgisayar oluşturur, sonra değiştirmez),
//                       paylasim/islenen/<makine>.json (alan bilgisayarın "aktarıldı / yönetici işledi" kaydı).
// Denemek için: OFIS_MAKINE=windows|mac, OFIS_YEREL=<klasör>, OFIS_PAYLASIM=<klasör> ortam değişkenleri.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KISI } from './kisi.mjs';

export const KOK = path.dirname(fileURLToPath(import.meta.url));
const MAKINE_AYARI = ['windows', 'mac'].includes(process.env.OFIS_MAKINE) ? process.env.OFIS_MAKINE : null;
export const MAKINE = MAKINE_AYARI ?? (process.platform === 'darwin' ? 'mac' : 'windows');
export const MAC = MAKINE === 'mac';
// Tek bilgisayarda yollar işletim sistemine göre kalır. OFIS_MAKINE verilirse seçilen iki bilgisayar rolü kullanılır.
export const TEK_BILGISAYAR = MAKINE_AYARI === null && KISI.bilgisayarlar === 'tek';
export const ANA_BILGISAYAR = TEK_BILGISAYAR || !MAC;
export const KARSI = MAC ? 'windows' : 'mac';
export const MAKINE_ADI = { windows: 'Windows', mac: 'Mac' };
export const YEREL = process.env.OFIS_YEREL ?? (MAC ? path.join(os.homedir(), 'Library', 'Application Support', 'Ofis') : KOK);
export const PAYLASIM = process.env.OFIS_PAYLASIM ?? path.join(KOK, 'paylasim');
export const OZET_NABIZ = 30 * 60 * 1000; // özet değişmese de bu aralıkta yenilenir (devir.mjs)
// Nabız tazelik eşiği: yazma aralığının iki katı. Tek bir nabız geç eşitlense de öbür bilgisayar "kapalı" sanılmasın.
export const NABIZ_TAZE = 2 * OZET_NABIZ;
// İki bilgisayar da tek kipte açıksa "iki ana" olmasın diye askıda iki bilgisayar düzenine dönülür:
// Windows ana kalır (yazmayı sürdürür), Mac ortak dosyalara yazmaz; Mac'in notları ve oturum özetleri devir notu olarak gider.
// İki taraf birbirini nabızdan görür (devir.mjs → ozetYaz): tek kipte nabızda "ana" (bu bilgisayar ana rolünde mi) ve
// "askida" (şu an ortak dosyalara yazmıyor mu) işaretleri vardır.
//   Mac     : Windows'un nabzı tazeyse durur (Windows askıda olsa da: kural "Windows ana kalır").
//   Windows : Mac'in nabzı taze, Mac ana rolünde VE askıda değilse durur. Bu, Mac Windows'u göremediğinde (Mac'te OneDrive
//             duraklatılmış, ağ kopuk) iki bilgisayarın birlikte yazmasını önler. Mac askıya geçip nabzına askida:true
//             yazınca Windows yeniden ana olur. İşaretsiz (eski sürüm) nabız Windows'u durdurmaz.
export const nabizTaze = ozet => typeof ozet?.guncellendi === 'string' && Date.now() - Date.parse(ozet.guncellendi) <= NABIZ_TAZE;
export const karsiOzeti = () => jsonOku(path.join(PAYLASIM, `${KARSI}.json`));
// Öbür bilgisayar tek kipte açık mı (nabzı taze)? Pano uyarısı için; yazma kararını tekKipAskida verir.
export const karsiAcik = ozet => TEK_BILGISAYAR && nabizTaze(ozet === undefined ? karsiOzeti() : ozet);
// Bu bilgisayar tek kipte askıda mı (ortak dosyalara yazmıyor mu)?
export function tekKipAskida(ozet) {
  if (!TEK_BILGISAYAR) return false;
  const k = ozet === undefined ? karsiOzeti() : ozet;
  if (!nabizTaze(k)) return false;
  return MAC || (k.ana === true && k.askida !== true);
}
// Uyarı metni makineye ve duruma göre (ozet verilmezse diskten okunur).
export function tekKipUyarisi(ozet) {
  const k = ozet === undefined ? karsiOzeti() : ozet;
  if (MAC) return "Windows da açık: tek bilgisayar kipi askıda. Ana bilgisayar Windows: ortak dosyaları Windows yazar; buradan düşülen notlar ve bu bilgisayardaki oturumların özetleri devir notu olarak Windows'a gider.";
  return tekKipAskida(k)
    ? "Mac de açık ve ana bilgisayar olarak yazıyor (Mac Windows'u henüz görmüyor): bu bilgisayar ortak dosyalara yazmaz; buradan düşülen notlar ve bu bilgisayardaki oturumların özetleri devir notu olarak gider. Mac askıya geçince Windows yeniden yazar."
    : "Mac de açık: tek bilgisayar kipi askıda. Ana bilgisayar Windows (bu bilgisayar): ortak dosyaları yalnız bu bilgisayar yazar, Mac'in notları buraya aktarılır.";
}
export const ACILIS_UYARISI = 'Ofis yeni açıldı: öbür bilgisayarın nabzı bekleniyor (birkaç dakika ortak dosyalara yazılmaz; notlar devir notu olarak gider).';
// Açılış beklemesi (yalnız tek kip): sunucu ilk nabzını yazar, sonra öbür bilgisayarın nabzı OneDrive'dan eşitlenebilsin
// diye bir süre ortak dosyalara yazmaz. Sunucu acilisBeklemesiBaslat() ile başlatır; komut satırı araçlarında bekleme yok.
// Uykudan uyanınca da yeniden başlar (turNabzi): uykudayken öbür bilgisayar açılmış olabilir.
const ACILIS_BEKLE = Number(process.env.OFIS_ACILIS_BEKLE_MS ?? 3 * 60 * 1000); // (testte kısaltılır)
let acilisBitis = 0, acilisBasi = 0;
export function acilisBeklemesiBaslat(simdi = Date.now()) { if (TEK_BILGISAYAR) { acilisBitis = simdi + ACILIS_BEKLE; acilisBasi = simdi; } }
export const acilisBekleniyor = () => Date.now() < acilisBitis;
export const acilisBaslangici = () => acilisBasi; // devir.mjs: bekleme başlayınca nabız hemen yazılır
// Dakikalık tur her başladığında çağrılır. İki tur arası UYKU_ESIK'ten uzunsa bilgisayar uyumuş sayılır ve açılış beklemesi
// yeniden başlar. Dönen: uyku sayıldı mı.
const UYKU_ESIK = 5 * 60 * 1000;
let sonTur = 0;
export function turNabzi(simdi = Date.now()) {
  const uyku = sonTur > 0 && simdi - sonTur > UYKU_ESIK;
  sonTur = simdi;
  if (uyku) acilisBeklemesiBaslat(simdi);
  return uyku;
}
// Nabız her yazma öncesi diskten okunur; sunucu çalışırken öbür bilgisayar açılabilir.
export const ortakYazabilir = () => ANA_BILGISAYAR && !acilisBekleniyor() && !tekKipAskida();
// Ortak yazma neden yapılamıyor? (409 yanıtları ve pano uyarısı için; yazılabiliyorsa null)
export const yazmaEngeli = () => !ANA_BILGISAYAR ? null : acilisBekleniyor() ? ACILIS_UYARISI : tekKipAskida() ? tekKipUyarisi() : null;

// --- OneDrive çakışma kopyaları -------------------------------------------
// İki bilgisayar aynı dosyayı yazınca OneDrive birini "<ad>-<BİLGİSAYARADI>.<uzantı>" (ya da "<ad> (1).<uzantı>") diye
// saklar; Ofis bu kopyaları okumaz, bir notun ya da onayın orada kalması fark edilmez. Burada yalnız TESPİT edilir
// (pano sağlık şeridinde gösterilir); uzlaştırma yapılmaz. Kopya sayılması için asıl dosya ("<ad>.<uzantı>") aynı klasörde
// bulunmalı (sıradan "a-b.md" adları yanlışlıkla sayılmasın). Bilgisayar adları: bu bilgisayarınki ve öbürünün nabzına
// yazdığı ad (paylasim/ kullanıcının kendi OneDrive'ında; çakışma kopyalarının adında bu ad zaten geçer).
export const BILGISAYAR_ADI = String(process.env.COMPUTERNAME || os.hostname() || '').split('.')[0];
const adBicimi = s => String(s ?? '').normalize('NFC').toLocaleLowerCase('tr');
export function cakismaKopyalari(klasorler = [PAYLASIM, path.join(KOK, 'gelen')], adlar = null) {
  const bilinen = new Set((adlar ?? [BILGISAYAR_ADI, os.hostname(), process.env.COMPUTERNAME, karsiOzeti()?.bilgisayarAdi])
    .filter(a => typeof a === 'string' && a.trim()).map(adBicimi));
  const sonuc = [];
  // Dönen yollar taranan kök klasörün adıyla başlar ("paylasim/devir/mac/…", "gelen/…").
  const tara = (kok, klasor, derinlik) => {
    let girdiler; try { girdiler = fs.readdirSync(klasor, { withFileTypes: true }); } catch { return; }
    const dosyaAdlari = new Set(girdiler.filter(g => g.isFile()).map(g => adBicimi(g.name)));
    for (const g of girdiler) {
      if (g.isDirectory()) { if (derinlik < 3) tara(kok, path.join(klasor, g.name), derinlik + 1); continue; }
      if (!g.isFile() || g.name.endsWith('.tmp')) continue;
      const ad = adBicimi(g.name), uzanti = path.extname(ad), govde = ad.slice(0, ad.length - uzanti.length);
      const parantez = govde.match(/^(.+?) \(\d{1,3}\)$/);
      const kopya = (parantez && dosyaAdlari.has(parantez[1] + uzanti))
        || [...bilinen].some(b => govde.endsWith('-' + b) && dosyaAdlari.has(govde.slice(0, -b.length - 1) + uzanti));
      if (kopya) sonuc.push(path.join(path.basename(kok), path.relative(kok, path.join(klasor, g.name))).replace(/\\/g, '/'));
    }
  };
  for (const k of klasorler) tara(k, k, 0);
  return sonuc;
}

// OneDrive kökü: KOK = <OneDrive>/<masaüstü>/<kat klasörü>/Ofis
const ONEDRIVE_KOK = path.resolve(KOK, '..', '..', '..');
// OneDrive kökü öneki; yakalanan ad hesabı ayırt eder ("Kurum …" ile "Personal" karışmasın):
//   Windows "D:\OneDrive - Kurum Adı\…"
//   Mac     "~/Library/CloudStorage/OneDrive-KurumAdı/…" ya da "~/OneDrive - Kurum Adı/…"
const WIN_ONEK = /^[a-z]:\/onedrive - ([^/]+)(?:\/|$)/;
const MAC_ONEK = /^\/users\/[^/]+\/(?:library\/cloudstorage\/onedrive-([^/]+)|onedrive - ([^/]+))(?:\/|$)/;
const hesapAdi = h => h.replace(/[\s\-_.]+/g, '');
function onekBul(kucuk) { // kucuk: NFC, Türkçe küçük harf, "/" ayraçlı
  const m = kucuk.match(WIN_ONEK) ?? kucuk.match(MAC_ONEK);
  return m ? { uzunluk: m[0].length, hesap: hesapAdi(m[1] ?? m[2]) } : null;
}
const duz = p => String(p ?? '').normalize('NFC').replace(/\\/g, '/').replace(/\/+$/, '');

// İki bilgisayarda aynı klasörü aynı anahtara çevirir: OneDrive içindeyse "od:<hesap>/<kökten göreli yol>", değilse tam yol;
// NFC (Mac adları NFD gelebilir: "ü" = "u" + "¨"), Türkçe küçük harf, "/" ayraçlı. Altında mı: altinda(a, e).
export function yolAnahtari(p) {
  const kucuk = duz(p).toLocaleLowerCase('tr');
  const o = onekBul(kucuk);
  return o ? `od:${o.hesap}/${kucuk.slice(o.uzunluk)}`.replace(/\/$/, '') : kucuk;
}
export const altinda = (a, e) => a === e || a.startsWith(e + '/');
// odalar.json'daki (Windows'ta yazılmış) bir klasörü bu bilgisayardaki gerçek yola çevirir (yalnız bu OneDrive hesabı).
export function yerelYol(p) {
  const s = String(p ?? '');
  if (!MAC) return s;
  const d = duz(s), o = onekBul(d.toLocaleLowerCase('tr'));
  if (!o || o.hesap !== onekBul(duz(ONEDRIVE_KOK).toLocaleLowerCase('tr') + '/')?.hesap) return s;
  return path.join(ONEDRIVE_KOK, ...d.slice(o.uzunluk).split('/').filter(Boolean));
}
// Paylaşılan nota yazılacak kısa yol: OneDrive içindeyse kökten göreli; dışındaysa yalnız dosya adı
// (kullanıcı adı ve yerel klasör yapısı OneDrive'a çıkmasın).
export function kisaYol(p) {
  const d = duz(p), o = onekBul(d.toLocaleLowerCase('tr'));
  return o ? d.slice(o.uzunluk) : path.basename(d);
}

// Dosyalar yarı yazılı kalmasın: önce geçici dosyaya yazılır, sonra adı değiştirilir. OneDrive ya da açık bir düzenleyici
// dosyayı bir an tutuyorsa (Windows: EPERM/EBUSY) birkaç kez denenir.
export function atomikYaz(dosya, icerik) {
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = `${dosya}.${process.pid}.tmp`;
  fs.writeFileSync(gecici, icerik, 'utf8');
  for (let deneme = 0; ; deneme++) {
    try { fs.renameSync(gecici, dosya); return; }
    catch (h) {
      if (deneme < 4 && ['EPERM', 'EBUSY', 'EACCES'].includes(h.code)) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); continue; }
      try { fs.unlinkSync(gecici); } catch {}
      throw h;
    }
  }
}
export function jsonOku(dosya, yedek = null) {
  try { return JSON.parse(fs.readFileSync(dosya, 'utf8')); } catch { return yedek; }
}
