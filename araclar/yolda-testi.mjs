// Yolda satırı ve doçentlik özeti testleri (gerçek dosyalara dokunmaz). Kullanım: node araclar/yolda-testi.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { yoldaOku, yoldaTopla, docentlikOzeti } from '../yolda.mjs';
import { kararOku } from '../topla.mjs';
let n = 0; const t = (ad, f) => { f(); n++; };
const simdi = new Date(2026, 10, 30, 12).getTime();
t('tam satır', () => assert.deepEqual(yoldaOku('yolda · hakemde · Dergi A · gönderim 2026-08-01 · haber 2026-09-15 · ÜAK 2-a 20 · Makale B'),
  { evre: 'hakemde', evreBilinen: true, yer: 'Dergi A', ad: 'Makale B', gonderim: '2026-08-01', haber: '2026-09-15', uak: { madde: '2-a', puan: 20 }, hatalar: [] }));
t('parça sırası serbest, büyük harf', () => { const y = yoldaOku('Yolda · Düzeltme · uak 4-a 7,5 · Kitap C · gönderildi: 2026-10-01'); assert.equal(y.evre, 'düzeltme'); assert.equal(y.ad, 'Kitap C'); assert.equal(y.yer, null); assert.equal(y.uak.puan, 7.5); assert.equal(y.gonderim, '2026-10-01'); });
t('geçersiz tarih ad sayılmaz, hata olur', () => { const y = yoldaOku('yolda · hakemde · Dergi · Makale · haber 2026-02-30'); assert.equal(y.haber, null); assert.equal(y.ad, 'Makale'); assert.equal(y.yer, 'Dergi'); assert.match(y.hatalar[0], /geçersiz tarih/); });
t('Türkçe büyük harf ve ASCII', () => { const y = yoldaOku('yolda · DÜZELTME · GÖNDERİM 2026-09-01 · M'); assert.equal(y.evre, 'düzeltme'); assert.equal(y.gonderim, '2026-09-01');
  assert.equal(yoldaOku('yolda · GONDERILDI · GONDERIM 2026-09-01 · M').evre, 'gönderildi'); assert.equal(yoldaOku('yolda · BASKIDA · M').evre, 'baskıda'); assert.equal(yoldaOku('yolda · hakemde · ÜAK 2-a 20 · M').uak.madde, '2-a'); });
t('tekrarlanan haber: en yenisi', () => { assert.equal(yoldaOku('yolda · hakemde · haber 2026-10-15 · haber 2026-09-01 · M').haber, '2026-10-15'); assert.equal(yoldaOku('yolda · hakemde · haber 2026-09-01 · haber 2026-10-15 · M').haber, '2026-10-15'); });
t('haber gönderimden önce: hata', () => assert.match(yoldaOku('yolda · hakemde · gönderim 2026-12-01 · haber 2026-09-01 · M').hatalar[0], /önce/));
t('yolda değil', () => { assert.equal(yoldaOku('yoldaki iş'), null); assert.equal(yoldaOku('yolda ·'), null); assert.equal(yoldaOku('karar · x'), null); });
t('bilinmeyen evre korunur', () => assert.equal(yoldaOku('yolda · ön değerlendirme · X').evreBilinen, false));
const oda = (id, ...satir) => ({ id, durum: { isler: satir.map(m => ({ bitti: m.startsWith('x '), metin: m.replace(/^x /, ''), yolda: yoldaOku(m.replace(/^x /, '')) })) } });
t('60 gün uyarısı ve sıra', () => {
  const l = yoldaTopla([oda('a', 'yolda · hakemde · gönderim 2026-10-15 · Yeni', 'yolda · hakemde · gönderim 2026-08-01 · haber 2026-09-30 · Eski', 'yolda · düzeltme · haber 2026-09-01 · Düz', 'x yolda · kabul · gönderim 2026-01-01 · Biten', 'yolda · hakemde · Tarihsiz')], simdi);
  assert.deepEqual(l.map(y => [y.ad, y.sessiz, y.uyari]), [['Düz', 90, 'düzeltmeyi gönder'], ['Eski', 61, 'editöre yaz'], ['Yeni', 46, null], ['Tarihsiz', null, null]]);
});
t('gelecek tarih sayılmaz', () => { const [y] = yoldaTopla([oda('a', 'yolda · hakemde · gönderim 2026-08-01 · haber 2026-12-01 · M')], simdi); assert.equal(y.sessiz, 121); assert.equal(y.sonOlay, 'gonderim'); assert.match(y.hatalar.join(), /gelecek/);
  const [z] = yoldaTopla([oda('a', 'yolda · hakemde · haber 2026-12-01 · M')], simdi); assert.equal(z.sessiz, null); assert.equal(z.uyari, null); });
t('59 gün uyarısız', () => assert.equal(yoldaTopla([oda('a', 'yolda · hakemde · gönderim 2026-10-02 · M')], simdi)[0].uyari, null));
t('durum okunamayan oda atlanır', () => assert.deepEqual(yoldaTopla([{ id: 'x', durum: null }, {}], simdi), []));
t('doçentlik özeti', () => {
  const d = docentlikOzeti({ uakToplam: { kesin: 14, toplam: 20, sonrasi: 9, bekleyenPuan: 20, kural: { doktoraSonrasiEsik: 90 } }, docentlik: { guncellendi: '2026-11-29', kosullar: [{ ad: 'A', durum: 'eksik', detay: 'd' }, { ad: 'B', durum: 'tamam' }, { ad: 'C', durum: 'belirsiz' }] } });
  assert.equal(d.kesin, 14); assert.equal(d.sonrasiEsik, 90); assert.equal(d.tamam, 1); assert.equal(d.kosulSayisi, 3); assert.deepEqual(d.eksik.map(k => k.ad), ['A', 'C']);
});
t('doçentlik verisi yok', () => { assert.equal(docentlikOzeti(null), null); assert.equal(docentlikOzeti({ raflar: [] }), null); });
t('yalnız ÜAK, koşul yok: bilinmiyor', () => { const d = docentlikOzeti({ uakToplam: { kesin: 3 } }); assert.equal(d.kosulVar, false); assert.deepEqual(d.eksik, []); });
t('bozuk koşul kaydı özeti düşürmez', () => { const d = docentlikOzeti({ uakToplam: { kesin: 3 }, docentlik: { kosullar: [null, { durum: 'eksik' }, { ad: 'A', durum: 'acaba' }, 5] } }); assert.equal(d.kesin, 3); assert.deepEqual(d.eksik, [{ ad: 'A', durum: 'belirsiz', detay: null }]); assert.equal(d.atlananKosul, 3); assert.equal(d.kosulVar, true); });
t('karar satırı yolda sanılmaz', () => assert.ok(kararOku('karar · 5 dk · editöre yazılsın mı').karar));
// "Seni bekliyor" tahmini: kullanıcının adı kisi.json'dan (ad, hitap) gelir; kodda ad yazılı değildir. Ayrı süreçte uydurma adla.
const adlaBekler = (kisi, metinler) => {
  const gec = fs.mkdtempSync(path.join(os.tmpdir(), 'ofis-ad-'));
  try {
    fs.writeFileSync(path.join(gec, 'kisi.json'), JSON.stringify(kisi));
    const betik = `const { seniBekliyorMu } = await import(${JSON.stringify(new URL('../topla.mjs', import.meta.url).href)}); console.log(JSON.stringify(${JSON.stringify(metinler)}.map(seniBekliyorMu)));`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8', env: { ...process.env, OFIS_KISI: path.join(gec, 'kisi.json') } });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  } finally { fs.rmSync(gec, { recursive: true, force: true }); }
};
t('seni bekliyor: ad kisi.json\'dan gelir (uydurma ad), başka hoca sayılmaz', () => assert.deepEqual(
  adlaBekler({ ad: 'Ayşe', hitap: 'Ayşe Hoca' }, ['Ayşe Hoca bakacak', "Ayşe Hoca'ya sorulacak", "Murat Hoca'ya gönderilecek", 'hocaya sorulacak', 'uzman görüşü', 'tablo bitti']),
  [true, true, false, true, true, false]));
t('seni bekliyor: kisi.json\'da ad yoksa yalnız "hoca" kalıbı (adlı hoca başkası sayılır)', () => assert.deepEqual(
  adlaBekler({}, ['Ayşe Hoca bakacak', 'Hoca kararı', 'hocaya sorulacak', "Murat Hoca'ya gönderilecek"]),
  [false, true, true, false]));
console.log(`yolda testi: ${n}/${n} geçti`);
