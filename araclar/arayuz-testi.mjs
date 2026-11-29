// Ofis · arayüzün saf işlevlerinin testleri (tarayıcı gerekmez). agac.js küçük bir taklit ortamda (window, document)
// yüklenir ve window.agacHasat'taki işlevler sınanır: tarih okuma, geçen gün, 30 günlük hasat süresi, dal eşleşmesi.
// Kullanım: node araclar/arayuz-testi.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const KAYNAK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let gecti = 0, kaldi = 0;
const t = (ad, v) => { v ? gecti++ : kaldi++; console.log(v ? 'GEÇTİ' : 'KALDI', ad); };

// Taklit tarayıcı: agac.js ve kitaplik.js yüklenirken yalnız dinleyici kurar ve adres satırını okur.
// querySelector ve fetch testlerde değiştirilir (sorgu → öğe; istek sayısı).
const bos = () => {};
let sorgu = () => null, istekSayisi = 0, sunulan = { yayinlar: [] };
const document = { addEventListener: bos, querySelector: s => sorgu(s), querySelectorAll: () => [], getElementById: () => null, activeElement: null,
  body: { dataset: {}, classList: { contains: () => false, add: bos, remove: bos } }, documentElement: {} };
const window = {};
const kacis = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fetch = async () => { istekSayisi++; return { ok: true, json: async () => JSON.parse(JSON.stringify(sunulan)) }; };
const ortam = vm.createContext({ window, document, location: { search: '' }, URLSearchParams, navigator: {}, console, kacis, fetch, setTimeout,
  CSS: { escape: x => String(x) }, matchMedia: () => ({ matches: true }) });
vm.runInContext(fs.readFileSync(path.join(KAYNAK, 'arayuz', 'agac.js'), 'utf8'), ortam, { filename: 'agac.js' });
const H = window.agacHasat;
t('agac.js hasat işlevlerini dışa veriyor', !!H && typeof H.hasatEsle === 'function');

// Sabit "bugün": yerel saatle 29 Kasım 2026 öğleden sonra (saat farkı sonucu değiştirmemeli)
const BUGUN = new Date(2026, 10, 29, 15, 30);
t('hasat süresi 30 gün', H.HASAT_GUN === 30);
t('gunOku: geçerli tarih', H.gunOku('2026-11-01')?.getDate() === 1);
t('gunOku: olmayan gün (30 Şubat) reddedilir', H.gunOku('2026-02-30') === null);
t('gunOku: bozuk biçim reddedilir', H.gunOku('29.11.2026') === null && H.gunOku('') === null && H.gunOku(undefined) === null);
t('gecenGun: aynı gün 0', H.gecenGun('2026-11-29', BUGUN) === 0);
t('gecenGun: dün 1', H.gecenGun('2026-11-28', BUGUN) === 1);
t('gecenGun: ay sınırı (31 Ekim → 29 Kasım = 29)', H.gecenGun('2026-10-31', BUGUN) === 29);
t('gecenGun: yaz saati geçişini aşan aralık tam gün', H.gecenGun('2026-03-01', new Date(2026, 3, 1, 0, 30)) === 31);

const y = (eklendi, ek = {}) => ({ anahtar: 'k' + eklendi, oda: 'oda-a', eklendi, kisaAd: 'Örnek Kitap', baslik: 'Örnek Kitap: Bir İnceleme', ...ek });
t('hasatMi: bugün eklenen', H.hasatMi(y('2026-11-29'), BUGUN));
t('hasatMi: 29 gün önce eklenen hâlâ hasatta', H.hasatMi(y('2026-10-31'), BUGUN));
t('hasatMi: 30 gün önce eklenenin süresi doldu', !H.hasatMi(y('2026-10-30'), BUGUN));
t('hasatMi: ileri tarihli kayıt sayılmaz', !H.hasatMi(y('2026-12-05'), BUGUN));
t('hasatMi: odası olmayan kayıt sayılmaz', !H.hasatMi(y('2026-11-20', { oda: null }), BUGUN));
t('hasatMi: eklendi alanı olmayan kayıt sayılmaz', !H.hasatMi(y(undefined), BUGUN));

// Dallar: agac.js'teki odaDallari biçimi (id = oda kimliği, tohumAnahtar = dalın anahtarı, isaretsiz = yan dal)
const dallar = [
  { id: 'oda-a', tohumAnahtar: 'oda-a', gorunenAd: 'Proje Odası', isaretsiz: false },
  { id: 'oda-a', tohumAnahtar: 'oda-a|Örnek Kitap', gorunenAd: 'Örnek Kitap', kisaAd: 'Örnek Kitap', isaretsiz: true },
  { id: 'oda-a', tohumAnahtar: 'oda-a|Başka Makale', gorunenAd: 'Başka Makale', kisaAd: 'Başka Makale', isaretsiz: true },
  { id: 'oda-b', tohumAnahtar: 'oda-b', gorunenAd: 'Tek Dal', isaretsiz: false },
];
let m = H.hasatEsle([y('2026-11-20')], dallar, BUGUN);
t('hasatEsle: adı örtüşen yan dala bağlanır', m.size === 1 && m.get('oda-a|Örnek Kitap')?.[0].anahtar === 'k2026-11-20');
t('hasatEsle: geçen gün kayda eklenir', m.get('oda-a|Örnek Kitap')?.[0].gecen === 9);
m = H.hasatEsle([y('2026-11-20', { kisaAd: 'Yepyeni', baslik: 'Yepyeni Bir Eser' })], dallar, BUGUN);
t('hasatEsle: ad örtüşmezse odanın kendi dalı', m.size === 1 && m.has('oda-a'));
m = H.hasatEsle([y('2026-11-20', { oda: 'oda-b' })], dallar, BUGUN);
t('hasatEsle: tek dallı oda', m.has('oda-b'));
m = H.hasatEsle([y('2026-11-20', { oda: 'oda-yok' })], dallar, BUGUN);
t('hasatEsle: ağaçta olmayan oda eşleşmez', m.size === 0);
m = H.hasatEsle([y('2026-10-01'), y('2026-12-01')], dallar, BUGUN);
t('hasatEsle: süresi dolan ve ileri tarihli kayıt işaret koymaz', m.size === 0);
m = H.hasatEsle([y('2026-11-10', { anahtar: 'eski' }), y('2026-11-25', { anahtar: 'yeni' })], dallar, BUGUN);
t('hasatEsle: aynı dalda yeniden eskiye', m.get('oda-a|Örnek Kitap')?.map(x => x.anahtar).join() === 'yeni,eski');
m = H.hasatEsle([y('2026-11-20')], [{ id: 'oda-a', tohumAnahtar: 'oda-a|X', gorunenAd: 'X', isaretsiz: true }], BUGUN);
t('hasatEsle: işaretli dal yoksa ilk dal', m.has('oda-a|X'));
t('hasatEsle: boş girdi', H.hasatEsle(undefined, undefined, BUGUN).size === 0);

// Hasat: aynı dalda birden çok yeni yayın → her birine bağlantı (satırda), SVG'de ilki + "+n" ve ipucu
{
  const iki = [{ anahtar: 'a1', kisaAd: 'Birinci Eser' }, { anahtar: 'a2', kisaAd: 'İkinci Eser' }, { anahtar: 'a3', kisaAd: 'Üçüncü Eser' }];
  const satir = H.hasatSatirlari(iki);
  t('hasat satırı: her yayına bir düğme', (satir.match(/class="hasat-satir"/g) ?? []).length === 3 && ['a1', 'a2', 'a3'].every(a => satir.includes(`data-yayin="${a}"`)));
  t('hasat satırı: tek yayında eski metin (Kitaplıkta gör)', H.hasatSatirlari(iki.slice(0, 1)).includes('Kitaplıkta gör ↓'));
  const svg = H.hasatSvgBag(iki, 10, 20, false);
  t('hasat SVG: ilki bağlantı, ötekiler "+2" bağlantısı ve ipucu', (svg.match(/class="hasat-bag/g) ?? []).length === 2 && svg.includes('>+2</text>') && /<title>2 yeni yayın daha: İkinci Eser, Üçüncü Eser<\/title>/.test(svg) && svg.includes('data-yayin="a2"'));
  t('hasat SVG: tek yayında "+n" yok', !H.hasatSvgBag(iki.slice(0, 1), 10, 20, false).includes('hasat-arti'));
}

// kitaplik.js aynı ortamda: ortak yükleyici, kitaplikGoster, puan özeti
vm.runInContext(fs.readFileSync(path.join(KAYNAK, 'arayuz', 'kitaplik.js'), 'utf8'), ortam, { filename: 'kitaplik.js' });
const K = window.kitaplikIslev;
t('kitaplik.js ortak yükleyici ve gösterme işlevini veriyor', typeof window.kitaplikVerisiAl === 'function' && typeof window.kitaplikGoster === 'function' && !!K);
{
  sunulan = { yayinlar: [{ anahtar: 'h1', oda: 'oda-a', eklendi: '2026-11-20', kisaAd: 'Örnek Kitap', baslik: 'Örnek Kitap' }] };
  istekSayisi = 0;
  const v1 = await window.kitaplikVerisiAl(), v2 = await window.kitaplikVerisiAl();
  t('ortak yükleyici: iki çağrı, tek istek (önbellek)', istekSayisi === 1 && v1 === v2 && v1.yayinlar.length === 1);
  const [a, b] = await Promise.all([window.kitaplikVerisiAl(true), window.kitaplikVerisiAl(true)]);
  t('ortak yükleyici: süren istek paylaşılır (zorla da olsa)', istekSayisi === 2 && a === b);
  // Hasat ağacı ortak yükleyiciyi kullanır; veri değişince odağı koruyarak yeniden çizer (data-k ile bulunur)
  istekSayisi = 0;
  const eski = { dataset: { k: 'oda-a|Örnek Kitap' }, classList: { contains: c => c === 'dal' }, isConnected: true };
  let odaklanan = null;
  const yeni = { dataset: { k: 'oda-a|Örnek Kitap' }, focus: () => { odaklanan = 'yeni'; } };
  const yanlis = { dataset: { k: 'oda-b' }, focus: () => { odaklanan = 'yanlis'; } };
  document.activeElement = eski; document.body.dataset.gorunum = 'agac';
  let cizildi = 0;
  ortam.binaCiz = () => { cizildi++; eski.isConnected = false; };
  ortam.odakYolu = el => (el === eski ? { alan: 'bina', yol: [0, 3] } : null);
  ortam.yoldanBul = () => yanlis; // yol kaymış: başka dala çıkıyor
  sorgu = s => (s === '#bina .dal[data-k="oda-a|Örnek Kitap"]' ? yeni : null);
  await H.hasatTazele(true);
  t('hasat: ortak yükleyiciden (ek istek yok, süren yok)', istekSayisi <= 1 && cizildi === 1);
  t('hasat: yeniden çizimde odak aynı dala döner (yol kaymışsa data-k)', odaklanan === 'yeni');
  odaklanan = null; eski.isConnected = true; ortam.yoldanBul = () => yeni; sunulan = { yayinlar: [] };
  await H.hasatTazele(true);
  t('hasat: yol tutuyorsa yoldanBul sonucu', odaklanan === 'yeni' && cizildi === 2);
  // Ortak yükleyici yoksa agac.js kendi isteğine döner
  const ortakYukleyici = window.kitaplikVerisiAl; delete window.kitaplikVerisiAl;
  istekSayisi = 0; await H.hasatTazele(true);
  t('hasat: ortak yükleyici yoksa kendi isteği', istekSayisi === 1);
  window.kitaplikVerisiAl = ortakYukleyici;
  // kitaplikGoster: ayrıntıyı açar, odak ayrıntı başlığına
  let basliga = false;
  const sirt = { scrollIntoView: bos }, panel = { scrollIntoView: bos, querySelector: s => (s === 'h3' ? { focus: () => { basliga = true; } } : null) };
  sunulan = { yayinlar: [{ anahtar: 'h1', kisaAd: 'Örnek Kitap' }] }; await window.kitaplikVerisiAl(true);
  sorgu = s => (s.startsWith('.kitaplik .sirt[data-yayin="h1"]') ? sirt : s === '#kitap-ayrinti' ? panel : null);
  await window.kitaplikGoster('h1');
  t('kitaplikGoster: sırt bulunursa odak ayrıntı başlığına', basliga);
  sorgu = () => null; document.body.dataset.gorunum = '';
}
{
  // Uzman karşılaştırması: uzmanın temkinlisi (kesin + koşullu) Kitaplık'ın toplamıyla karşılaştırılır
  const u = { toplam: 20, kesin: 14, sonrasi: 9 };
  t('uzman: aynıysa "uzmanın hesabıyla aynı (20 / 9)"', K.uzmanKarsilastir({ temkinli: 20, temkinliSonrasi: 9, kesin: 14 }, u) === 'uzmanın hesabıyla aynı (20 / 9)');
  const f = K.uzmanKarsilastir({ temkinli: 20, temkinliSonrasi: 8 }, u);
  t('uzman: farklıysa hangisi farklı söylenir', f.startsWith('uzmanın hesabından farklı') && f.includes("doktora sonrası uzmanda 8, Kitaplık'ta 9") && !f.includes('toplam'));
  t('uzman: temkinli kesinle karşılaştırılmaz (20 ≠ 14 fark sayılmaz)', !K.uzmanKarsilastir({ temkinli: 20 }, u).includes('farklı'));
  t('uzman: özet yoksa boş', K.uzmanKarsilastir(null, u) === '' && K.uzmanKarsilastir({}, u) === '');
  const html = K.puanOzeti({ uakToplam: { toplam: 20, kesin: 14, kosulluPuan: 6, sonrasi: 9, bekleyenPuan: 20, teyitBekleyenPuan: 15, gerceklesmemisPuan: 5, maddeler: [], notlar: [], kural: {} },
    docentlik: { kosullar: [{ ad: 'Koşul A', durum: 'tamam' }], ozet: { temkinli: 20, temkinliSonrasi: 9, dokum: { kesin: 'Deneme dökümü' } }, kalemSayisi: 1 } });
  t('puan özeti: bekleyen iki satır (teyit 15, gerçekleşmemiş 5)', html.includes('+15 puan teyit bekliyor') && html.includes('+5 puan henüz gerçekleşmedi'));
  t('puan özeti: uzmanla aynı satırı ve uzmanın dökümü', html.includes('uzmanın hesabıyla aynı (20 / 9)') && html.includes('Deneme dökümü'));
  t('puan özeti: koşul simgesi role="img" ve etiketli', /<span class="kosul-im" role="img" aria-label="tamam">/.test(html));
  t('puan özeti: koşullu satırının ipucu kısmen temkinli kalemi açıklar', html.includes(`title="${kacis(K.KOSULLU_IPUCU)}"`) && /Kısmen temkinli/.test(K.KOSULLU_IPUCU));
}

// Yardım paneli (ofis.js'in son bloğu): odak panelden çıkınca kapanır
{
  const kaynak = fs.readFileSync(path.join(KAYNAK, 'arayuz', 'ofis.js'), 'utf8');
  const blok = kaynak.slice(kaynak.indexOf('// Kısa yardım (başlığın yanındaki'));
  const dinle = () => { const d = {}; return { d, ekle: (ad, f) => { (d[ad] ??= []).push(f); } }; };
  const p = dinle(), dg = dinle();
  const ic = { ad: 'iç' }, dis = { ad: 'dış' }, govde = { ad: 'gövde' };
  const panel = { hidden: false, contains: el => el === ic, addEventListener: p.ekle, querySelector: () => null };
  const dugme = { setAttribute: bos, focus: bos, addEventListener: dg.ekle };
  const belge = { addEventListener: bos, activeElement: govde, body: govde, hasFocus: () => true };
  const yo = vm.createContext({ $: s => (s === '#yardim-dugme' ? dugme : s === '#yardim-panel' ? panel : null), window: { addEventListener: bos }, document: belge, setTimeout });
  vm.runInContext(blok, yo, { filename: 'ofis.js (yardım)' });
  const cik = ilgili => p.d.focusout?.forEach(f => f({ relatedTarget: ilgili }));
  cik(ic);
  t('yardım: odak panel içinde kalırsa açık', panel.hidden === false);
  cik(dugme);
  t('yardım: odak düğmeye geçerse açık (düğme kendisi kapatır)', panel.hidden === false);
  cik(null); await new Promise(c => setTimeout(c, 5));
  t('yardım: odak gövdeye düşerse (iç tıklama) açık', panel.hidden === false);
  cik(dis);
  t('yardım: odak dışarı çıkınca kapanır', panel.hidden === true);
}

console.log(`\n${gecti} geçti, ${kaldi} kaldı`);
process.exit(kaldi ? 1 : 0);
