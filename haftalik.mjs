// Haftalık özet (30.11.2026): Cuma 16:00'dan sonra bir kez, bu haftanın kapanışını yazar. Token harcamaz.
// Nasıl: sunucu her gün bir kez odaların açık işlerinin anlık görüntüsünü alır (veri/is-anlik/YYYY-AA-GG.json, 60 gün).
// Cuma, 7 gün önceki (yoksa en eski) görüntüyle bugünü karşılaştırır:
//   biten  = o gün açık olup bugün [x] ya da dosyadan silinmiş işler,
//   yeni   = o gün olmayan açık işler,
//   karar kutusu sayısı, gelecek haftanın tarihleri (takvim), 7+ gündür dokunmadığın taçlı odalar.
// Çıktı: degerlendirme/hafta-YYYY-HH.md (+ Windows bildirimi). Elle: node haftalik.mjs --ozet
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunDizisi } from './takvim.mjs';
import { yoldaOku } from './yolda.mjs';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const GUN = 864e5;
// Yolda satırı evre ya da haber tarihi değiştikçe yeniden yazılır: çalışmanın adıyla karşılaştırılır ("kapandı" + "yeni" sayılmasın)
const normal = s => { const y = yoldaOku(s); const m = y ? `yolda: ${y.ad}` : String(s ?? ''); return m.replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr').slice(0, 160); };

export function anlikCikar(v) {
  const odalar = {};
  for (const o of v.odalar ?? []) {
    // Durum dosyası okunamayan oda görüntüye girmez ("bilinmiyor"; işleri kapanmış sayılmasın). İşsiz oda girer:
    // bütün işleri silinmiş odanın kapananları sayılsın.
    if (!o.durum) continue;
    const isler = o.durum.isler ?? [];
    odalar[o.id] = { ad: o.ad, acik: isler.filter(i => !i.bitti).map(i => i.metin), biten: isler.filter(i => i.bitti).map(i => i.metin) };
  }
  return { gun: gunDizisi(new Date(v.olusturuldu ? Date.parse(v.olusturuldu) : Date.now())), odalar };
}

// ISO hafta numarası
export function isoHafta(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const g = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - g);
  const yb = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { yil: t.getUTCFullYear(), hafta: Math.ceil(((t - yb) / GUN + 1) / 7) };
}

export function ozetYaz(v, eski, simdi = Date.now()) {
  const yeniA = anlikCikar(v);
  const biten = [], yeni = [];
  for (const [id, o] of Object.entries(yeniA.odalar)) {
    const once = eski?.odalar?.[id];
    const simdiAcik = new Set(o.acik.map(normal)), simdiBiten = new Set(o.biten.map(normal));
    if (once) for (const m of once.acik) if (!simdiAcik.has(normal(m))) biten.push({ oda: o.ad, metin: m, silindi: !simdiBiten.has(normal(m)) });
    // Geçen hafta görüntüde olmayan (yeni açılmış) odanın açık işlerinin hepsi yenidir; ilk haftada (eski yok) hiçbiri.
    if (eski) { const onceAcik = new Set((once?.acik ?? []).map(normal)); for (const m of o.acik) if (!onceAcik.has(normal(m))) yeni.push({ oda: o.ad, metin: m }); }
  }
  const karar = (v.odalar ?? []).reduce((t, o) => t + (o.durum?.isler ?? []).filter(i => !i.bitti && (i.karar || i.seniBekler)).length, 0);
  const kesinKarar = (v.odalar ?? []).reduce((t, o) => t + (o.durum?.isler ?? []).filter(i => !i.bitti && i.karar).length, 0);
  const bugun = new Date(simdi); bugun.setHours(0, 0, 0, 0);
  const s10 = new Date(bugun); s10.setDate(s10.getDate() + 10);
  const sinir = gunDizisi(s10), bugunD = gunDizisi(bugun);
  const gelen = (v.takvim ?? []).filter(k => k.kaynak !== 'tahmin' && (k.bitis ?? k.tarih) >= bugunD && k.tarih <= sinir); // süren aralıklar da
  const odaAdi = id => (v.odalar ?? []).find(o => o.id === id)?.ad ?? 'Takvim';
  const uyuyan = (v.odalar ?? []).filter(o => o.tac && o.sonSendenKesin && simdi - o.sonSenden > 7 * GUN && simdi - o.sonSenden < 45 * GUN);
  const { yil, hafta } = isoHafta(new Date(simdi));
  const grup = liste => { const m = new Map(); for (const x of liste) { if (!m.has(x.oda)) m.set(x.oda, []); m.get(x.oda).push(x); } return [...m]; };
  const kisalt = s => (s.length > 140 ? s.slice(0, 139) + '…' : s);
  const satirlar = [
    `# Hafta ${hafta} · ${yil} kapanışı`,
    `<!-- Ofis'in haftalık özeti (haftalik.mjs), ${new Date(simdi).toLocaleString('tr-TR')}. Karşılaştırılan gün: ${eski?.gun ?? 'yok (ilk hafta)'}. -->`,
    '',
    `**Bu hafta:** ${biten.length} iş kapandı · ${yeni.length} yeni iş · karar kutusunda ${karar} iş (${kesinKarar} karar satırı) · önümüzdeki 10 günde ${gelen.length} tarih.`,
    !eski ? '\n_İlk hafta: karşılaştırılacak eski görüntü yok; biten/yeni listesi gelecek hafta dolacak._' : '',
    '', '## Kapanan işler',
    ...(biten.length ? grup(biten).flatMap(([oda, l]) => [`- **${oda}:** ${l.length}`, ...l.slice(0, 8).map(x => `  - ${kisalt(x.metin)}${x.silindi ? ' _(dosyadan silindi)_' : ''}`), ...(l.length > 8 ? [`  - +${l.length - 8} daha`] : [])]) : ['- yok']),
    '', '## Yeni işler',
    ...(yeni.length ? grup(yeni).map(([oda, l]) => `- **${oda}:** ${l.length} — ${kisalt(l[0].metin)}${l.length > 1 ? ' …' : ''}`) : ['- yok']),
    '', '## Önümüzdeki 10 gün',
    ...(gelen.length ? gelen.map(k => `- ${k.tarih} · ${k.oda ? odaAdi(k.oda) : 'Takvim'}${k.kaynak === 'sontarih' ? ' (son tarih)' : ''} — ${kisalt(k.metin)}`) : ['- yok']),
    '', '## Bir haftadır dokunmadığın odalar',
    ...(uyuyan.length ? uyuyan.map(o => `- ${o.ad} (${Math.floor((simdi - o.sonSenden) / GUN)} gün)`) : ['- yok']),
    '', '## Temizlenecek durum dosyaları',
    ...(() => { const l = (v.odalar ?? []).map(o => [o, (o.durum?.isler ?? []).filter(i => i.bitti).length]).filter(([, n]) => n > 15).sort((a, b) => b[1] - a[1]);
      return l.length ? l.map(([o, n]) => `- ${o.ad}: ${n} biten satır (kural: birkaç gün sonra silinir; yönetici eskileri bir arşiv notuna taşısın)`) : ['- yok']; })(),
    '', '## Pazartesi için',
    '- Karar kutusunu 30 dakikada erit (kesin satırlar önce).',
    '- Bugünün odağını bu listeye bakarak seç.',
  ].filter(x => x !== null);
  return { dosya: path.join(KOK, 'degerlendirme', `hafta-${yil}-${String(hafta).padStart(2, '0')}.md`), metin: satirlar.join('\n') + '\n', biten: biten.length, yeni: yeni.length, karar };
}

// Sunucunun dakikalık turundan çağrılır. yerel: makineye özgü veri klasörü (anlık görüntüler orada).
export function haftalikTur(v, { yerel, bildir, simdi = Date.now(), zorla = false } = {}) {
  const klasor = path.join(yerel, 'veri', 'is-anlik');
  fs.mkdirSync(klasor, { recursive: true });
  const gunAdi = /^\d{4}-\d\d-\d\d$/;
  const yas = g => (simdi - Date.parse(g + 'T00:00:00')) / GUN;
  const bugunD = gunDizisi(new Date(simdi));
  const bugunDosya = path.join(klasor, `${bugunD}.json`);
  if (!fs.existsSync(bugunDosya)) {
    fs.writeFileSync(bugunDosya, JSON.stringify(anlikCikar(v)), 'utf8');
    for (const f of fs.readdirSync(klasor)) { const g = f.replace(/^ozet-/, '').slice(0, 10); if (gunAdi.test(g) && yas(g) > 60) try { fs.unlinkSync(path.join(klasor, f)); } catch {} }
  }
  // Özet penceresi: Cuma 16:00'dan Pazar sonuna (aynı ISO hafta). Bilgisayar Cuma akşamı kapalıysa hafta sonu yazılır.
  const d = new Date(simdi), gun = d.getDay();
  const pencere = (gun === 5 && d.getHours() >= 16) || gun === 6 || gun === 0;
  if (!zorla && !pencere) return null;
  // Karşılaştırma noktası: geçen haftanın özetinde kullanılan görüntü (aynı işi iki hafta "kapandı" saymamak için);
  // yoksa 7 gün önceki, o da yoksa son 8 gün içindeki en eski günlük görüntü.
  const dosyalar = fs.readdirSync(klasor);
  const ozetler = dosyalar.filter(f => /^ozet-\d{4}-\d\d-\d\d\.json$/.test(f)).map(f => f.slice(5, 15)).filter(g => yas(g) >= 4 && yas(g) <= 10).sort();
  const gunluk = dosyalar.filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map(f => f.slice(0, 10)).filter(g => g < bugunD && yas(g) <= 8).sort();
  const taban = ozetler.length ? `ozet-${ozetler.at(-1)}` : gunluk[0];
  let eski = null; if (taban) try { eski = JSON.parse(fs.readFileSync(path.join(klasor, `${taban}.json`), 'utf8')); } catch {}
  const o = ozetYaz(v, eski, simdi);
  // Elle istenen ara özet ayrı dosyaya gider; haftanın asıl kapanışını engellemez.
  if (zorla) o.dosya = o.dosya.replace(/\.md$/, '-ara.md');
  else if (fs.existsSync(o.dosya)) return null; // haftada bir kez
  // Sıra: önce karşılaştırma görüntüsü (yazılamazsa özet de yazılmaz, sonraki tur yeniden dener), sonra özet geçici dosyadan
  // tek hamlede yerine (yarım özet "yazıldı" sayılmasın). Tek yazar: sunucu bunu yalnız ortak dosyaları yazan bilgisayarda çağırır.
  fs.mkdirSync(path.dirname(o.dosya), { recursive: true });
  if (!zorla) fs.writeFileSync(path.join(klasor, `ozet-${bugunD}.json`), JSON.stringify(anlikCikar(v)), 'utf8');
  const gecici = `${o.dosya}.${process.pid}.tmp`;
  try { fs.writeFileSync(gecici, o.metin, 'utf8'); fs.renameSync(gecici, o.dosya); }
  catch (h) { try { fs.unlinkSync(gecici); } catch {} throw h; }
  if (!zorla) bildir?.('Haftanın kapanışı', `${o.biten} iş kapandı, ${o.yeni} yeni iş, karar kutusunda ${o.karar} iş. Özet: degerlendirme/${path.basename(o.dosya)}`);
  return o;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { topla } = await import('./topla.mjs');
  const { YEREL } = await import('./makine.mjs');
  const r = haftalikTur(topla(), { yerel: YEREL, zorla: process.argv.includes('--ozet') });
  console.log(r ? `${r.dosya}: ${r.biten} biten, ${r.yeni} yeni, ${r.karar} karar` : 'Bugünün görüntüsü alındı (özet Cuma 16:00 – Pazar arası kendiliğinden; elle --ozet ara özet yazar).');
}
