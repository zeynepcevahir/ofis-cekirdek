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
import { KISI, tekYaziciOku, tekDevralOku, canliAyar } from './kisi.mjs';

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
// Tek kip: ortak dosyaları YALNIZ kisi.json → tekYazici ("windows" | "mac") ile seçilen bilgisayar yazar. Seçilmemişse
// (ya da tanınmayan değer) hiçbir bilgisayar yazmaz: ikisi de askıdadır, notlar devir notu olarak bekler, sağlık şeridi
// uyarır (topla.mjs). Nabızla rol seçimi yapılmaz: iki bilgisayar birbirinin nabzını göremezse (OneDrive duraklatılmış,
// ağ kopuk) ikisi birden yazmasın.
// Seçim her denetimde diskten yeniden okunur (kisi.mjs → tekYaziciOku): çalışan eski süreç yeni seçimi en çok bir turda görür.
// Rol değişimi (bırakma onayı): seçilen bilgisayar, öbürünün SON nabzı bu seçimi onaylamadıkça yazmaz. Onay: tek kip
// nabzında askida:true VE yazici bu bilgisayar (öbürü aynı seçimi okudu ve durdu). İşaretsiz (iki kip ya da eski sürüm)
// Windows nabzı "yazıyorum" sayılır; işaretsiz Mac nabzı sayılmaz (iki kipte Mac yazmaz). Nabız ne kadar eski olursa olsun
// kendiliğinden devralınmaz (öbürü eşitlemesi durmuş hâlde yazıyor olabilir). Öbürü bozuk ya da kapalıysa kullanıcı
// kisi.json → tekDevral ile elle devralır: o zamandan önce yazılmış nabız sayılmaz.
// İki kipe dönüşte de aynı kural: Windows, Mac'in son nabzı tek kipte "yazıyorum" diyorsa yazmaz (ikiKipBekliyor).
// İleri tarihli nabız: iki bilgisayarın saati biraz kayabilir (SAAT_PAYI). Daha ilerisi "saat şüpheli" sayılır ve taze
// değildir (pano sağlık şeridinde uyarılır, topla.mjs); elle devralmada yazım zamanı olarak dosyanın bu bilgisayara
// ulaştığı zaman (değişme zamanı) kullanılır.
export const SAAT_PAYI = 5 * 60 * 1000;
const nabizYasi = ozet => typeof ozet?.guncellendi === 'string' ? Date.now() - Date.parse(ozet.guncellendi) : NaN;
export const nabizTaze = ozet => { const y = nabizYasi(ozet); return y >= -SAAT_PAYI && y <= NABIZ_TAZE; };
export const nabizSaatSupheli = ozet => nabizYasi(ozet) < -SAAT_PAYI;
export const tekYazici = () => TEK_BILGISAYAR ? tekYaziciOku() : null;
export const karsiOzeti = () => jsonOku(path.join(PAYLASIM, `${KARSI}.json`));
// Öbür bilgisayar tek kipte açık mı (nabzı taze)? Pano uyarısı için; yazma kararını tekKipAskida verir.
export const karsiAcik = ozet => TEK_BILGISAYAR && nabizTaze(ozet === undefined ? karsiOzeti() : ozet);
// Bırakma kaydı (yerel): bu bilgisayar en son ne zaman yazmayı bıraktı. Öbürünün bırakma onayı bu zamandan SONRA yazılmış
// olmalı: rol A → B → A hızla değişirse, ilk değişimden kalan eski "bıraktım" nabzı ikinci kez kullanılmasın (devir.mjs → ozetYaz).
export const YAZICI_KAYDI = path.join(YEREL, 'veri', 'yazici-durum.json');
let yaziciKaydi; // { yaziyor, birakti } — ilk kullanımda diskten
export function yaziciKaydiOku() { if (yaziciKaydi === undefined) { const j = jsonOku(YAZICI_KAYDI, null); yaziciKaydi = j && typeof j === 'object' ? j : {}; } return yaziciKaydi; }
// İki kipte (yalnız Windows yazar) rol bırakılmaz: geçici yazma engeli (ör. kisi.json bir tur okunamadı) "bıraktım" sayılmaz.
// Windows iki kipte yeniden yazabilince tek kipten kalan bırakma kaydı da silinir (rol değişimi bitti).
export function yaziciKaydiTemizle() {
  const k = yaziciKaydiOku();
  if (k.yaziyor === true && !k.birakti) return;
  yaziciKaydi = { yaziyor: true, birakti: null };
  try { atomikYaz(YAZICI_KAYDI, JSON.stringify(yaziciKaydi)); } catch (h) { console.error('yazıcı kaydı yazılamadı:', h.message); }
}
export function yaziciKaydiYaz(yaziyor, simdi = Date.now()) {
  const k = yaziciKaydiOku();
  if (k.yaziyor === yaziyor) return;
  yaziciKaydi = { yaziyor, birakti: !yaziyor && k.yaziyor ? simdi : k.birakti ?? null };
  try { atomikYaz(YAZICI_KAYDI, JSON.stringify(yaziciKaydi)); } catch (h) { console.error('yazıcı kaydı yazılamadı:', h.message); }
}
// Öbür bilgisayarın son nabzı ortak dosyalara yazdığını (ya da bu bilgisayarın yazmasını onaylamadığını) söylüyor mu?
// Nabız dosyası yoksa: öbürü hiç açılmamış sayılır (tek bilgisayarlı kurulum), ama bu bilgisayar daha önce yazmayı
// bıraktıysa onay beklenir. Dosya var ama okunamıyorsa (yarım eşitlenmiş) ya da tarihi bozuksa "yazıyor" sayılır.
export function karsiYaziyor(ozet) {
  const dosya = path.join(PAYLASIM, `${KARSI}.json`);
  let st = null; try { st = fs.statSync(dosya); } catch {}
  const k = ozet === undefined ? jsonOku(dosya, null) : ozet;
  const birakti = Number(yaziciKaydiOku().birakti) || 0;
  if (!k || typeof k !== 'object') return st ? true : birakti > 0;
  let yazildi = Date.parse(k.guncellendi ?? '');
  if (!Number.isFinite(yazildi)) return true;
  if (yazildi > Date.now()) yazildi = st?.mtimeMs ?? Date.now(); // ileri tarihli: dosyanın bu bilgisayara ulaştığı zaman
  const devral = tekDevralOku();
  if (devral !== null && yazildi <= devral) return false;
  if (k.kip === 'tek') return !(k.askida === true && (!TEK_BILGISAYAR || (k.yazici === MAKINE && yazildi > birakti)));
  return KARSI === 'windows';
}
// Bu bilgisayar tek kipte askıda mı (ortak dosyalara yazmıyor mu)?
export function tekKipAskida(ozet) {
  if (!TEK_BILGISAYAR) return false;
  const y = tekYazici();
  if (y !== MAKINE) return true;
  return karsiYaziyor(ozet);
}
// İki kip, Windows: Mac'in son nabzı tek kipte yazıcı olduğunu söylüyorsa (tek kipten dönülüyor, Mac yeni ayarı henüz
// okumadı) Windows bekler. Mac iki kip nabzı yazınca (açılışta hemen) ya da elle devralınca yazar.
// kisi.json bu arada tek kipe çevrildiyse ve yazıcı Windows değilse de iki kipte başlamış Windows yazmayı bırakır.
export function ikiKipBekliyor(ozet) {
  if (TEK_BILGISAYAR || MAC) return false;
  const a = canliAyar();
  if (a.okunamadi || (a.bilgisayarlar === 'tek' && a.tekYazici !== 'windows')) return true;
  const dosya = path.join(PAYLASIM, `${KARSI}.json`);
  const k = ozet === undefined ? jsonOku(dosya, null) : ozet;
  if (k && typeof k === 'object' && Number.isFinite(Date.parse(k.guncellendi ?? ''))) return k.kip === 'tek' && karsiYaziyor(k);
  // Mac nabzı okunamıyor (yarım eşitlenmiş), tarihi bozuk ya da yok. Okunamayan/bozuk nabız tek kipte "yazıyorum" diyor
  // olabilir: beklenir. Yoksa (Mac hiç açılmadı) yazılır; ama Windows daha önce yazmayı bıraktıysa (tek kipten dönüş) Mac'in
  // onayı beklenir. İkisinde de elle devralma (kisi.json → tekDevral) bekleyişi çözer: nabız dosyası o zamandan önce
  // değişmişse (ya da yoksa, bırakmadan sonra devralındıysa) yazılır.
  // Erişim hatası (dosya yok dışında: izin, kilit) yokluk sayılmaz: beklenir (uyarı erişim hatasını söyler).
  let st = null; try { st = fs.statSync(dosya); } catch (h) { if (h.code !== 'ENOENT') return true; }
  const devral = tekDevralOku();
  if (st) return !(devral !== null && st.mtimeMs <= devral);
  const birakti = Number(yaziciKaydiOku().birakti) || 0;
  return birakti > 0 && !(devral !== null && devral > birakti);
}
const devralOrnegi = () => { const d = new Date(), o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-', a = Math.abs(o);
  const iki = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}T${iki(d.getHours())}:${iki(d.getMinutes())}:00${s}${iki(Math.floor(a / 60))}:${iki(a % 60)}`; };
// Uyarı metni makineye ve duruma göre (ozet verilmezse diskten okunur).
export const YAZICI_SECILMEDI = 'Tek bilgisayar kipinde ortak dosyaları yazacak bilgisayar seçilmemiş (kisi.json → tekYazici: "windows" ya da "mac"). Seçilene dek hiçbir bilgisayar ortak dosyalara yazmaz; notlar devir notu olarak bekler.';
const bekleUyarisi = kim => `${KARSI === 'mac' ? "Mac'in" : "Windows'un"} son nabzı ortak dosyalara yazdığını söylüyor ve bu bilgisayara bıraktığını onaylamadı. ${MAKINE_ADI[KARSI]} yeni ayarı okuyup durana dek ${kim} yazmaz. ${MAKINE_ADI[KARSI]} kapalı ya da bozuksa, orada Ofis'in çalışmadığından emin olunca kisi.json → tekDevral alanına şimdiki zamanı yazın (ör. "${devralOrnegi()}").`;
export function tekKipUyarisi(ozet) {
  if (!TEK_BILGISAYAR) {
    if (!ikiKipBekliyor(ozet)) return null;
    const a = canliAyar();
    if (a.okunamadi) return 'kisi.json okunamıyor (yarım eşitlenmiş ya da bozuk): dosya düzelene dek ortak dosyalara yazılmaz.';
    if (a.bilgisayarlar === 'tek') return 'kisi.json tek bilgisayar kipine çevrildi ve yazıcı Windows değil: Ofis yeniden başlatılana dek bu bilgisayar ortak dosyalara yazmaz.';
    const k = ozet === undefined ? jsonOku(path.join(PAYLASIM, `${KARSI}.json`), null) : ozet;
    const elle = `Mac'te Ofis'in tek kipte çalışmadığından emin olunca kisi.json → tekDevral alanına şimdiki zamanı yazın (ör. "${devralOrnegi()}").`;
    let erisim = null; try { fs.statSync(path.join(PAYLASIM, `${KARSI}.json`)); } catch (h) { erisim = h.code; }
    if (erisim && erisim !== 'ENOENT') return `Mac'in nabzına (paylasim/mac.json) erişilemiyor (${erisim}): Mac tek kipte yazıyor olabilir, Windows ortak dosyalara yazmaz. Dosyanın ve paylasim/ klasörünün erişimini düzeltin.`;
    if (!k || typeof k !== 'object' || !Number.isFinite(Date.parse(k.guncellendi ?? '')))
      return !erisim
        ? `Mac'in nabzı (paylasim/mac.json) okunamıyor (yarım eşitlenmiş ya da bozuk): Mac tek kipte yazıyor olabilir, Windows ortak dosyalara yazmaz. Mac açıksa nabzı en geç yarım saatte yenilenir. ${elle}`
        : `Bu bilgisayar daha önce yazmayı Mac'e bırakmıştı ve Mac'in nabzı (paylasim/mac.json) yok: Windows ortak dosyalara yazmaz. ${elle}`;
    return `İki bilgisayar kipine dönüldü, ama ${bekleUyarisi('Windows da')}`;
  }
  const y = tekYazici();
  if (!y) return YAZICI_SECILMEDI;
  if (y !== MAKINE) return `Ortak dosyaları yalnız ${MAKINE_ADI[y]} yazar (kisi.json → tekYazici): buradan düşülen notlar ve bu bilgisayardaki oturumların özetleri devir notu olarak gider.`;
  if (karsiYaziyor(ozet)) return `Yazıcı bu bilgisayar (${MAKINE_ADI[MAKINE]}; kisi.json → tekYazici), ama ${bekleUyarisi('bu bilgisayar da')} Notlar devir notu olarak bekler.`;
  return `Ortak dosyaları yalnız bu bilgisayar (${MAKINE_ADI[MAKINE]}) yazar (kisi.json → tekYazici); öbür bilgisayarın (${MAKINE_ADI[KARSI]}) notları devir notu olarak buraya aktarılır.`;
}
// Nabız her yazma öncesi diskten okunur; sunucu çalışırken öbür bilgisayar açılabilir.
export const ortakYazabilir = () => ANA_BILGISAYAR && !tekKipAskida() && !ikiKipBekliyor();
// Ortak yazma neden yapılamıyor? (409 yanıtları ve pano uyarısı için; yazılabiliyorsa null)
export const yazmaEngeli = () => !ANA_BILGISAYAR ? null : tekKipAskida() || ikiKipBekliyor() ? tekKipUyarisi() : null;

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
// Koşullu değiştirme: dosya hâlâ "beklenen" içerikteyse "icerik" ile değiştirilir; değilse dokunulmaz, false döner.
// Geçici dosya ÖNCE yazılır; içerik (ve boyut) değiştirmeden HEMEN önce, her yeniden denemede de, yeniden okunur. Böylece
// okuma ile değiştirme arasında kalan pencere tek bir dosya sistemi çağrısına iner (OneDrive ya da düzenleyici o an yazarsa
// büyük olasılıkla yakalanır; işletim sistemi kilidi olmadan sıfırlanamaz). Dosya yoksa false.
export function kosulluYaz(dosya, icerik, beklenen) {
  const gecici = `${dosya}.${process.pid}.tmp`;
  const ayni = () => { try { return fs.readFileSync(dosya, 'utf8') === beklenen; } catch { return false; } };
  if (!ayni()) return false;
  fs.writeFileSync(gecici, icerik, 'utf8');
  for (let deneme = 0; ; deneme++) {
    if (!ayni()) { try { fs.unlinkSync(gecici); } catch {} return false; }
    try { fs.renameSync(gecici, dosya); return true; }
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
