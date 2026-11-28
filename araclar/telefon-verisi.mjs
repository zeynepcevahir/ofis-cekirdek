// Telefon sayfası için küçük veri dosyası: telefon/veri.json.
// Claude token'ı harcamaz; Claude yalnız bu betiği çalıştırıp dosyayı claude.ai'deki özel sayfaya yayımlar.
// Klasör yolları, oturum kimlikleri ve bellek bilgisi dışarı çıkmaz; yalnız panoda görünen özet gider.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { topla, bellekAyarla } from '../topla.mjs';
import { bellekOlc } from '../bellek.mjs';
import { YEREL, jsonOku } from '../makine.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUN = 864e5, SORU_OMRU = 3 * GUN;
const kisalt = (s, n) => !s ? '' : s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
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
  const kayit = { oda: o.ad, kat: o.kat, oturum: kisalt(temizBaslik(s.baslik), 80), yonetici: !!s.tac, tur: b.tur, soru: kisalt(b.metin, 220), baglam: kisalt(b.baglam, 200), zaman: b.zaman };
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
    siradaki: kisalt(o.durum?.alanlar?.['sıradaki'], 160), bekleyen: kisalt(o.durum?.alanlar?.bekleyen, 200),
    sonTarih: isoMu(o.durum?.sonTarih) ? o.durum.sonTarih : null, ilerleme: o.durum?.alanlar?.ilerleme ?? null,
    acikIs: acik.length, isler: acik.slice(0, 5).map(i => kisalt(i.metin, 120)),
  };
}).sort((a, b) => a.kat.localeCompare(b.kat) || a.ad.localeCompare(b.ad, 'tr'));

const katlar = Object.fromEntries([...new Set(odaOzet.map(o => o.kat))].sort().map(k => [k, katBilgi(k)]));
const tumOturum = tumOdalar.flatMap(o => o.oturumlar); // Lobi dahil (panodaki sayılarla aynı)
// Akademik ağaç (03): masaüstündeki gibi açılmış dallar (odadaki ayrı çalışmalar ayrı), kısa ad ve uykuda bilgisiyle
const kisaAd = o => o.kisaAd ?? o.ad.split(/\s*·\s*/).at(-1).split(',')[0].trim().split(/\s+/).slice(0, 2).join(' ');
// Panodaki ağaçla aynı ölçü: kullanıcının son mesajı (yoksa odadaki son çalışma); hiç yoksa uykuda
const uykuda = o => { const t = o.sonSenden || o.sonEtkinlik || 0; return !t || simdi - t >= 30 * GUN; };
const agac = v.odalar.filter(o => o.kat === '03' && o.evre).flatMap(o => {
  const alt = (o.calismalar ?? []).map(c => ({ ad: c.ad, evre: c.evre, hedef: c.hedef ?? null, uykuda: uykuda(o) }));
  const ana = !alt.length || ['durum', 'kullanici'].includes(o.evreKaynak) ? [{ ad: kisaAd(o), evre: o.evre, hedef: o.hedef ?? null, uykuda: uykuda(o) }] : [];
  return [...ana, ...alt];
});
const veri = {
  olusturuldu: new Date(simdi).toISOString(),
  kota: v.kota?.hafta != null && v.kota.durum !== 'eski' ? { hafta: v.kota.hafta, sifirlanma: v.kota.sifirlanma, olculdu: v.kota.olculdu } : null,
  ozet: { acikOturum: tumOturum.length, calisan: tumOturum.filter(s => s.calisiyor).length, bugun: tumOturum.filter(s => simdi - s.sonEtkinlik < GUN).length },
  katlar, sira, belki: belki.length, sonTarihler, odalar: odaOzet, agac,
};
const hedef = path.join(KOK, 'telefon', 'veri.json');
fs.mkdirSync(path.dirname(hedef), { recursive: true });
fs.writeFileSync(hedef, JSON.stringify(veri));
console.log(`telefon/veri.json: ${sira.length} soru, ${sonTarihler.length} son tarih, ${odaOzet.length} oda, ${(fs.statSync(hedef).size / 1024).toFixed(1)} KB`);
