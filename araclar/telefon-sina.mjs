// Telefon sayfasını yayımlamadan önce sınar: telefon/index.html içindeki betiği sahte bir DOM ile telefon/veri.json üzerinde
// çalıştırır. Sözdizimi ya da çizim hatası varsa çıkış kodu 1 olur (yayımlama yapılmaz).
// Kullanım: node araclar/telefon-sina.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(KOK, 'telefon', 'index.html'), 'utf8');
const betik = html.match(/<script>([\s\S]*)<\/script>/)?.[1];
if (!betik) { console.error('Sayfada betik bulunamadı.'); process.exit(1); }
const veri = JSON.parse(fs.readFileSync(path.join(KOK, 'telefon', 'veri.json'), 'utf8'));

const ogeler = {};
globalThis.document = { querySelector: s => (ogeler[s] ??= { innerHTML: '', textContent: '', hidden: false, classList: { toggle() {} } }) };
globalThis.fetch = () => new Promise(() => {}); // sayfanın kendi yüklemesi beklemede kalır; çizimi biz çağırırız
try {
  const ciz = new Function(`${betik}\nreturn ciz;`)();
  ciz(veri);
} catch (h) { console.error('HATA:', h.message); process.exit(1); }
const bos = ['#serit', '#sira', '#katlar', ...(veri.agac?.length ? ['#agac'] : [])].filter(s => !ogeler[s]?.innerHTML);
if (veri.agac?.length && ogeler['#agac-bolum']?.hidden !== false) { console.error('Akademik ağaç bölümü gizli kaldı.'); process.exit(1); }
if (bos.length) { console.error('Boş kalan bölüm:', bos.join(', ')); process.exit(1); }
console.log(`Tamam: ${veri.sira.length} soru, ${veri.odalar.length} oda çizildi.`);

// Uç durumlar (gerçek veride olmayabilecek dallar da çalışsın): dolu odak, boş sıra, kota yok, eski/bozuk tarih.
const uc = structuredClone(veri);
uc.sira = []; uc.belki = 2; uc.kota = null; uc.olusturuldu = 'bozuk';
// ağaçta uykuda dal ve hiç etkinliği olmayan oda (sonEtkinlik: 0)
if (uc.agac?.[0]) uc.agac[0].uykuda = true;
if (uc.odalar[1]) { uc.odalar[1].sonEtkinlik = 0; uc.odalar[1].sonSenden = null; }
if (uc.odalar[0]) { uc.odalar[0].odak = true; uc.odalar[0].sonTarih = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10); }
for (const k of Object.keys(ogeler)) delete ogeler[k];
try { new Function(`${betik}\nreturn ciz;`)()(uc); }
catch (h) { console.error('HATA (uç durum):', h.message); process.exit(1); }
const metin = Object.values(ogeler).map(o => `${o.innerHTML} ${o.textContent}`).join(' ');
if (/NaN|undefined|Invalid Date/.test(metin)) { console.error('Uç durumda bozuk metin:', metin.match(/.{0,40}(NaN|undefined|Invalid Date).{0,40}/)[0]); process.exit(1); }
if (ogeler['#odak-bolum']?.hidden !== false) { console.error('Odak bölümü uç durumda görünmedi.'); process.exit(1); }
console.log('Tamam: uç durumlar (odak, boş sıra, kota yok, bozuk tarih, uykuda dal, sonEtkinlik 0).');
