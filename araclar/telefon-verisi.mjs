// Telefon sayfası için küçük veri dosyası: telefon/veri.json.
// Claude token'ı harcamaz; Claude yalnız bu betiği çalıştırıp dosyayı claude.ai'deki özel sayfaya yayımlar.
// Klasör yolları, oturum kimlikleri ve bellek bilgisi dışarı çıkmaz; yalnız panoda görünen özet gider.
// Serbest metin (oturum başlığı, soru, bağlam, sıradaki, bekleyen, ilerleme, işler, hedef) kisi.json → paylasimMetni ayarına uyar:
// 'tam' eskisi gibi, 'kisa' (varsayılan) en çok 40 karakter, 'yok' boş (yalnız sayılar ve oda adları gider).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { topla, bellekAyarla } from '../topla.mjs';
import { bellekOlc } from '../bellek.mjs';
import { YEREL, jsonOku, atomikYaz, ortakYazabilir, yazmaEngeli, ANA_BILGISAYAR } from '../makine.mjs';
import { paylasilanMetin, paylasimMetniOku } from '../kisi.mjs';
import { bugunAdaylari } from '../gunluk.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUN = 864e5, SORU_OMRU = 3 * GUN;
const kisalt = (s, n) => !s ? '' : s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
// Paylaşılan serbest metin; 'yok' kipinde boş metin (telefon sayfası boş alanı göstermez). Kip başta bir kez okunur: bütün
// çıktı aynı kiple üretilir; yazmadan önce ayar değiştiyse (ör. "tam" → "yok") dosya yazılmaz (aşağıda).
const KIP = paylasimMetniOku();
const pm = (s, n) => paylasilanMetin(s, kisalt, n, KIP) ?? '';
const temizBaslik = s => (s ?? '').replace(/^[👑🏢]\s*/u, '');

// Bellek ölçülür ki süreci kapanmış oturumların eski "onay bekliyor" uyarıları panodaki gibi elensin.
bellekAyarla(await bellekOlc());
const v = topla();
// Panoda "Gördüm" ya da ertelenen sorular telefonda da görünmez (ayarlar.json → gorulen / ertelenen).
const ayar = jsonOku(path.join(YEREL, 'ayarlar.json')) ?? {};
const gorulen = new Set(ayar.gorulen ?? []), ertelenen = ayar.ertelenen ?? {};
const simdi = Date.now();
const tumOdalar = v.odalar; // sorular Lobi dahil hepsinden
const odalar = v.odalar.filter(o => o.id !== 'lobi');
// Panodaki "Sıra sende" ile aynı süzgeç: 3 günden yeni, gördüm/ertele denmemiş.
const gorunurMu = s => { const b = s.bekliyor; if (!b || simdi - b.zaman > SORU_OMRU) return false; const k = `${s.id}|${b.zaman}`; return !gorulen.has(k) && !((ertelenen[k] ?? 0) > simdi); };
// Kat rengi masaüstü klasöründen; okunamazsa panodaki yedek tabloyla aynı renk.
const KAT_RENK = { '01': '#036dc9', '02': '#33852c', '03': '#d9a520', '04': '#96a3a7', '05': '#d62e1f', '06': '#7e54b8', '07': '#e56000' };
const katBilgi = no => ({ ad: v.katlar?.[no] ?? '', renk: v.katRenkleri?.[no] ?? KAT_RENK[no] ?? '#9a9a9a' });
const gunFarki = t => { const d = new Date(t + 'T00:00:00'); const b = new Date(); b.setHours(0, 0, 0, 0); return Math.round((d - b) / GUN); };

const sira = [], belki = [];
for (const o of tumOdalar) for (const s of o.oturumlar) {
  if (!gorunurMu(s)) continue; const b = s.bekliyor;
  const kayit = { oda: o.ad, kat: o.kat, oturum: pm(temizBaslik(s.baslik), 80), yonetici: !!s.tac, tur: b.tur, soru: pm(b.metin, 220), baglam: pm(b.baglam, 200), zaman: b.zaman };
  (b.kesin === false ? belki : sira).push(kayit);
}
// Panodaki sıra: önce bugünün odağı, sonra soru (onaydan önce), sonra en yeni
const odakta = new Set((ayar.odak ?? []).map(id => v.odalar.find(o => o.id === id)?.ad).filter(Boolean));
sira.sort((a, b) => (odakta.has(b.oda) - odakta.has(a.oda)) || ((a.tur === 'soru' ? 0 : 1) - (b.tur === 'soru' ? 0 : 1)) || b.zaman - a.zaman); belki.sort((a, b) => b.zaman - a.zaman);

const isoMu = t => /^\d{4}-\d\d-\d\d$/.test(t ?? '');
const sonTarihler = odalar.filter(o => isoMu(o.durum?.sonTarih)).map(o => ({ oda: o.ad, kat: o.kat, tarih: o.durum.sonTarih, gun: gunFarki(o.durum.sonTarih) }))
  .filter(x => x.gun >= -3 && x.gun <= 30).sort((a, b) => a.gun - b.gun);

const odaOzet = odalar.filter(o => o.oturumlar.length || o.durum?.isler?.some(i => !i.bitti) || (ayar.odak ?? []).includes(o.id) || o.evre).map(o => {
  const acik = (o.durum?.isler ?? []).filter(i => !i.bitti);
  return {
    ad: o.ad, kisaAd: o.kisaAd ?? null, kat: o.kat, odak: (ayar.odak ?? []).includes(o.id), // panodaki "Bugünün odağı"
    evre: o.evre ?? null, // akademik ağaç (yalnız 03)
    oturum: o.oturumlar.length, calisan: o.oturumlar.filter(s => s.calisiyor).length,
    sonEtkinlik: o.sonEtkinlik ?? null, sonSenden: o.sonSendenKesin ? o.sonSenden : null, // panodaki "senin son mesajın"
    sira: o.oturumlar.filter(s => gorunurMu(s) && s.bekliyor.kesin !== false).length,
    yonetici: !!o.tac, devir: o.alarm === 'devir',
    siradaki: pm(o.durum?.alanlar?.['sıradaki'], 160), bekleyen: pm(o.durum?.alanlar?.bekleyen, 200),
    sonTarih: isoMu(o.durum?.sonTarih) ? o.durum.sonTarih : null,
    ilerleme: o.durum?.alanlar?.ilerleme ? pm(o.durum.alanlar.ilerleme, Infinity) || null : null, // serbest metin: tam kipte eskisi gibi sınırsız
    acikIs: acik.length, isler: acik.slice(0, 5).map(i => pm(i.metin, 120)).filter(Boolean),
  };
}).sort((a, b) => a.kat.localeCompare(b.kat) || a.ad.localeCompare(b.ad, 'tr'));

const katlar = Object.fromEntries([...new Set(odaOzet.map(o => o.kat))].sort().map(k => [k, katBilgi(k)]));
const tumOturum = tumOdalar.flatMap(o => o.oturumlar); // Lobi dahil (panodaki sayılarla aynı)
// Akademik ağaç (03): masaüstündeki gibi açılmış dallar (odadaki ayrı çalışmalar ayrı), kısa ad ve uykuda bilgisiyle
const kisaAd = o => o.kisaAd ?? o.ad.split(/\s*·\s*/).at(-1).split(',')[0].trim().split(/\s+/).slice(0, 2).join(' ');
// Panodaki ağaçla aynı ölçü: kullanıcının son mesajı (yoksa odadaki son çalışma); hiç yoksa uykuda
const uykuda = o => { const t = o.sonSenden || o.sonEtkinlik || 0; return !t || simdi - t >= 30 * GUN; };
const agac = v.odalar.filter(o => o.kat === '03' && o.evre).flatMap(o => {
  const hedef = h => h ? pm(h, Infinity) || null : null; // tam kipte eskisi gibi sınırsız
  // Çalışma adı da serbest metindir (durum dosyasında "evre · <ad>: …"): paylasimMetni'ne uyar; 'yok' kipinde genel ad.
  const alt = (o.calismalar ?? []).map((c, i) => ({ ad: pm(c.ad, 40) || `Çalışma ${i + 1}`, evre: c.evre, hedef: hedef(c.hedef), uykuda: uykuda(o) }));
  const ana = !alt.length || ['durum', 'kullanici'].includes(o.evreKaynak) ? [{ ad: kisaAd(o), evre: o.evre, hedef: hedef(o.hedef), uykuda: uykuda(o) }] : [];
  return [...ana, ...alt];
});
// Karar kutusu (panodaki gibi): yöneticinin "karar ·" satırları kesin, öbürleri tahmin (yalnız sayı ve ilk 3 satır gider)
const kararlar = odalar.map(o => {
  const acik = (o.durum?.isler ?? []).filter(i => !i.bitti && (i.karar || i.seniBekler));
  const kesin = acik.filter(i => i.karar), tahmin = acik.filter(i => !i.karar);
  return { oda: o.ad, kat: o.kat, kesin: kesin.map(i => ({ soru: pm(i.karar.soru, 160), dk: i.karar.dk ?? null, engel: pm(i.karar.engel, 80) || null })),
    tahmin: tahmin.length, tahminIlk: tahmin.slice(0, 3).map(i => pm(i.metin, 110)).filter(Boolean) };
}).filter(r => r.kesin.length || r.tahmin).sort((a, b) => (b.kesin.length > 0) - (a.kesin.length > 0) || (b.kesin.length + b.tahmin) - (a.kesin.length + a.tahmin));
// Öğrenci adı telefona yalnız baş harfle gider ("S."); takvimdeki "Görüşme · Ad" kaydı da
// Paylaşım süzgeci 'yok' kipindeyse (yalnız sayılar ve oda adları) baş harf de gitmez
const basHarf = ad => (ad && pm(ad) ? `${[...String(ad).trim()][0]?.toLocaleUpperCase('tr') ?? ''}.` : 'Öğrenci');
const gorusmeMaskele = m => String(m ?? '').replace(/^Görüşme · (.+)$/, (_, ad) => `Görüşme · ${basHarf(ad)}`);
// Bu hafta: bugünden 7 gün (takvim.md, son tarihler, tarihli işler, metinden tahmin)
const odaAdi = id => v.odalar.find(o => o.id === id)?.ad ?? '';
const hafta = (v.takvim ?? []).filter(k => gunFarki(k.bitis ?? k.tarih) >= (k.kaynak === 'tahmin' ? 0 : -14) && gunFarki(k.tarih) <= 6)
  .map(k => ({ tarih: k.tarih, bitis: k.bitis ?? null, oda: k.oda ? odaAdi(k.oda) : null, metin: pm(gorusmeMaskele(k.metin), 110), kaynak: k.kaynak }));
// Doçentlik (kesin puan + tamamlanmamış koşullar) ve Yolda (gönderilmiş çalışmalar); metinler paylaşım süzgecinden geçer
let docentlik = null;
// Kitaplık modülü isteğe bağlı (çekirdek kopyada ya da testte yoksa doçentlik bölümü çıkmaz)
try { const { kitaplikVerisi } = await import('../kitaplik.mjs'); const { docentlikOzeti } = await import('../yolda.mjs'); const d = docentlikOzeti(kitaplikVerisi()); if (d) docentlik = { kesin: d.kesin, toplam: d.toplam, tamam: d.tamam, kosulSayisi: d.kosulSayisi, kosulVar: d.kosulVar, eksik: d.eksik.map(k => ({ ad: pm(k.ad, 80), durum: k.durum, detay: pm(k.detay, 140) || null })).filter(k => k.ad) }; } catch (h) { console.error('doçentlik:', h.message); }
const yolda = (v.yolda ?? []).map(y => ({ oda: odaAdi(y.oda), evre: y.evre, ad: pm(y.ad, 90) || 'Çalışma', yer: pm(y.yer, 60) || null, sessiz: y.sessiz, haber: y.sonOlay === 'haber', uyari: y.uyari, uak: y.uak, hatali: (y.hatalar ?? []).length > 0 }));
// Danışmanlık izi ve Bugün 3 iş: öğrenci adı telefona yalnız baş harfle gider ("S.")
const temas = (v.temas ?? []).map(t => ({ oda: odaAdi(t.oda), ad: basHarf(t.ad), durum: t.durum, sessizGun: t.sessizGun, sonrakiGun: t.sonrakiGun, hatali: !!t.hatali }));
let bugun3 = [];
try {
  bugun3 = bugunAdaylari(v, { odak: ayar.odak ?? [], simdi }).slice(0, 3).map(a => {
    if (a.tur === 'temas') return { tur: a.tur, oda: a.oda ? odaAdi(a.oda) : null, metin: `${basHarf(a.kisi)} ile temas kur`, neden: pm(a.neden, 90) || null };
    return { tur: a.tur, oda: a.oda ? odaAdi(a.oda) : null, metin: pm(gorusmeMaskele(a.metin), 140) || '…', neden: pm(a.neden, 90) || null };
  });
} catch (h) { console.error('bugün 3 iş:', h.message); }
const veri = {
  olusturuldu: new Date(simdi).toISOString(),
  kota: v.kota?.hafta != null && v.kota.durum !== 'eski' ? { hafta: v.kota.hafta, sifirlanma: v.kota.sifirlanma, olculdu: v.kota.olculdu } : null,
  ozet: { acikOturum: tumOturum.length, calisan: tumOturum.filter(s => s.calisiyor).length, bugun: tumOturum.filter(s => simdi - s.sonEtkinlik < GUN).length },
  katlar, sira, belki: belki.length, sonTarihler, odalar: odaOzet, agac, kararlar, hafta, docentlik, yolda, temas, bugun3,
};
// telefon/veri.json Ofis klasöründe (OneDrive'da, ortak): yalnız ortak dosyaları yazabilen bilgisayar yazar; yarım kalmasın
// diye atomik değiştirilir.
if (!ortakYazabilir()) {
  console.error(`telefon/veri.json bu bilgisayarda yazılmaz: ${ANA_BILGISAYAR ? yazmaEngeli() ?? 'ortak dosyalara şu an yazılmıyor.' : "iki bilgisayar kipinde telefon özetini Windows'taki Ofis yazar."}`);
  process.exit(1);
}
if (paylasimMetniOku() !== KIP) {
  console.error('kisi.json → paylasimMetni çalışma sırasında değişti: telefon/veri.json yazılmadı. Betiği yeniden çalıştırın.');
  process.exit(1);
}
const hedef = path.join(KOK, 'telefon', 'veri.json');
atomikYaz(hedef, JSON.stringify(veri));
console.log(`telefon/veri.json: ${sira.length} soru, ${sonTarihler.length} son tarih, ${odaOzet.length} oda, ${(fs.statSync(hedef).size / 1024).toFixed(1)} KB`);
