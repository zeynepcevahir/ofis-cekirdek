// Ofis · kitaplık ve ÜAK puan hesabının testleri (ikinci hakem raporu Y3; gerçek dosyalara yazmaz, geçici kopyada çalışır).
// Kullanım: node araclar/kitaplik-testi.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KAYNAK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GECICI = fs.mkdtempSync(path.join(os.tmpdir(), 'ofis-kitaplik-'));
process.on('exit', () => { try { fs.rmSync(GECICI, { recursive: true, force: true }); } catch {} });
const KOK = path.join(GECICI, 'Ofis');
fs.mkdirSync(KOK);
for (const f of ['kitaplik.mjs', 'kisi.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(KOK, f));
const SITE = path.join(GECICI, 'site');
fs.mkdirSync(path.join(SITE, 'images', 'kapak'), { recursive: true });
const ESL = path.join(GECICI, 'kitaplik.json');
const DOC = path.join(GECICI, 'docentlik.json'); // her durumda yazılır ya da silinir

let gecti = 0, kaldi = 0;
const t = (ad, v) => { v ? gecti++ : kaldi++; console.log(v ? 'GEÇTİ' : 'KALDI', ad); };

const betik = `const k = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'kitaplik.mjs')).href)}); const v = k.kitaplikVerisi(); console.log(JSON.stringify({ u: v.uakToplam, y: v.yayinlar, d: v.docentlik ?? null, h: v.hata ?? null }));`;
// Her durum ayrı süreçte (modülün önbelleği dosya zamanına bakar; aynı milisaniyede yazılan iki dosya karışmasın)
// docentlik: nesne → JSON olarak yazılır; metin → olduğu gibi (bozuk dosya denemesi); undefined → dosya yok
function hesapla(esleme, docentlik) {
  const adlar = Object.keys(esleme.yayinlar ?? {});
  fs.writeFileSync(path.join(SITE, 'yayinlar.bib'), adlar.map(ad => `@book{${ad}, title={${ad}}, year={2025}}`).join('\n'));
  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'r' }], ...esleme }));
  if (docentlik === undefined) fs.rmSync(DOC, { force: true });
  else fs.writeFileSync(DOC, typeof docentlik === 'string' ? docentlik : JSON.stringify(docentlik));
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik],
    { encoding: 'utf8', env: { ...process.env, OFIS_SITE: SITE, OFIS_KITAPLIK: ESL, OFIS_DOCENTLIK: DOC, OFIS_KISI: path.join(GECICI, 'yok.json') }, stdio: ['ignore', 'pipe', 'ignore'] }).trim());
}
const kalemBul = (u, anahtar) => u?.maddeler.flatMap(m => m.kalemler).find(k => k.anahtarlar.includes(anahtar));

// 1. Temkinli tek kayıt: puanı bekleyene geçer, nedeni kalemde
{
  const { u } = hesapla({ yayinlar: {
    e1: { raf: 'r', donem: 'sonra', temkinli: 'Alan editörlüğü sayılmayabilir.', uak: { madde: '12-c', puan: 1 } },
    e2: { raf: 'r', donem: 'sonra', uak: { madde: '12-c', puan: 1 } } },
    uakKurallari: { sinirlar: [{ ad: 'Madde 12 toplamı', onEk: '12', enCok: 4 }] } });
  const k = kalemBul(u, 'e1');
  t('temkinli tek kayıt → puan 0, 1 puan bekliyor, nedeni kalemde', k?.puan === 0 && k.bekleyen === 1 && k.temkinli === 'Alan editörlüğü sayılmayabilir.' && k.not.includes('Kabul edilirse 1 puan'));
  t('temkinli kayıt toplama ve doktora sonrasına girmez; öteki kayıt girer', u?.toplam === 1 && u.sonrasi === 1 && u.bekleyenPuan === 1);
}
// 2. Temkinli ve doğrulanmamış birlikte: bekleyen bir kez sayılır
{
  const { u } = hesapla({ yayinlar: { e1: { raf: 'r', dogrulanmadi: true, temkinli: 'Belirsiz.', uak: { madde: '12-c', puan: 2 } } } });
  t('temkinli + doğrulanmamış → bekleyen bir kez (2)', u?.bekleyenPuan === 2 && kalemBul(u, 'e1')?.temkinli === 'Belirsiz.');
}
// 3. Ortak yazarlık: yalnız yazarSayisi verilen kayıtta bölünür
{
  const { u, y } = hesapla({ yayinlar: {
    m1: { raf: 'r', yazarSayisi: 2, uak: { madde: '4-c', puan: 5 } },
    m2: { raf: 'r', uak: { madde: '4-c', puan: 5 } },
    m3: { raf: 'r', yazarSayisi: 3, uak: { madde: '4-c', puan: 10 } } } });
  const m1 = y.find(x => x.anahtar === 'm1'), m2 = y.find(x => x.anahtar === 'm2');
  t('yazarSayisi 2 → 5 puan 2,5 olur; notunda yazar', m1?.uak.puan === 2.5 && m1.uak.hamPuan === 5 && m1.uak.not.includes('2 yazar arasında bölündü'));
  t('yazarSayisi yoksa puan bölünmez (çift bölme yok)', m2?.uak.puan === 5 && m2.uak.hamPuan === undefined);
  t('bölünmüş puan toplama yuvarlanmış girer (2,5 + 5 + 3,33)', u?.toplam === 10.83 && kalemBul(u, 'm3')?.yazarSayisi === 3);
}
// 4. Geçersiz yazarSayisi (1, kesirli, metin) yok sayılır
{
  const { y } = hesapla({ yayinlar: { a: { raf: 'r', yazarSayisi: 1, uak: { madde: '4-c', puan: 4 } }, b: { raf: 'r', yazarSayisi: 2.5, uak: { madde: '4-c', puan: 4 } }, c: { raf: 'r', yazarSayisi: '2', uak: { madde: '4-c', puan: 4 } } } });
  t('geçersiz yazarSayisi yok sayılır', y.every(x => x.uak.puan === 4));
}
// 5. Toplantı maddeleri kurallardan
{
  const bildiri = { raf: 'r', toplanti: 'sempozyum', donem: 'sonra', uak: { madde: '8-b', puan: 3 } };
  const varsayilan = hesapla({ yayinlar: { b1: bildiri, b2: bildiri } }).u;
  t('toplantiMaddeleri yoksa varsayılan (8-b dahil): aynı toplantıdan bir çalışma', varsayilan?.toplam === 3 && varsayilan.kural.toplantiMaddeleri.includes('8-b'));
  const ozel = hesapla({ yayinlar: { b1: bildiri, b2: bildiri }, uakKurallari: { toplantiMaddeleri: ['8-a'] } }).u;
  t('toplantiMaddeleri ["8-a"] → 8-b bildirileri ikisi de sayılır', ozel?.toplam === 6);
  const bozuk = hesapla({ yayinlar: { b1: bildiri }, uakKurallari: { toplantiMaddeleri: '8-b' } }).u;
  t('toplantiMaddeleri dizi değilse kurallar geçersiz (toplam yok)', bozuk === null);
}
// 6. Doktora sonrası eşiği ve hariç madde kurallardan
{
  const yayinlar = { t1: { raf: 'r', donem: 'sonra', uak: { madde: '3-d', puan: 5 } }, s1: { raf: 'r', donem: 'sonra', uak: { madde: '8-b', puan: 3 } } };
  const v = hesapla({ yayinlar }).u;
  t('varsayılan: eşik 90, madde 3 hariç', v?.kural.doktoraSonrasiEsik === 90 && v.kural.doktoraSonrasiHaricMadde === '3' && v.sonrasi === 3);
  const o = hesapla({ yayinlar, uakKurallari: { doktoraSonrasiEsik: 60, doktoraSonrasiHaricMadde: '8' } }).u;
  t('kurallarda eşik 60, hariç madde 8 → madde 3 sayılır, 8 sayılmaz', o?.kural.doktoraSonrasiEsik === 60 && o.sonrasi === 5);
  const h = hesapla({ yayinlar, uakKurallari: { doktoraSonrasiHaricMadde: null } }).u;
  t('hariç madde null → hiçbir madde dışarıda kalmaz', h?.sonrasi === 8 && h.kural.doktoraSonrasiHaricMadde === null);
}
// 7. Kaynak, yürürlük ve son denetim alanları; kesin puan koşulluyu dışarıda bırakır
{
  const u = hesapla({ yayinlar: { s1: { raf: 'r', uak: { madde: '8-b', puan: 3 } }, d: { raf: 'r', uak: { madde: '3-d', puan: 5 } } },
    uakKurallari: { kaynak: 'ÜAK Tablo 6', yururluk: '28.02.2025', sonDenetim: '29.11.2026', kosullu: { '8-b': 'koşul' } } }).u;
  t('kaynak, yürürlük, son denetim kurallardan gelir', u?.kural.kaynak === 'ÜAK Tablo 6' && u.kural.yururluk === '28.02.2025' && u.kural.sonDenetim === '29.11.2026');
  t('kesin = toplam − koşullu (8 − 3 = 5)', u?.toplam === 8 && u.kosulluPuan === 3 && u.kesin === 5);
  const bos = hesapla({ yayinlar: { d: { raf: 'r', uak: { madde: '3-d', puan: 5 } } } }).u;
  t('kaynak alanı yoksa null (arayüz satırı göstermez)', bos?.kural.kaynak === null && bos.kural.yururluk === null);
}
// 8. Gerçek kitaplık (varsa): kişisel veriye bağlı sayılar teste yazılmaz; yalnız biçim denetlenir
{
  const gercek = path.join(KAYNAK, 'kitaplik.json');
  let v = null;
  try {
    const b = `const k = await import(${JSON.stringify(pathToFileURL(path.join(KAYNAK, 'kitaplik.mjs')).href)}); console.log(JSON.stringify(k.kitaplikVerisi()));`;
    v = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', b], { encoding: 'utf8', env: { ...process.env, OFIS_KITAPLIK: gercek }, stdio: ['ignore', 'pipe', 'ignore'] }).trim());
  } catch {}
  if (v?.bibVar && v.uakToplam) {
    const u = v.uakToplam;
    t('gerçek kitaplık: toplam = kesin + koşullu, sayılar sonlu', [u.toplam, u.sonrasi, u.bekleyenPuan, u.kosulluPuan].every(Number.isFinite) && u.kesin === u.toplam - u.kosulluPuan);
    t('gerçek kitaplık: doktora sonrası toplamı aşmaz', u.sonrasi <= u.toplam);
    if (u.yayin && u.yayinDisi) t('gerçek kitaplık: yayın + yayın dışı = toplam', Math.abs(u.yayin.toplam + u.yayinDisi.toplam - u.toplam) < 0.01 && Math.abs(u.yayin.kesin + u.yayinDisi.kesin - u.kesin) < 0.01);
  } else console.log('ATLANDI gerçek kitaplık (yayinlar.bib ya da kayıt yok)');
}

// 9. Doçentlik takibi (docentlik.json; uydurma veri): yoksa eski davranış, kalemler yayınlarla aynı kurallarla katılır
{
  const yayinlar = { y1: { raf: 'r', donem: 'sonra', uak: { madde: '4-c', puan: 10 } } };
  const kurallar = { sinirlar: [{ ad: 'Madde 5 toplamı', onEk: '5', enCok: 10 }, { ad: 'Madde 9 toplamı', onEk: '9', enCok: 6 }] };
  const yok = hesapla({ yayinlar, uakKurallari: kurallar });
  t('docentlik.json yoksa eski davranış (yalnız yayınlar, docentlik alanı yok)', yok.u?.toplam === 10 && yok.u.kesin === 10 && yok.d === null && yok.h === null && yok.u.yayinDisi.toplam === 0);
  const kalem = (madde, puan, ek = {}) => ({ ad: `Deneme ${madde}`, madde, puan, donem: 'sonra', kosul: null, temkinli: null, dogrulanmadi: false, not: null, ...ek });
  const doc = { guncellendi: '2030-01-01', kaynak: 'deneme', kalemler: [kalem('5-a', 8), kalem('5-b', 7), kalem('9-a', 2)],
    kosullar: [{ ad: 'Koşul A', durum: 'tamam', detay: 'x' }, { ad: 'Koşul B', durum: 'eksik' }, { ad: 'Koşul C', durum: 'bilinmiyor' }],
    ozet: { temkinli: 1, temkinliSonrasi: 2, genis: 3, genisSonrasi: 4 } };
  const v = hesapla({ yayinlar, uakKurallari: kurallar }, doc);
  const m5 = v.u?.maddeler.find(m => m.madde === '5');
  t('yayın dışı kalemler madde tavanıyla katılır (8 + 7 → 10)', m5?.ham === 15 && m5.sayilan === 10 && m5.sinir === 10 && v.u.notlar.some(n => n.includes('Madde 5 toplamı')));
  t('yayın ve yayın dışı alt toplamları ayrı (10 + 12 = 22)', v.u?.toplam === 22 && v.u.yayin.kesin === 10 && v.u.yayinDisi.kesin === 12 && v.u.sonrasi === 22);
  t('koşullar ve özet yanıta geçer (bilinmeyen durum → belirsiz)', v.d?.guncellendi === '2030-01-01' && v.d.kosullar.map(k => k.durum).join() === 'tamam,eksik,belirsiz' && v.d.ozet.temkinli === 1 && v.d.hata === null);
  // donem=once doktora sonrasına girmez; temkinli sayı/metin ve doğrulanmamış kalem bekleyene geçer; koşullu kalem kesine girmez
  const d2 = { kalemler: [kalem('5-a', 3, { donem: 'once' }), kalem('7-c', 5, { temkinli: 0, kosul: 'Belge gelirse' }), kalem('7-c', 4, { temkinli: 1 }),
    kalem('7-a', 6, { temkinli: 'Sayılması belirsiz.' }), kalem('7-b', 2, { dogrulanmadi: true, temkinli: 2 }), kalem('9-a', 2, { kosul: 'Ek sayılırsa' })] };
  const w = hesapla({ yayinlar: {}, uakKurallari: kurallar }, d2).u;
  t('donem=once toplama girer, doktora sonrasına girmez', w?.toplam === 6 && w.sonrasi === 3);
  t('temkinli 0 + koşul → bekleyen, koşullu değil; temkinli 1 → 1 sayılır, 3 bekler', w?.yayinDisi.bekleyenPuan === 5 + 3 + 6 + 2 && w.kosulluPuan === 2 && w.kesin === 4);
  t('temkinli metin ve doğrulanmamış kalem → puanın tamamı bekler', w?.maddeler.find(m => m.madde === '7')?.sayilan === 1);
  // Bozuk dosya Kitaplık'ı düşürmez
  const b = hesapla({ yayinlar }, '{ bozuk json');
  t('bozuk docentlik.json → yayınlar sayılır, hata docentlik alanında', b.u?.toplam === 10 && b.y.length === 1 && b.h === null && /bozuk/.test(b.d?.hata ?? '') && b.d.kosullar.length === 0);
  const g = hesapla({ yayinlar }, { kalemler: [kalem('5-a', 2), { ad: 'maddesiz', puan: 3 }, kalem('5-b', -1)], kosullar: 'yok' });
  t('geçersiz kalemler atlanır, geçerli olan sayılır', g.u?.toplam === 12 && /2 kalem geçersiz/.test(g.d?.hata ?? '') && g.d.kosullar.length === 0);
}

console.log(`\n${gecti} geçti, ${kaldi} kaldı`);
process.exitCode = kaldi ? 1 : 0;
