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
// İki bilgisayar da tek kipte açıksa karşılıklı askı olmasın diye askıda iki bilgisayar düzenine dönülür:
// Windows ana kalır (yazmayı sürdürür), Mac ortak dosyalara yazmaz; Mac'in notları devir notu olarak gider.
export const TEK_KIP_UYARISI = MAC
  ? "Windows da açık: tek bilgisayar kipi askıda. Ortak dosyaları Windows yazar; buradan düşülen notlar devir notu olarak gider."
  : "Mac de açık: tek bilgisayar kipi askıda. Ana bilgisayar Windows: ortak dosyaları yalnız bu bilgisayar yazar, Mac'in notları buraya aktarılır.";
export const ACILIS_UYARISI = 'Ofis yeni açıldı: öbür bilgisayarın nabzı bekleniyor (birkaç dakika ortak dosyalara yazılmaz; notlar devir notu olarak gider).';
export const karsiOzeti = () => jsonOku(path.join(PAYLASIM, `${KARSI}.json`));
export function tekKipAskida(ozet) {
  if (!TEK_BILGISAYAR) return false;
  const t = (ozet === undefined ? karsiOzeti() : ozet)?.guncellendi;
  return typeof t === 'string' && Date.now() - Date.parse(t) <= NABIZ_TAZE;
}
// Açılış beklemesi (yalnız tek kip): sunucu ilk nabzını yazar, sonra öbür bilgisayarın nabzı OneDrive'dan eşitlenebilsin
// diye bir süre ortak dosyalara yazmaz. Sunucu acilisBeklemesiBaslat() ile başlatır; komut satırı araçlarında bekleme yok.
const ACILIS_BEKLE = Number(process.env.OFIS_ACILIS_BEKLE_MS ?? 3 * 60 * 1000); // (testte kısaltılır)
let acilisBitis = 0;
export function acilisBeklemesiBaslat(simdi = Date.now()) { if (TEK_BILGISAYAR) acilisBitis = simdi + ACILIS_BEKLE; }
export const acilisBekleniyor = () => Date.now() < acilisBitis;
// Nabız her yazma öncesi diskten okunur; sunucu çalışırken öbür bilgisayar açılabilir.
export const ortakYazabilir = () => ANA_BILGISAYAR && !acilisBekleniyor() && (!MAC || !tekKipAskida());
// Ortak yazma neden yapılamıyor? (409 yanıtları ve pano uyarısı için; yazılabiliyorsa null)
export const yazmaEngeli = () => !ANA_BILGISAYAR ? null : acilisBekleniyor() ? ACILIS_UYARISI : MAC && tekKipAskida() ? TEK_KIP_UYARISI : null;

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
