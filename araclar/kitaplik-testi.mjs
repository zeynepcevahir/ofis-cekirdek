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

let gecti = 0, kaldi = 0;
const t = (ad, v) => { v ? gecti++ : kaldi++; console.log(v ? 'GEÇTİ' : 'KALDI', ad); };

const betik = `const k = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'kitaplik.mjs')).href)}); const v = k.kitaplikVerisi(); console.log(JSON.stringify({ u: v.uakToplam, y: v.yayinlar }));`;
// Her durum ayrı süreçte (modülün önbelleği dosya zamanına bakar; aynı milisaniyede yazılan iki dosya karışmasın)
function hesapla(esleme) {
  const adlar = Object.keys(esleme.yayinlar ?? {});
  fs.writeFileSync(path.join(SITE, 'yayinlar.bib'), adlar.map(ad => `@book{${ad}, title={${ad}}, year={2025}}`).join('\n'));
  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'r' }], ...esleme }));
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik],
    { encoding: 'utf8', env: { ...process.env, OFIS_SITE: SITE, OFIS_KITAPLIK: ESL, OFIS_KISI: path.join(GECICI, 'yok.json') }, stdio: ['ignore', 'pipe', 'ignore'] }).trim());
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
  } else console.log('ATLANDI gerçek kitaplık (yayinlar.bib ya da kayıt yok)');
}

console.log(`\n${gecti} geçti, ${kaldi} kaldı`);
process.exitCode = kaldi ? 1 : 0;
