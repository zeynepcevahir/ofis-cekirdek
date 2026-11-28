// Proje ağacını başka bir sayfaya (ör. bir projenin claude.ai takip panosu) gömülecek, kendi kendine yeten bir parçaya çevirir:
// küçük ağaç resmi (SVG, stiller içinde) + tıklayınca tam ekran büyüyen görünüm. Ofis'in kendi çizimi (arayuz/agac.js) kullanılır,
// veri çalışan Ofis'ten (localhost:3737/veri.json) alınır. Ağaç dosyası (agac/<oda>.md) değişince yeniden koşulur.
//
//   node araclar/proje-agaci-svg.mjs --oda "Tez"                 → parçayı ekrana yazar
//   node araclar/proje-agaci-svg.mjs --oda "Tez" --cikti x.html  → dosyaya yazar
//   node araclar/proje-agaci-svg.mjs --oda "Tez" --yaz <sayfa.html>
//        → sayfadaki <!-- OFIS-PROJE-AGACI:BAS --> … <!-- OFIS-PROJE-AGACI:SON --> arasını yeniler; işaret yoksa
//          ilk "<h2>Bölümler</h2>" satırının hemen altına ekler (o da yoksa hata verir, sayfaya dokunmaz).
//   --p <n>: odada birden çok proje varsa sıra (0'dan).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const odaAdi = arg('--oda'); const pi = Number(arg('--p') ?? 0) || 0;
if (!odaAdi) { console.error('Kullanım: --oda "<oda adı ya da kimliği>" [--p 0] [--cikti dosya] [--yaz sayfa.html]'); process.exit(2); }

let veri;
try {
  let ayar = {}; try { ayar = JSON.parse(fs.readFileSync(path.join(KOK, 'ayarlar.json'), 'utf8')); } catch {}
  const port = ayar.port ?? 3737;
  veri = await (await fetch(`http://localhost:${port}/veri.json`)).json();
} catch (h) { console.error('Ofis çalışmıyor (localhost:3737); önce Ofis\'i aç.', h.message); process.exit(1); }
const kucuk = s => String(s).toLocaleLowerCase('tr');
const oda = veri.odalar.find(o => o.id === odaAdi) ?? veri.odalar.find(o => kucuk(o.ad).includes(kucuk(odaAdi)));
if (!oda) { console.error(`Oda bulunamadı: ${odaAdi}`); process.exit(1); }
const proje = oda.projeAgaclari?.[pi];
if (!proje) { console.error(`${oda.ad}: proje ağacı yok (agac/ dosyası okunmadı) ya da --p ${pi} yok.`); process.exit(1); }

// agac.js tarayıcı için yazıldı; burada sahte bir pencereyle koşulur (yalnız çizim; olay dinleyicileri boşa düşer).
const kacis = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bos = () => {};
const sahteOge = { textContent: '', classList: { add: bos, remove: bos, contains: () => false }, addEventListener: bos, focus: bos };
const kap = { innerHTML: '', querySelector: () => sahteOge, querySelectorAll: () => [] };
const ortam = {
  kacis, veri, katRengi: () => '#d9a520', siraSende: () => false, sonTarihGunu: () => null, yaklasanMi: () => false,
  onceMetni: () => '', goreli: () => '', senZamani: () => null,
  location: { search: '' }, URLSearchParams, Date, Math, JSON, Object, String, Number, Array, Map, Set,
  document: { body: { classList: { contains: () => false, add: bos, remove: bos }, dataset: {} }, getElementById: () => null,
    addEventListener: bos, querySelector: () => null, documentElement: { requestFullscreen: async () => {} } },
  console,
};
ortam.window = ortam;
vm.createContext(ortam);
vm.runInContext(fs.readFileSync(path.join(KOK, 'arayuz', 'agac.js'), 'utf8'), ortam);
ortam.projeAgaciCiz(oda, pi, kap);

let svg = kap.innerHTML.match(/<svg class="agac-svg"[\s\S]*?<\/svg>/)?.[0];
if (!svg) { console.error('Çizim üretilemedi.'); process.exit(1); }
// Gömülü sayfada: klavye odağı ve tıklama yok; her dalın önizlemesi fareyle görünen ipucu (<title>) olur.
// Öznitelikler sıradan bağımsız okunur (araya yeni öznitelik eklenince bozulmasın)
svg = svg.replace(/<g class="dal([^"]*)"([^>]*)>/g, (_, s, oz) => {
  const oniz = oz.match(/data-onizleme="([^"]*)"/)?.[1];
  return `<g class="dal${s}">${oniz ? `<title>${oniz}</title>` : ''}`;
})
  .replace(' style="max-height:none"', '')
  .replace(/agac-etiket-/g, `pa-${oda.id.replace(/[^a-z0-9]/gi, '').slice(-8)}-${pi}-`) // aynı sayfada iki ağaç olursa kimlikler çakışmasın
  .replace('class="agac-svg"', 'class="ofis-pa-svg"');

const n = proje.bolumler.length;
const alt = proje.bolumler.reduce((t, b) => t + b.alt.length, 0);
const EV = ['filiz', 'yaprak', 'cicek', 'meyve', 'olgun'];
const ileri = proje.bolumler.filter(b => EV.indexOf(b.evre) >= 3).length;
const sayim = EV.map(e => [e, proje.bolumler.filter(b => b.evre === e).length]).filter(([, k]) => k).reverse().map(([e, k]) => `${k} ${e === 'cicek' ? 'çiçek' : e}`).join(' · ');
const tarih = oda.projeAgaciGuncellendi ? new Date(oda.projeAgaciGuncellendi).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

// Stiller: Ofis'in ağaç stilleri, .ofis-pa altına kapatılmış (sayfanın kendi stilleriyle karışmasın). Renkler sabit:
// ağaç kendi açık zemininde durur, sayfa koyu kipte olsa da okunur.
const CSS = `
.ofis-pa{margin:6px 0 10px;width:300px;max-width:100%;box-sizing:border-box;float:right;margin-left:18px;justify-self:end;background:linear-gradient(#eef3f6,#f7f4ec 70%);border:1px solid #e2dccf;border-radius:12px;padding:6px 8px 8px;color:#2b2a26}
@media (max-width:700px){.ofis-pa{float:none;margin-left:0;max-width:none}}
.ofis-pa-kucuk{display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in}
.ofis-pa-kucuk:focus-visible{outline:3px solid #1f4f7a;outline-offset:2px;border-radius:8px}
.ofis-pa figcaption{font:12.5px/1.45 "Segoe UI",system-ui,sans-serif;color:#5b564c;margin-top:4px}
.ofis-pa figcaption b{color:#2b2a26}
.ofis-pa-svg{display:block;width:100%;height:auto}
.ofis-pa-buyuk{box-sizing:border-box;width:100%;height:100%;max-width:none;max-height:none;margin:0;overflow:auto;padding:10px 14px;border:0;background:linear-gradient(#eef3f6,#f7f4ec 70%);color:#2b2a26}
.ofis-pa-buyuk::backdrop{background:rgba(20,20,20,.5)}
.ofis-pa-buyuk .ofis-pa-svg{height:calc(100vh - 70px);width:100%}
.ofis-pa-buyuk header{display:flex;justify-content:space-between;align-items:center;font:600 15px "Segoe UI",system-ui,sans-serif;gap:10px}
.ofis-pa-buyuk header small{font-weight:400;color:#5b564c}
.ofis-pa-buyuk header span{flex:1 1 auto;min-width:0;padding-right:48px}
.ofis-pa-kapat{position:absolute;top:8px;right:12px;z-index:2;font:22px/1 sans-serif;width:36px;height:36px;border-radius:8px;border:1px solid #cfc6b5;background:#fff;cursor:pointer;color:#2b2a26}
.ofis-pa .agac-toprak{fill:#d9ccb4}.ofis-pa .agac-govde{fill:#7a5b3e}
.ofis-pa .agac-kok{fill:none;stroke:#7a5b3e;stroke-width:7;stroke-linecap:round}.ofis-pa .agac-kol{fill:none;stroke:#7a5b3e;stroke-width:9;stroke-linecap:round}
.ofis-pa .dal-govde{fill:none;stroke:#7a5b3e;stroke-linecap:round}.ofis-pa .dal-govde.soluk{stroke:#8f7a63}.ofis-pa .dal-govde.uykuda{stroke:#7b756b}
.ofis-pa .dal-alan{fill:none;stroke:transparent;stroke-width:34;stroke-linecap:round;pointer-events:stroke}.ofis-pa .dal-odak{fill:none;stroke:none}
.ofis-pa .ince-dal .dal-alan{stroke-width:10px}.ofis-pa .dal-alan-uc{fill:transparent;pointer-events:all}.ofis-pa .ince-dal>:not(.dal-alan):not(.dal-alan-uc):not(title){pointer-events:none}
.ofis-pa .dal:hover .dal-govde{stroke:#5a3f27}
.ofis-pa .tomurcuk{fill:#9dc183;stroke:#5f7f48;stroke-width:1.2}.ofis-pa .tomurcuk.uykuda{fill:#c9c2b6;stroke:#7b756b}
.ofis-pa .cicek circle{fill:#f4c6d7;stroke:#c0577f;stroke-width:1}.ofis-pa .cicek .cicek-orta{fill:#7a2e4a;stroke:none}
.ofis-pa .meyve circle{fill:#d9603a;stroke:#8f3a1c;stroke-width:1.2}.ofis-pa .meyve .meyve-yaprak{fill:#3f8a3d}
.ofis-pa .meyve.olgun circle{fill:#f2c12e;stroke:#9a6c00;stroke-width:2}.ofis-pa .meyve .parilti{fill:#fff8d6}
.ofis-pa .cicek.uykuda circle,.ofis-pa .meyve.uykuda circle{fill:#d6d0c6;stroke:#8f887c}
.ofis-pa .sap{stroke:#7a5b3e;stroke-width:1}
.ofis-pa .dal-ad{font:600 15px "Segoe UI",sans-serif;fill:#2e2a24;paint-order:stroke;stroke:rgba(247,244,236,.9);stroke-width:4px;stroke-linejoin:round}
.ofis-pa .dal-ad.uykuda{fill:#5e574c;font-weight:500}
.ofis-pa .ince-ad{font:11.5px "Segoe UI",sans-serif;fill:#2b2a26;paint-order:stroke;stroke:#f7f4ec;stroke-width:3px;pointer-events:none}
.ofis-pa .dal-proje,.ofis-pa .dal-tarih,.ofis-pa .dal-yildiz{fill:#6b5a2e}`.trim();

// Büyütme: küçük resme tıklayınca (ya da Enter) aynı ağaç tam ekran bir pencerede açılır; Esc ya da × kapatır.
// Büyük görünümde dalın üstüne gelince tam adı ve evresi ipucu olarak çıkar.
const JS = `(()=>{const f=document.currentScript.closest('.ofis-pa');if(!f)return;const d=f.querySelector('dialog'),k=f.querySelector('.ofis-pa-kucuk');
k.addEventListener('click',()=>{const yer=d.querySelector('.ofis-pa-yer');if(!yer.firstChild)yer.appendChild(k.querySelector('svg').cloneNode(true));d.showModal();});
d.querySelector('.ofis-pa-kapat').addEventListener('click',()=>d.close());d.addEventListener('click',e=>{if(e.target===d)d.close();});})();`;

const ozet = `<b>${kacis(proje.ad)}</b> · ${n} bölüm${alt ? `, ${alt} alt başlık` : ''} · ${sayim ? `<b>${sayim}</b>` : ''}${ileri ? ` (${ileri} bölüm meyve ve üstünde)` : ''}${tarih ? ` · liste ${tarih}` : ''}`;
const parca = `<!-- OFIS-PROJE-AGACI:BAS — Ofis'ten üretilir (node araclar/proje-agaci-svg.mjs --oda "${kacis(oda.ad)}" --yaz …); elle düzenleme, liste değişince yeniden üret -->
<figure class="ofis-pa" aria-label="${kacis(proje.ad)} proje ağacı">
<style>${CSS}</style>
<button type="button" class="ofis-pa-kucuk" aria-label="Proje ağacını büyüt: ${kacis(proje.ad)}" title="Tıkla: büyüt">${svg}</button>
<figcaption>${ozet}. Dallar bölümler (1. bölüm en altta), ince dallar alt başlıklar. <b>Tıkla, büyüsün.</b></figcaption>
<dialog class="ofis-pa-buyuk" aria-label="${kacis(proje.ad)} proje ağacı (büyük)"><header><span>${kacis(proje.ad)} · proje ağacı <small>${ozet.replace(/<\/?b>/g, '')}. Dalın üstüne gel: ad ve evre.</small></span><button type="button" class="ofis-pa-kapat" aria-label="Kapat">×</button></header><div class="ofis-pa-yer"></div></dialog>
<script>${JS}</script>
</figure>
<!-- OFIS-PROJE-AGACI:SON -->`;

const yaz = arg('--yaz'), cikti = arg('--cikti');
if (yaz) {
  const html = fs.readFileSync(yaz, 'utf8');
  const bas = html.indexOf('<!-- OFIS-PROJE-AGACI:BAS'), son = html.indexOf('<!-- OFIS-PROJE-AGACI:SON -->');
  let yeni;
  if (bas >= 0 && son > bas) yeni = html.slice(0, bas) + parca + html.slice(son + '<!-- OFIS-PROJE-AGACI:SON -->'.length);
  else {
    const m = html.match(/<h2>\s*Bölümler\s*<\/h2>/);
    if (!m) { console.error('Sayfada işaret de "<h2>Bölümler</h2>" de yok; dokunulmadı.'); process.exit(1); }
    const i = m.index + m[0].length;
    yeni = html.slice(0, i) + '\n' + parca + html.slice(i);
  }
  fs.writeFileSync(yaz, yeni);
  console.log(`Yazıldı: ${yaz} (${Math.round(parca.length / 1024)} KB parça; ${n} bölüm, ${alt} alt başlık)`);
} else if (cikti) { fs.writeFileSync(cikti, parca); console.log(`Yazıldı: ${cikti} (${Math.round(parca.length / 1024)} KB)`); }
else process.stdout.write(parca);
