// Danışmanlık izi ve "Bugün 3 iş" testleri (gerçek dosyalara dokunmaz; uydurma adlar). Kullanım: node araclar/gunluk-testi.mjs
import assert from 'node:assert/strict';
import { temasOku, temasTopla, bugunAdaylari } from '../gunluk.mjs';
import { takvimTopla } from '../takvim.mjs';
let n = 0; const bekleyen = []; const t = (ad, f) => { const r = f(); if (r?.then) bekleyen.push(r.then(() => n++)); else n++; };
const simdi = new Date(2026, 10, 30, 12).getTime();
const oda = (id, alanlar, isler = []) => ({ id, ad: `Oda ${id}`, kat: '02', durum: { alanlar, isler } });

t('temas: not ve tarih', () => { const [k] = temasOku({ 'son temas · Ayşe': '2026-11-19 · WhatsApp, taslak geldi' }, simdi); assert.equal(k.sonTemas, '2026-11-19'); assert.equal(k.not, 'WhatsApp, taslak geldi'); });
t('temas: noktalı ve ay adlı tarih', () => { const [k] = temasOku({ 'son temas': '25.11.2026', 'sonraki görüşme': '5 Aralık' }, simdi); assert.equal(k.ad, ''); assert.equal(k.sonTemas, '2026-11-25'); assert.equal(k.sonraki, '2026-12-05'); });
t('temas: durumlar', () => {
  const l = temasTopla([oda('a', { 'son temas · A': '2026-11-10', 'son temas · B': '2026-11-25', 'sonraki görüşme · B': '2026-12-05',
    'son temas · C': '2026-11-15', 'sonraki görüşme · C': '2026-11-20', 'son temas · D': '2026-11-29', 'son temas · E': 'bilmiyorum', 'son temas · F': '2026-11-16' })], simdi);
  const d = Object.fromEntries(l.map(x => [x.ad, x.durum]));
  assert.deepEqual(d, { A: 'sessiz', B: 'planli', C: 'gecti', D: 'tamam', E: 'bilinmiyor', F: 'sessiz' });
  assert.equal(l[0].ad, 'C'); // görüşmesi geçen önce
  assert.equal(l.find(x => x.ad === 'F').sessizGun, 14);
});
t('temas: 13 gün tamam, görüşmeden sonra temas tamam', () => {
  const l = temasTopla([oda('a', { 'son temas · A': '2026-11-17', 'son temas · B': '2026-11-22', 'sonraki görüşme · B': '2026-11-20' })], simdi);
  assert.deepEqual(l.map(x => x.durum), ['tamam', 'tamam']);
});
t('temas: durum dosyası yok', () => assert.deepEqual(temasTopla([{ id: 'x', durum: null }], simdi), []));
t('takvim: sonraki görüşme kesin kayıt', () => {
  const k = takvimTopla([oda('a', { 'sonraki görüşme · A': '2026-12-02' })], 'yok.md', simdi);
  assert.deepEqual(k.map(x => [x.tarih, x.metin, x.kaynak]), [['2026-12-02', 'Görüşme · A', 'is']]);
});

const v = {
  odalar: [
    oda('t', { 'sıradaki': 'Teslim işi', 'son tarih': '2026-12-02' }),
    oda('k', {}, [{ bitti: false, metin: 'karar · 10 dk · Hangi dergi? · gönderim', karar: { soru: 'Hangi dergi?', engel: 'gönderim', dk: 10 } }, { bitti: false, metin: 'karar · Başka', karar: { soru: 'Başka', engel: null, dk: null } }]),
    oda('s', {}, [{ bitti: false, metin: 'Hoca okuyacak', seniBekler: true }]),
    { ...oda('d', { 'sıradaki': 'Dünkü iş' }), sonSendenKesin: true, sonSenden: simdi - 20 * 3600e3 },
    { ...oda('g', { 'sıradaki': 'Gizli' }), gizli: true },
    oda('o', { 'sıradaki': 'Odak işi' }),
  ],
  takvim: [{ tarih: '2026-11-30', bitis: null, metin: 'Bugünkü toplantı', kaynak: 'takvim', oda: null }, { tarih: '2026-12-02', bitis: null, metin: 'Teslim işi', kaynak: 'sontarih', oda: 't' },
    { tarih: '2026-11-25', bitis: null, metin: 'Geciken ara teslim', kaynak: 'is', oda: 'o' }, { tarih: '2026-11-30', metin: 'tahmin', kaynak: 'tahmin', oda: 'o' }],
  yolda: [{ oda: 'k', ad: 'Makale', yer: 'Dergi', uyari: 'editöre yaz', sessiz: 90 }],
  temas: [{ oda: 's', ad: 'Ayşe', durum: 'sessiz', sessizGun: 20 }],
};
t('bugün: sıra ve çeşitlilik', () => {
  const l = bugunAdaylari(v, { odak: ['o'], simdi });
  assert.deepEqual(l.slice(0, 3).map(a => a.tur), ['bugun', 'geciken', 'teslim']);
  const turler = l.map(a => a.tur);
  assert.ok(turler.includes('karar') && turler.includes('yolda') && turler.includes('temas') && turler.includes('devam'));
  assert.ok(!l.some(a => a.metin === 'Gizli' || a.metin === 'tahmin'));
  assert.equal(l.filter(a => a.oda === 'k' && a.tur === 'karar').length, 1); // odada bir karar
  assert.match(l.find(a => a.tur === 'karar' && a.oda === 'k').metin, /Hangi dergi/);
  assert.ok(l.length <= 8 && new Set(l.map(a => a.anahtar)).size === l.length);
});
t('bugün: aynı odadan ikincisi arkaya', () => {
  const l = bugunAdaylari(v, { odak: ['o'], simdi });
  const ilkOdalar = l.slice(0, 5).map(a => a.oda).filter(Boolean);
  assert.equal(new Set(ilkOdalar).size, ilkOdalar.length);
});
t('bugün: boş veri', () => assert.deepEqual(bugunAdaylari({}, { simdi }), []));
t('bugün: anahtar kararlı', () => assert.deepEqual(bugunAdaylari(v, { simdi }).map(a => a.anahtar), bugunAdaylari(v, { simdi }).map(a => a.anahtar)));

// Codex denetimi (30.11) bulguları
t('ilk tarih konuma göre', () => assert.equal(temasOku({ 'son temas · A': '25 Kasım 2026 · eski kayıt 2026-01-01' }, simdi)[0].sonTemas, '2026-11-25'));
t('yılsız geçmiş temas geriye', () => { assert.equal(temasOku({ 'son temas · A': '1 Ocak' }, simdi)[0].sonTemas, '2026-01-01'); assert.equal(temasOku({ 'son temas · A': '30 Eylül' }, simdi)[0].sonTemas, '2026-09-30'); assert.equal(temasOku({ 'son temas · A': '29.11' }, simdi)[0].sonTemas, '2026-11-29'); });
t('görüşme yılsız ileriye', () => assert.equal(temasOku({ 'sonraki görüşme · A': '5 Ocak' }, simdi)[0].sonraki, '2027-01-05'));
t('ileri tarihli son temas: hatalı, tamam sayılmaz', () => { const [x] = temasTopla([oda('a', { 'son temas · A': '2026-12-20' })], simdi); assert.equal(x.hatali, true); assert.equal(x.durum, 'bilinmiyor'); assert.equal(x.sessizGun, null); });
t('bir alan geçerli biri bozuk: hatalı işareti', () => { const [x] = temasTopla([oda('a', { 'son temas · A': '2026-11-29', 'sonraki görüşme · A': 'yanlış' })], simdi); assert.equal(x.durum, 'tamam'); assert.equal(x.hatali, true); });
t('yapılmış görüşme takvime gecikmiş girmez', () => {
  const k = takvimTopla([oda('a', { 'sonraki görüşme · A': '2026-11-28', 'son temas · A': '2026-11-29' })], 'yok.md', simdi);
  assert.deepEqual(k, []);
  assert.equal(takvimTopla([oda('a', { 'sonraki görüşme · A': '2026-11-28', 'son temas · A': '2026-11-20' })], 'yok.md', simdi).length, 1);
});
t('çeşitlilik ilk üçte: aynı odadan ikinci iş arkada', () => {
  const tk = [['A1', 'a'], ['A2', 'a'], ['B', 'b'], ['C', 'c']].map(([m, o]) => ({ tarih: '2026-11-30', bitis: null, metin: m, kaynak: 'takvim', oda: o }));
  const l = bugunAdaylari({ odalar: ['a', 'b', 'c'].map(id => oda(id, {})), takvim: tk }, { simdi });
  assert.deepEqual(l.map(a => a.metin), ['A1', 'B', 'C', 'A2']);
});
t('anahtar çakışmaz (Aa/BB)', () => {
  const tk = ['Aa', 'BB'].map(m => ({ tarih: '2026-11-30', bitis: null, metin: m, kaynak: 'takvim', oda: null }));
  const l = bugunAdaylari({ odalar: [], takvim: tk }, { simdi });
  assert.notEqual(l[0].anahtar, l[1].anahtar);
});
t('dün takvim günüyle', () => {
  const dun23 = new Date(2026, 10, 29, 23).getTime(), bugun01 = new Date(2026, 10, 30, 1).getTime();
  const mk = s => ({ odalar: [{ ...oda('d', { 'sıradaki': 'İş' }), sonSendenKesin: true, sonSenden: s }] });
  assert.equal(bugunAdaylari(mk(dun23), { simdi: new Date(2026, 10, 30, 8).getTime() })[0]?.tur, 'devam');
  assert.deepEqual(bugunAdaylari(mk(bugun01), { simdi: new Date(2026, 10, 30, 18).getTime() }), []);
});
// Claude alt ajan denetimi (30.11) bulguları
t('aynı görüşme iki kez önerilmez', () => {
  const o = oda('a', { 'sonraki görüşme · Ayşe': '2026-11-25' });
  const v2 = { odalar: [o] }; v2.temas = temasTopla(v2.odalar, simdi); v2.takvim = takvimTopla(v2.odalar, 'yok.md', simdi);
  const l = bugunAdaylari(v2, { simdi });
  assert.deepEqual(l.map(a => a.tur), ['temas']);
});
t('takvim ve iz aynı tarihi okur (yılsız ve ileri temas)', () => {
  assert.equal(takvimTopla([oda('a', { 'son temas · C': '28 Ocak', 'sonraki görüşme · C': '2026-11-20' })], 'yok.md', simdi).length, 1);
  assert.equal(takvimTopla([oda('a', { 'son temas · D': '2026-12-10', 'sonraki görüşme · D': '2026-11-24' })], 'yok.md', simdi).length, 1);
});
t('yolda satırı takvim tahminine girmez', async () => {
  const { yoldaOku } = await import('../yolda.mjs');
  const m = 'yolda · hakemde · Dergi · gönderim 2026-09-01 · 5 Aralık Bildirisi';
  assert.deepEqual(takvimTopla([oda('a', {}, [{ bitti: false, metin: m, yolda: yoldaOku(m) }])], 'yok.md', simdi), []);
});
t('haftalık: yolda evresi değişince kapandı sayılmaz', async () => {
  const { ozetYaz } = await import('../haftalik.mjs');
  const eski = { gun: '2026-11-23', odalar: { a: { ad: 'A', acik: ['yolda · hakemde · Dergi · Makale'], biten: [] } } };
  const v3 = { olusturuldu: new Date(simdi).toISOString(), odalar: [{ id: 'a', ad: 'A', durum: { isler: [{ bitti: false, metin: 'yolda · düzeltme · Dergi · haber 2026-11-28 · Makale' }] } }] };
  const r = ozetYaz(v3, eski, simdi); assert.equal(r.biten, 0); assert.equal(r.yeni, 0);
});
await Promise.all(bekleyen);
console.log(`gunluk testi: ${n}/${n} geçti`);
