// Yolda rafı ve doçentlik satırı (30.11.2026).
//
// Yolda: gönderilmiş ama henüz yayımlanmamış çalışmalar (makale, bölüm, kitap). Odanın 👑 yöneticisi durum dosyasına yazar:
//   - [ ] yolda · hakemde · <dergi ya da yayınevi> · gönderim 2026-09-10 · haber 2026-10-01 · ÜAK 2-a 20 · <çalışmanın adı>
// İlk parça evredir (gönderildi, hakemde, düzeltme, kabul, baskıda). "gönderim", "haber" (son haber günü) ve "ÜAK <madde>
// <puan>" parçaları yerlerinden bağımsız tanınır; kalan parçalardan ilki dergi/yayınevi, sonuncusu çalışmanın adıdır
// (tek parça kaldıysa yalnız ad). Yayımlanınca satır [x] olur ve çalışma Kitaplık'a geçer.
// Son haberden (yoksa gönderimden) bu yana 60 gün geçtiyse uyarı: "editöre yaz" (düzeltme evresinde top sende:
// "düzeltmeyi gönder").
//
// Doçentlik satırı: Kitaplık'ın ÜAK hesabı (kitaplik.mjs → uakToplam) ve 05 Doçentlik uzmanının zorunlu koşulları
// (docentlik.json → kosullar) panoda tek satıra iner: kesin puan + tamamlanmamış koşullar. Token harcamaz, yalnız okur.

const GUN = 864e5;
export const YOLDA_EVRELERI = ['gönderildi', 'hakemde', 'düzeltme', 'kabul', 'baskıda'];
export const SESSIZ_GUN = 60;
const TARIH = '(\\d{4}-\\d{2}-\\d{2})';
const gecerliTarih = s => { const [y, a, g] = s.split('-').map(Number); const d = new Date(y, a - 1, g); return d.getFullYear() === y && d.getMonth() === a - 1 && d.getDate() === g; };
// Karşılaştırma için sade biçim: Türkçe küçük harf, aksansız ("GÖNDERİM", "GONDERILDI", "Düzeltme" aynı sayılır)
const sade = s => s.toLocaleLowerCase('tr').replace(/[ıi̇]/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/[âàá]/g, 'a').replace(/[îí]/g, 'i').replace(/[ûú]/g, 'u');
const EVRE_SADE = new Map(YOLDA_EVRELERI.map(e => [sade(e), e]));

export function yoldaOku(metin) {
  const m = String(metin ?? '').match(/^yolda\s*·\s*(.*)$/i);
  if (!m) return null;
  const parca = m[1].split(/\s*·\s*/).map(s => s.trim()).filter(Boolean);
  if (!parca.length) return null;
  const evreHam = parca.shift();
  const evre = EVRE_SADE.get(sade(evreHam)) ?? evreHam;
  let gonderim = null, haber = null, uak = null;
  const kalan = [], hatalar = [];
  for (const p of parca) {
    const k = sade(p);
    // Tanınan anahtar + bozuk tarih: ad sanılmaz, hata olarak gösterilir. Tekrarlanan "haber"de en yenisi geçerlidir.
    const g = k.match(/^(?:gonderim|gonderildi)\s*:?\s*(\S+)$/);
    const h = k.match(/^(?:son\s+haber|haber)\s*:?\s*(\S+)$/);
    if (g || h) {
      const t = (g ?? h)[1];
      if (!new RegExp(`^${TARIH}$`).test(t) || !gecerliTarih(t)) { hatalar.push(`geçersiz tarih: ${p}`); continue; }
      if (g) { if (gonderim && gonderim !== t) hatalar.push(`iki gönderim tarihi (${gonderim}, ${t}); yenisi alındı`); if (!gonderim || t > gonderim) gonderim = t; }
      else if (!haber || t > haber) haber = t;
      continue;
    }
    const u = k.match(/^uak\s+(\d{1,2}(?:-[^\s]{1,4})?)\s+(\d+(?:[.,]\d+)?)(?:\s*puan)?$/);
    if (u) { uak = { madde: p.split(/\s+/)[1], puan: Number(u[2].replace(',', '.')) }; continue; }
    kalan.push(p);
  }
  if (gonderim && haber && haber < gonderim) hatalar.push(`haber (${haber}) gönderimden (${gonderim}) önce`);
  const ad = kalan.length ? kalan.at(-1) : '';
  const yer = kalan.length > 1 ? kalan.slice(0, -1).join(' · ') : null;
  return { evre, evreBilinen: YOLDA_EVRELERI.includes(evre), yer, ad, gonderim, haber, uak, hatalar };
}

// Bütün odalardaki açık "yolda" satırları; uyarılı ve en uzun sessiz olan önce.
export function yoldaTopla(odalar, simdi = Date.now()) {
  const bugun = new Date(simdi); bugun.setHours(0, 0, 0, 0);
  const gunOnce = s => { const [y, a, g] = s.split('-').map(Number); return Math.round((bugun - new Date(y, a - 1, g)) / GUN); };
  const liste = [];
  for (const o of odalar ?? []) for (const is of o.durum?.isler ?? []) {
    if (is.bitti || !is.yolda) continue;
    const y = is.yolda, hatalar = [...(y.hatalar ?? [])];
    // Sessizlik en son olaydan (haber ya da gönderim, hangisi yeniyse) sayılır; gelecekteki tarih sayılmaz.
    const gecmis = [y.haber, y.gonderim].filter(t => t && gunOnce(t) >= 0);
    for (const t of [y.haber, y.gonderim]) if (t && gunOnce(t) < 0) hatalar.push(`gelecek tarih: ${t}`);
    const son = gecmis.sort().at(-1) ?? null;
    const sessiz = son ? gunOnce(son) : null;
    const uyari = sessiz != null && sessiz >= SESSIZ_GUN ? (y.evre === 'düzeltme' ? 'düzeltmeyi gönder' : 'editöre yaz') : null;
    liste.push({ oda: o.id, ...y, hatalar, sonOlay: son === y.haber ? 'haber' : son ? 'gonderim' : null, sessiz, uyari });
  }
  return liste.sort((a, b) => (!!b.uyari - !!a.uyari) || (b.sessiz ?? -1) - (a.sessiz ?? -1));
}

// Kitaplık verisinden panonun doçentlik satırı. Veri yoksa null (satır çizilmez).
export function docentlikOzeti(kit) {
  const u = kit?.uakToplam, d = kit?.docentlik;
  if (!u && !d) return null;
  const sayi = x => (Number.isFinite(x) ? x : null);
  // Bozuk koşul kaydı (nesne değil ya da adsız) atlanır; özetin kalanı düşmez. Koşul listesi hiç yoksa kosulVar: false
  // (arayüz "hepsi tamam" demez, "koşullar bilinmiyor" der).
  const kosulVar = Array.isArray(d?.kosullar) && d.kosullar.length > 0;
  const kosullar = (Array.isArray(d?.kosullar) ? d.kosullar : []).filter(k => k && typeof k === 'object' && typeof k.ad === 'string' && k.ad.trim());
  return {
    kesin: sayi(u?.kesin), toplam: sayi(u?.toplam), sonrasi: sayi(u?.sonrasi), bekleyen: sayi(u?.bekleyenPuan),
    sonrasiEsik: sayi(u?.kural?.doktoraSonrasiEsik),
    eksik: kosullar.filter(k => k.durum !== 'tamam').map(k => ({ ad: k.ad.trim(), durum: k.durum === 'eksik' ? 'eksik' : 'belirsiz', detay: typeof k.detay === 'string' ? k.detay : null })),
    tamam: kosullar.filter(k => k.durum === 'tamam').length, kosulSayisi: kosullar.length, kosulVar: kosulVar && kosullar.length > 0,
    atlananKosul: (Array.isArray(d?.kosullar) ? d.kosullar.length : 0) - kosullar.length,
    guncellendi: d?.guncellendi ?? null, hata: d?.hata ?? kit?.hata ?? null,
  };
}
