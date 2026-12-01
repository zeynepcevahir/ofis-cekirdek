const GUN = 864e5;
const $ = s => document.querySelector(s);
const kacis = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let veri = null;
// Mac'te (acil durum bilgisayarı) asıl 👑 yöneticiler Windows'tadır: "yönetici yok" uyarıları ve gelen not hatırlatmaları gösterilmez.
const macta = () => veri?.devir?.makine === 'mac' && (!veri.devir.tekKip || !!veri.devir.uyari);

// "3 gün önce"; ilk dakikalarda "az önce" ("şimdi önce" yazılmasın)
function onceMetni(ms) { const g = goreli(ms); return g === 'şimdi' ? 'az önce' : g === '—' ? '—' : `${g} önce`; }
function goreli(ms) {
  if (!ms) return '—';
  const f = Date.now() - ms;
  if (f < 3 * 60e3) return 'şimdi';
  if (f < 3600e3) return `${Math.round(f / 60e3)} dk`;
  if (f < GUN) return `${Math.round(f / 3600e3)} sa`;
  if (f < 30 * GUN) return `${Math.round(f / GUN)} gün`;
  return `${Math.round(f / (30 * GUN))} ay`;
}
function masaSinifi(s) {
  const f = Date.now() - s.sonEtkinlik;
  const c = s.calisiyor ? 'calisiyor' : f < GUN ? 'bugun' : f < 7 * GUN ? 'hafta' : 'eski';
  return ['masa', c, s.tac && 'tac', s.alarm && 'agir', siraSende(s) && 'bekliyor'].filter(Boolean).join(' ');
}

// --- Sıra sende: cevabını bekleyen oturumlar. 3 günden eski sorular ana listeye girmez (çekmecede görünür).
//     "Gördüm" düğmesiyle gizlenen soru, oturuma yeni mesaj düşene kadar gizli kalır (bu tarayıcıda).
//     Kesin sorular (soru kutusu, sonraki adım sorusu, onay) sayılır ve öne çıkar; yalnız son cümlesi "?" olanlar
//     "belki" bölümünde soluk durur. "Yarın" (⏰) ertesi sabah 08:00'e kadar gizler.
const SORU_OMRU = 3 * GUN;
let gizliSorular = new Set();
try { gizliSorular = new Set(JSON.parse(localStorage.getItem('ofis-gorulen') ?? '[]')); } catch {}
let ertelenen = {};
try { ertelenen = JSON.parse(localStorage.getItem('ofis-ertelenen') ?? '{}'); } catch {}
const soruAnahtari = s => `${s.id}|${s.bekliyor?.zaman}`;
function gorunurSoru(s) {
  return !!s.bekliyor && Date.now() - s.bekliyor.zaman < SORU_OMRU && !gizliSorular.has(soruAnahtari(s))
    && !((ertelenen[soruAnahtari(s)] ?? 0) > Date.now());
}
function siraSende(s) { return gorunurSoru(s) && s.bekliyor.kesin !== false; }
function belkiSende(s) { return gorunurSoru(s) && s.bekliyor.kesin === false; }
// Bugünün odağı: en çok 3 oda (sunucuda tutulur, bütün tarayıcılarda ve telefonda ortak; burada yerel kopya). Odak odaların soruları listede önce gelir.
const ODAK_EN_COK = 3;
let odakOdalar = new Set();
try { odakOdalar = new Set(JSON.parse(localStorage.getItem('ofis-odak-odalar') ?? '[]')); } catch {}
const soruSirasi = (a, b) => (odakOdalar.has(a.o.id) ? 0 : 1) - (odakOdalar.has(b.o.id) ? 0 : 1)
  || (a.s.bekliyor.tur === 'soru' ? 0 : 1) - (b.s.bekliyor.tur === 'soru' ? 0 : 1) || b.s.bekliyor.zaman - a.s.bekliyor.zaman;
function siraSendeListesi() {
  return veri.odalar.flatMap(o => o.oturumlar.filter(siraSende).map(s => ({ o, s }))).sort(soruSirasi);
}
function belkiListesi() {
  return veri.odalar.flatMap(o => o.oturumlar.filter(belkiSende).map(s => ({ o, s }))).sort(soruSirasi);
}
function yarinSabah() { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); }
function depola(ad, deger) { try { localStorage.setItem(ad, JSON.stringify(deger)); } catch {} }
const oturumBag = s => `claude://claude.ai/epitaxy/${encodeURIComponent(s.id)}`;

// --- Senin son mesajın (otomatik/başka oturum mesajları sayılmaz). Kesin değilse "en geç" sınırıdır → "+" eklenir.
// 7 günden uzun süredir dokunulmamış odalarda kayıt okunmaz (sonSenden yok): o zaman son etkinlik üst sınırdır
// (senin mesajın en geç o an) → "+" ile gösterilir. Böylece "Bir süredir dokunulmayan" bu odaları da yakalar.
function senZamani(o) { return o.sonSenden || o.sonEtkinlik || null; }
function senGoreli(o) {
  const t = senZamani(o);
  if (!t) return '—';
  return goreli(t) + (o.sonSenden && o.sonSendenKesin ? '' : '+');
}
const gb = mb => mb >= 1024 ? `${(mb / 1024).toFixed(1).replace('.', ',')} GB` : `${mb} MB`;
// Bellekte boşta duranlar: süreci açık (bellek tutan) ama çalışmayan, cevap beklemeyen, yönetici olmayan oturumlar.
// Bunları arşivlemek süreçlerini kapatır, bellek boşalır.
// Yedek yönetici oturumları ("… · Yedek 1") bilerek boşta bekler; arşiv önerisine girmez.
const YEDEK = /\bYedek\s*\d/i;
function bostakiBellek() {
  return veri.odalar.flatMap(o => o.oturumlar
    .filter(s => s.bellekMB && !s.calisiyor && !gorunurSoru(s) && !s.tac && !YEDEK.test(s.baslik ?? ''))
    .map(s => ({ o, s })))
    .sort((a, b) => a.s.sonEtkinlik - b.s.sonEtkinlik);
}
// Durum dosyası kaç gündür güncellenmedi (3+ gün bayat sayılır)
function durumYasi(o) { return o.durum?.guncellendi ? Math.floor((Date.now() - o.durum.guncellendi) / GUN) : null; }
// Kat renkleri: masaüstündeki klasör renkleriyle aynı (OneDrive klasör rengi; 1. MasaüstüNN … klasörlerinin
// desktop.ini'sindeki OneDrive.exe simge sırası → simgenin rengi). 03'ün klasörlerinde renk yok: Windows'un sarı klasörü.
// 2B'de kartın sol şeridi ve kat numarası, 3B'de oda zemini (açık tonu), yerdeki ad ve etiket şeridi.
const KAT_RENK = { '01': '#036dc9', '02': '#33852c', '03': '#d9a520', '04': '#96a3a7', '05': '#d62e1f', '06': '#7e54b8', '07': '#e56000', '00': '#9a9a9a' };
// Kat rengi masaüstündeki klasör renginden gelir (topla.mjs → katRenkleri); gelmezse bu yedek tablo.
// Renk yalnız #rrggbb biçimindeyse kullanılır (style özniteliğine yazılıyor).
const renkMi = r => /^#[0-9a-f]{6}$/i.test(r ?? '');
const katRengi = k => [veri?.katRenkleri?.[k], KAT_RENK[k]].find(renkMi) ?? KAT_RENK['00'];
// Açık renkli kat (03 sarı, 04 gri) rozetinde rakam koyu yazılır.
const acikRenk = r => { const n = parseInt(r.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) > 150; };
function sessizMi(o) { return o.oturumlar.length === 0 || Date.now() - o.sonEtkinlik > 21 * GUN; }
function sonTarihGunu(o) {
  const t = o.durum?.sonTarih; if (!t) return null;
  // Yerel gece yarısına göre gün farkı (Date.parse('YYYY-AA-GG') UTC sayar; Türkiye'de 00–03 arası bir gün kayardı).
  const d = new Date(t + 'T00:00:00').getTime(); if (isNaN(d)) return null;
  const bugun = new Date(); bugun.setHours(0, 0, 0, 0);
  return Math.round((d - bugun.getTime()) / GUN);
}
// "Yaklaşan" sayılır: en çok 3 gün geçmiş olan (çok eskisi güncellenmemiş durum dosyasıdır, uyarı gürültüsü olur).
const yaklasanMi = (g, ileri) => g != null && g >= -3 && g <= ileri;

function selamla() {
  const s = new Date().getHours();
  const soz = s < 6 ? 'İyi geceler' : s < 12 ? 'Günaydın' : s < 18 ? 'İyi günler' : s < 22 ? 'İyi akşamlar' : 'İyi geceler';
  $('#selam').textContent = veri?.kisi?.ad ? `${soz}, ${veri.kisi.ad}` : soz;
  $('#tarih').innerHTML = kacis(new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
    + ` · <span class="guncel-saat"></span>`;
  guncelYaz();
}
// "Son güncelleme": sunucunun veriyi en son topladığı an (veri.olusturuldu), sayfanın açıldığı an değil.
// Üst başlıkta, ağaç başlığında ve 3B sahnenin ipucu satırında (tam ekranda da) görünür; 5 dakikadan eskiyse vurgulanır.
function guncelMetni() {
  const t = Date.parse(veri?.olusturuldu ?? '') || sonBasari; if (!t) return '';
  const dk = Math.floor((Date.now() - t) / 60000);
  const saat = new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return `son güncelleme ${saat}${dk >= 2 ? ` (${dk < 60 ? `${dk} dk` : `${Math.floor(dk / 60)} sa`} önce)` : ''}`;
}
function guncelYaz() {
  const m = guncelMetni(), t = Date.parse(veri?.olusturuldu ?? '') || sonBasari;
  for (const e of document.querySelectorAll('.guncel-saat')) {
    e.textContent = m; e.classList.toggle('bayat-not', !!t && Date.now() - t > 5 * 60000);
    e.title = 'Ofis verisini en son ne zaman topladı (dakikada bir yenilenir)';
  }
}
setInterval(guncelYaz, 30_000);

function ozetCiz() {
  const o = veri.odalar;
  const calisan = o.reduce((t, x) => t + x.calisan, 0);
  const devir = o.filter(x => x.alarm === 'devir').length;
  const aday = o.reduce((t, x) => t + (x.arsivAdayi ?? 0), 0);
  const acik = o.reduce((t, x) => t + x.oturumlar.length, 0);
  const yakin = o.filter(x => yaklasanMi(sonTarihGunu(x), 7)).length;
  const k = veri.kota;
  const kotaVar = (k.durum === 'olcum' || k.durum === 'taze') && k.hafta != null;
  const kota = kotaVar ? `%${Math.round(k.hafta)}` : '—';
  const ne = kotaVar ? goreli(Date.parse(k.olculdu)) : '';
  const kotaYuksek = kotaVar && k.hafta >= 85;
  const sira = siraSendeListesi().length;
  // Yalnız üç kart: eylem isteyen (cevabını bekliyor), zamanı daralan (son tarih), kaynak (kota + bellek).
  // Geri kalanı tek, soluk bir satır: bilgi, eylem değil.
  const b = veri.bellek;
  const bellekAz = b && b.bosMB < 4096;
  // 5 saatlik pencere kota.json'da "bes" olarak varsa gösterilir (planda yoksa get_usage vermez).
  // Bellek "~" ile: henüz özel çalışma kümesi ölçülmedi, paylaşılan dahil yaklaşık değer.
  const kaynakAlt = [kotaVar ? `haftalık kota${k.bes != null ? ` · 5 sa %${Math.round(k.bes)}` : ''} · ${ne === 'şimdi' ? 'az önce' : ne + ' önce'}` : "kota: Claude'a sor",
    b ? `<span class="bellek-satir${bellekAz ? ' kirmizi-yazi' : ''}">Bellek: Claude ${b.ozel ? '' : '~'}${gb(b.claudeMB)} · boş ${gb(b.bosMB)}</span>` : ''].filter(Boolean).join('<br>');
  // Kartın büyük sayısı kota: yalnız kota yüksekse kırmızı olur. Bellek azlığı yalnız alttaki bellek satırını boyar.
  $('#ozet').innerHTML = [
    [sira ? 'turuncu' : '', sira, 'cevabını bekliyor'],
    [yakin ? 'mavi' : '', yakin, '7 gün içinde son tarih'],
    [kotaYuksek ? 'kirmizi' : '', kota, kaynakAlt],
  ].map(([c, s, a]) => `<div class="kart ${c}"><b>${s}</b><span>${a}</span></div>`).join('')
    + `<p class="ozet-satir">${[calisan && `${calisan} masada çalışılıyor`, `${acik} açık oturum`, devir && `<b class="kirmizi-yazi">${devir} oda devir bekliyor</b>`, aday && `${aday} arşivlenebilir`, bellekAz && '<b class="kirmizi-yazi">bellek az</b>'].filter(Boolean).join(' · ')}</p>`;
}

function odaCiz(o) {
  const sessiz = sessizMi(o);
  const sinif = ['oda', sessiz && 'sessiz', o.alarm].filter(Boolean).join(' ');
  const ENCOK = 14;
  const masalar = o.oturumlar.slice(0, ENCOK).map(s => `<i class="${masaSinifi(s)}" title="${kacis(s.baslik)} · son etkinlik ${goreli(s.sonEtkinlik)}${s.sonSenden > 0 ? ` · senin son mesajın ${goreli(s.sonSenden)}` : ''}"></i>`).join('')
    + (o.oturumlar.length > ENCOK ? `<span class="masa-fazla">+${o.oturumlar.length - ENCOK}</span>` : '');
  const a = o.durum?.alanlar ?? {};
  const acikIs = (o.durum?.isler ?? []).filter(i => !i.bitti);
  const sirada = a['sıradaki'] ?? acikIs[0]?.metin;
  const bekleyen = a['bekleyen'];
  const gun = sonTarihGunu(o);
  const sira = o.oturumlar.filter(siraSende).length;
  const yas = durumYasi(o);
  const bayat = yas != null && yas >= 3;
  const rozet = [
    sira && `<span class="rozet sira">${sira} cevabını bekliyor</span>`,
    o.alarm === 'devir' && '<span class="rozet devir">devir zamanı</span>',
    o.alarm === 'uyari' && '<span class="rozet uyari">yönetici kaydı büyüyor</span>',
    // aciliyet basamakları: geçti / 7 gün içinde vurgulu, 8–14 gün normal, daha uzağı soluk
    gun != null && `<span class="rozet tarih${gun <= 7 ? ' yakin' : gun > 14 ? ' uzak' : ''}">${gun < 0 ? `${-gun} gün geçti` : gun === 0 ? 'bugün teslim' : `${gun} gün kaldı`}</span>`,
    (o.gelen ?? []).some(g => !g.okundu) && `<span class="rozet not">${(o.gelen ?? []).filter(g => !g.okundu).length} okunmamış not</span>`,
    !o.tac && !macta() && o.oturumlar.length > 3 && '<span class="rozet">yönetici yok</span>',
    // Tek taç kuralı proje başına: uyarı yalnız aynı projede birden çok 👑 varsa (bir odada birkaç proje olabilir)
    o.tacCakisma?.length && `<span class="rozet uyari" title="${kacis(o.tacCakisma.map(c => `${c.ad}: ${c.n} yönetici`).join(', '))}">aynı projede ${Math.max(...o.tacCakisma.map(c => c.n))} yönetici</span>`,
  ].filter(Boolean).join('');
  return `<section class="${sinif}" data-id="${kacis(o.id)}" tabindex="0" role="button" style="--kat:${katRengi(o.kat)}">
    <h3>${odakOdalar.has(o.id) ? '<span class="yildiz" title="Bugünün odağı">★</span> ' : ''}${kacis(o.ad)}</h3><span class="zaman" title="Senin bu odaya son yazdığın (otomatik mesajlar sayılmaz)">${senGoreli(o)}</span>
    <div class="masalar">${masalar || '<span class="bos">boş oda</span>'}</div>
    ${projeler(o).length > 1 ? `<div class="projeler" title="Bu odadaki ayrı projeler (ağaçta her biri ayrı dal)">${projeler(o).map(p => `<span class="proje">${kacis(p)}</span>`).join('')}</div>` : ''}
    ${sirada ? `<div class="sirada${bayat ? ' bayat' : ''}"><em>Sırada${bayat ? ` (${yas} gün önce yazılmış)` : ''}:</em> ${kacis(sirada)}</div>` : ''}
    ${bekleyen ? `<div class="sirada${bayat ? ' bayat' : ''}"><em>Bekleyen:</em> ${kacis(bekleyen)}</div>` : ''}
    <div class="rozetler">${rozet}${seritCiz(o.gunler)}</div>
  </section>`;
}

// Odadaki ayrı projeler: durum dosyasındaki "evre · Ad:" / "hedef · Ad:" satırları. Odanın kendi projesi de varsa
// (yalın "evre:" satırı ya da senin seçtiğin evre) adı başa eklenir; ağaçtaki dallarla aynı kural (agac.js → anaVar).
function projeler(o) {
  const c = (o.calismalar ?? []).map(x => x.ad);
  if (!c.length) return [];
  const anaVar = ['durum', 'kullanici'].includes(o.evreKaynak);
  return anaVar ? [o.kisaAd || o.ad.replace(/^Akademik · /, ''), ...c] : c;
}
const GUN_ADI = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
function seritCiz(gunler) {
  if (!gunler) return '';
  return `<span class="serit" title="Son 7 gün (bugün en sağda)">${gunler.map((dk, i) => {
    const gun = GUN_ADI[new Date(Date.now() - (6 - i) * GUN).getDay()];
    const son = i === 6 ? ' bugun-g' : '';
    if (dk === 0) return `<i class="yok${son}" title="${gun}: iş yok"></i>`;
    if (dk < 0) return `<i class="iz${son}" title="${gun}: oturum açıldı ya da çalıştı"></i>`;
    // Karekök ölçek: 5 dk ≈ 5 px, 30 dk ≈ 8 px, 2 sa ≈ 14 px, 3+ sa 18 px ("iz" 3 px, her zaman en kısa).
    const h = Math.max(4, Math.min(18, Math.round(1.3 * Math.sqrt(dk) + 2)));
    return `<i class="${son}" style="height:${h}px" title="${gun}: ~${dk} dk"></i>`;
  }).join('')}</span>`;
}

// "Belki" bölümü ve "Sırada"nın "+n daha"sı açıksa dakikalık yenilemede kapanmasın.
let belkiAcik = false, siradaAcik = false;
const SIRADA_GORUNEN = 5;
document.addEventListener('toggle', e => { if (e.target.classList?.contains('belki-liste')) belkiAcik = e.target.open; if (e.target.classList?.contains('sirada-fazla')) siradaAcik = e.target.open; }, true);
function liste(odalar, satir) {
  return odalar.length ? `<ul>${odalar.map(o => `<li data-id="${kacis(o.id)}" tabindex="0" role="button">${satir(o)}</li>`).join('')}</ul>` : '';
}
function bugunCiz() {
  const o = veri.odalar;
  const simdi = Date.now();
  const bugunBasi = new Date(); bugunBasi.setHours(0, 0, 0, 0);
  const dunBasi = bugunBasi.getTime() - GUN;
  const calisan = o.filter(x => x.calisan > 0);
  // Yalnız gerçekten bir şey yapmanı gerektirenler: devir, okunmamış not (yöneticiyi açman gerek), Lobi'ye düşen oturum.
  const dikkat = [
    ...o.filter(x => x.alarm === 'devir').map(x => ({ x, metin: `yönetici kaydı ${x.tac.kayitMB} MB · devret` })),
    ...o.filter(x => !macta() && (x.gelen ?? []).some(g => !g.okundu)).map(x => ({ x, metin: `${(x.gelen ?? []).filter(g => !g.okundu).length} not yöneticiyi bekliyor · ${x.tac ? 'yöneticiyi aç' : 'yönetici yok, odaya bak'}`, bag: x.tac })),
    // Lobi: hiçbir odaya bağlanmamış oturumlar. Kullanıcıya ne olduğu ve ne yapacağı kendi dilinde söylenir.
    ...o.filter(x => x.id === 'lobi').map(x => ({ x, metin: `${x.oturumlar.length} oturum henüz bir odaya bağlı değil · bir Claude oturumunda "ofis eşlemesini güncelle" yazarsan odalarına yerleşir` })),
  ];
  const tarihli = o.map(x => [x, sonTarihGunu(x)]).filter(([, g]) => yaklasanMi(g, 14)).sort((a, b) => a[1] - b[1]);
  // Odaktaki işler kendi kutusunda. Sırada önce son tarihi yakın olanlar, sonra en son çalışılanlar gelir.
  const yakinTarihler = new Map(tarihli.map(([x, g]) => [x.id, g]));
  const sirada = o.filter(x => !odakOdalar.has(x.id) && x.durum?.alanlar?.['sıradaki'])
    .sort((a, b) => (yakinTarihler.get(a.id) ?? 15) - (yakinTarihler.get(b.id) ?? 15)
      || (senZamani(b) ?? 0) - (senZamani(a) ?? 0)).slice(0, 12);
  const sen = x => x.sonSendenKesin ? x.sonSenden : null;
  const dun = o.filter(x => sen(x) >= dunBasi && sen(x) < bugunBasi.getTime()).sort((a, b) => sen(b) - sen(a)); // en son bırakılan üstte
  const unutulan = o.filter(x => x.tac && senZamani(x) && simdi - senZamani(x) > 7 * GUN && simdi - senZamani(x) < 45 * GUN)
    .sort((a, b) => senZamani(a) - senZamani(b));
  const sira = siraSendeListesi();
  const kutu = (baslik, icerik, sinif = '') => icerik ? `<div class="kutu ${sinif}"><h4>${baslik}</h4>${icerik}</div>` : '';
  const belki = belkiListesi();
  // Oda adı çekmeceyi açar (durumu görmek için), oturum başlığı oturumu Claude uygulamasında açar.
  const soruSatiri = ({ o: x, s }) => { const k = kacis(soruAnahtari(s)); return `<li class="soru${s.bekliyor.kesin === false ? ' belki' : ''}" style="--kat:${katRengi(x.kat)}">
    <span class="kim"><button type="button" class="oda-ac" data-oda="${kacis(x.id)}" title="Odanın durumunu aç">${kacis(x.ad)}</button> · <a href="${oturumBag(s)}" title="Oturumu Claude uygulamasında aç">${baslikHtml(s)}</a></span>
    <q>${kacis(s.bekliyor.metin)}${s.bekliyor.baglam ? `<small>${kacis(s.bekliyor.baglam)}</small>` : ''}</q>
    <span>${goreli(s.bekliyor.zaman)}</span>
    <span class="eylem"><button type="button" class="ertele" data-sure="2" data-anahtar="${k}" title="2 saat gizle" aria-label="${kacis(x.ad)}: 2 saat gizle">2 sa</button><button type="button" class="ertele" data-sure="yarin" data-anahtar="${k}" title="Yarın sabah 08:00'e kadar gizle" aria-label="${kacis(x.ad)}: yarına ertele">yarın</button><button type="button" class="gordum" data-anahtar="${k}" aria-label="${kacis(x.ad)}: gördüm, listeden kaldır" title="Gördüm, listeden kaldır (yeni mesaj gelince yine çıkar)">gördüm</button></span>
  </li>`; };
  $('#sira-sende').innerHTML = sira.length || belki.length ? kutu(`Sıra sende · ${sira.length}`,
    (sira.length ? `<ul>${sira.map(soruSatiri).join('')}</ul>` : '<p class="kutu-not">Açıkça karar bekleyen soru yok.</p>')
    + (belki.length ? `<details class="belki-liste"${belkiAcik ? ' open' : ''}><summary>Belki soru · ${belki.length} <span class="soluk">(son mesajı soru gibi bitiyor)</span></summary><ul>${belki.map(soruSatiri).join('')}</ul></details>` : ''), 'sira') : '';
  $('#bugun').innerHTML = [
    bugunUcIs(),
    docentlikSatiri(),
    kararKutusu(yakinTarihler),
    haftaSeridi(),
    temasKutusu(),
    yoldaKutusu(),
    (() => {
      const odak = [...odakOdalar].map(id => o.find(x => x.id === id)).filter(Boolean);
      if (!odak.length) return `<div class="kutu odak bos-odak"><h4>Bugünün odağı</h4><p class="kutu-not">Bir odaya tıklayıp çekmecedeki <b>☆ Odağa al</b> ile en çok 3 proje seç; burada ve "Sıra sende"de öne çıkarlar.</p></div>`;
      return kutu('Bugünün odağı', `<ul>${odak.map(x => {
        const g = sonTarihGunu(x); const sq = x.oturumlar.filter(siraSende).length;
        return `<li data-id="${kacis(x.id)}" tabindex="0" role="button"><b>★ ${kacis(x.ad)}</b>${sq ? ` <span class="turuncu-yazi">${sq} soru</span>` : ''}${yaklasanMi(g, 14) ? ` <span>${g < 0 ? `${-g} gün geçti` : g === 0 ? 'bugün teslim' : `${g} gün kaldı`}</span>` : ''}
          ${x.durum?.alanlar?.['sıradaki'] ? `<div class="odak-sirada">${kacis(x.durum.alanlar['sıradaki'])}</div>` : ''}</li>`;
      }).join('')}</ul>`, 'odak');
    })(),
    kutu('Dikkat', dikkat.length ? `<ul>${dikkat.map(({ x, metin, bag }) => `<li><button type="button" class="oda-ac" data-oda="${kacis(x.id)}">${kacis(x.ad)}</button> <span>${bag ? `<a href="${oturumBag(bag)}">${kacis(metin)}</a>` : kacis(metin)}</span></li>`).join('')}</ul>` : '', 'dikkat'),
    kutu('Şu an çalışan', liste(calisan, x => `<b>${kacis(x.ad)}</b> <span>${x.calisan} masa</span>`)),
    kutu('Yaklaşan son tarihler', liste(tarihli.map(([x]) => x), x => { const g = sonTarihGunu(x); return `<b>${kacis(x.ad)}</b> <span>${g < 0 ? `${-g} gün geçti` : g === 0 ? 'bugün' : `${g} gün`}</span>`; })),
    // Sırada: ilk 5 satır görünür, gerisi "+n daha" ile açılır (uzun kutu masaüstü ızgarasını bozmasın; açık kalışı korunur)
    (() => {
      const satir = x => { const y = durumYasi(x); return `<b>${kacis(x.ad)}:</b> ${kacis(x.durum.alanlar['sıradaki'])}${y >= 3 ? ` <span class="bayat-not">(${y} gün önce yazılmış)</span>` : ''}`; };
      if (!sirada.length) return '';
      const ilk = sirada.slice(0, SIRADA_GORUNEN), kalan = sirada.slice(SIRADA_GORUNEN);
      return kutu('Sırada', liste(ilk, satir) + (kalan.length ? `<details class="sirada-fazla"${siradaAcik ? ' open' : ''}><summary>+${kalan.length} daha</summary>${liste(kalan, satir)}</details>` : ''), 'sirada-kutu');
    })(),
    kutu('Dün bıraktıkların', liste(dun, x => `<b>${kacis(x.ad)}</b> <span>${new Date(sen(x)).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>`)),
    // Bakım: acil olmayan iki liste tek, katlanmış bir kutuda. Bellek azsa açık gelir.
    (() => {
      const b = bostakiBellek();
      const toplam = b.reduce((t, x) => t + x.s.bellekMB, 0);
      const unut = unutulan.slice(0, 6);
      if (!b.length && !unut.length) return '';
      const bellekAz = veri.bellek && veri.bellek.bosMB < 6144;
      const ozet = [unut.length && `${unut.length} oda bir süredir dokunulmadı`, b.length && `boşta ${b.length} oturum ${gb(toplam)} bellek tutuyor`].filter(Boolean).join(' · ');
      return `<details class="kutu bakim"${bakimAcik ?? bellekAz ? ' open' : ''}><summary><h4>Bakım</h4> <span class="kutu-not">${ozet}</span></summary>
        ${unut.length ? `<h5>Bir süredir dokunulmayan</h5>${liste(unut, x => `<b>${kacis(x.ad)}</b> <span>${senGoreli(x)}</span>`)}` : ''}
        ${b.length ? `<h5>Bellekte boşta duran · ${gb(toplam)}</h5><p class="kutu-not">Arşivlenirlerse arka planda tuttukları bellek boşalır. En eskisi üstte.</p><ul>${b.slice(0, 8).map(({ o: x, s }) =>
          `<li><a href="${oturumBag(s)}"><b>${kacis(x.ad)}</b> · ${baslikHtml(s)}</a> <span>${s.bellekMB} MB · ${goreli(s.sonEtkinlik)}</span></li>`).join('')}</ul>${b.length > 8 ? `<p class="kutu-not">+${b.length - 8} oturum daha</p>` : ''}` : ''}
      </details>`;
    })(),
  ].join('');
}
// --- Karar kutusu (29.11): bütün odalarda senin kararını bekleyen işler tek listede ---
// Kaynak durum dosyalarıdır (topla.mjs → kararOku): yöneticinin yazdığı "- [ ] karar · 10 dk · soru · bekleyen iş" satırları
// kesin karardır; eski serbest satırlardan (Hoca / uzman / karar / onay geçen açık işler) çıkarılanlar "tahmin"dir.
// Sıra: kesin kararı olan oda önce, sonra son tarihi yakın, sonra odaktaki, sonra kararı çok olan.
let kararAcik = null;
document.addEventListener('click', e => { const s = e.target.closest?.('details.karar > summary'); if (s) kararAcik = !s.parentElement.open; });
const KARAR_GORUNEN = 4;
function kararKutusu(yakinTarihler) {
  const odalar = veri.odalar.map(x => {
    const acik = (x.durum?.isler ?? []).filter(i => !i.bitti && (i.karar || i.seniBekler));
    return { x, kesin: acik.filter(i => i.karar), tahmin: acik.filter(i => !i.karar) };
  }).filter(r => r.kesin.length || r.tahmin.length);
  if (!odalar.length) return '';
  odalar.sort((a, b) => (b.kesin.length > 0) - (a.kesin.length > 0)
    || (yakinTarihler.get(a.x.id) ?? 99) - (yakinTarihler.get(b.x.id) ?? 99)
    || odakOdalar.has(b.x.id) - odakOdalar.has(a.x.id)
    || (b.kesin.length + b.tahmin.length) - (a.kesin.length + a.tahmin.length));
  const kesinSay = odalar.reduce((t, r) => t + r.kesin.length, 0);
  const toplam = odalar.reduce((t, r) => t + r.kesin.length + r.tahmin.length, 0);
  const dk = odalar.reduce((t, r) => t + r.kesin.reduce((u, i) => u + (i.karar.dk ?? 0), 0), 0);
  const ozet = `${odalar.length} odada ${toplam} iş senin kararını ya da onayını bekliyor`
    + (kesinSay ? ` · ${kesinSay} tanesi karar satırı${dk ? `, toplam ≈ ${dk} dk` : ''}` : '');
  const satir = i => i.karar
    ? `<li class="karar-kesin"><span class="karar-dk">${i.karar.dk ? `${i.karar.dk} dk` : 'karar'}</span> ${kacis(i.karar.soru)}${i.karar.engel ? ` <span class="karar-engel">→ bekleyen: ${kacis(i.karar.engel)}</span>` : ''}</li>`
    : `<li class="karar-tahmin">${kacis(i.metin)}</li>`;
  const oda = ({ x, kesin, tahmin }) => {
    const hepsi = [...kesin, ...tahmin], ilk = hepsi.slice(0, KARAR_GORUNEN), kalan = hepsi.length - ilk.length;
    const g = yakinTarihler.get(x.id);
    return `<li class="karar-oda" style="--kat:${katRengi(x.kat)}">
      <div><button type="button" class="oda-ac" data-oda="${kacis(x.id)}" title="Odanın durumunu aç">${kacis(x.ad)}</button>
        <span>${hepsi.length}${g !== undefined ? ` · ${g < 0 ? `${-g} gün geçti` : g === 0 ? 'bugün teslim' : `${g} gün kaldı`}` : ''}${odakOdalar.has(x.id) ? ' · ★' : ''}</span></div>
      <ul>${ilk.map(satir).join('')}${kalan ? `<li class="karar-tahmin">+${kalan} daha (odanın panelinde)</li>` : ''}</ul></li>`;
  };
  const acik = kararAcik ?? kesinSay > 0;
  return `<details class="kutu karar"${acik ? ' open' : ''}><summary><h4>Karar kutusu</h4> <span class="kutu-not">${ozet}</span></summary>
    <p class="kutu-not">Soluk satırlar durum dosyalarından tahmin edildi; yöneticiler kararı <code>- [ ] karar · 10 dk · soru · bekleyen iş</code> diye yazdıkça liste kesinleşir.</p>
    <ul class="karar-liste">${odalar.map(oda).join('')}</ul></details>`;
}
// --- Doçentlik satırı (30.11): Kitaplık'ın ÜAK hesabı + 05 Doçentlik uzmanının zorunlu koşulları (sunucu → yolda.mjs).
// Başlıkta yalnız kesin puan; koşullu/teyit bekleyen puan ayrı. Tamamlanmamış koşullar her zaman görünür.
let docentlikAcik = false;
document.addEventListener('click', e => { const s = e.target.closest?.('details.docentlik > summary'); if (s && !e.target.closest('.oda-ac')) docentlikAcik = !s.parentElement.open; });
function docentlikSatiri() {
  const d = veri.docentlik; if (!d || (d.kesin == null && !d.kosulSayisi)) return '';
  const oda = veri.odalar.find(x => /do[cç]entlik/i.test(x.ad));
  const ad = oda ? `<button type="button" class="oda-ac" data-oda="${kacis(oda.id)}" title="Odanın durumunu aç">Doçentlik</button>` : '<b>Doçentlik</b>';
  const ek = Number.isFinite(d.toplam) && Number.isFinite(d.kesin) && d.toplam > d.kesin ? ` <span class="soluk">(+${d.toplam - d.kesin} koşullu)</span>` : '';
  const kosul = d.kosulVar ? ` · koşullar ${d.tamam}/${d.kosulSayisi}` : ' · zorunlu koşullar bilinmiyor';
  const eksik = d.eksik.length
    ? `<ul class="doc-eksik">${d.eksik.map(k => `<li class="kosul-${kacis(k.durum)}"${k.detay ? ` title="${kacis(k.detay)}"` : ''}><b>${k.durum === 'eksik' ? 'eksik' : '?'}</b> ${kacis(k.ad)}${k.detay ? ` <small>${kacis(k.detay)}</small>` : ''}</li>`).join('')}</ul>`
    : d.kosulVar ? '<p class="kutu-not">Zorunlu koşulların hepsi tamam görünüyor.</p>' : '<p class="kutu-not turuncu-yazi">Zorunlu koşul listesi yok ya da okunamadı (docentlik.json → kosullar); eksikler bilinmiyor.</p>';
  return `<details class="kutu docentlik"${docentlikAcik ? ' open' : ''}><summary><h4>${ad}</h4> <span class="kutu-not">kesin <b>${d.kesin ?? '?'}</b> puan${ek}${kosul}${d.eksik.length ? ` · eksik: ${kacis(d.eksik.map(k => k.ad.replace(/\s*\(.*\)$/, '')).join(', '))}` : ''}</span></summary>
    ${eksik}<p class="kutu-not">Kaynak: Kitaplık'ın ÜAK hesabı ve 05 Doçentlik'in <code>docentlik.json</code> dosyası${d.guncellendi ? ` (${kacis(d.guncellendi)})` : ''}. Eşik ve koşulları uzman oturumu denetler; pano yalnız gösterir.${d.hata ? ` <span class="turuncu-yazi">${kacis(d.hata)}</span>` : ''}</p></details>`;
}
// --- Yolda (30.11): gönderilmiş, yayımlanmamış çalışmalar; durum dosyalarındaki "- [ ] yolda · evre · yer · gönderim
// YYYY-AA-GG · haber YYYY-AA-GG · ÜAK 2-a 20 · ad" satırları. 60 gündür haber yoksa "editöre yaz".
function yoldaSatiri(y) {
  const o = veri.odalar.find(x => x.id === y.oda);
  const odaBtn = o ? `<button type="button" class="oda-ac" data-oda="${kacis(o.id)}" title="${kacis(o.ad)}">${kacis(o.kisaAd || o.ad.replace(/^Akademik · /, ''))}</button>` : '';
  const sure = y.sessiz != null ? (y.sessiz === 0 ? (y.sonOlay === 'haber' ? 'bugün haber' : 'bugün gönderildi') : `${y.sessiz} gün önce ${y.sonOlay === 'haber' ? 'haber' : 'gönderildi'}`) : 'tarih yok';
  return `<li class="yolda-is${y.uyari ? ' yolda-uyari' : ''}" style="--kat:${o ? katRengi(o.kat) : '#8a8378'}">
    <span class="yolda-evre">${kacis(y.evre)}</span> <b>${kacis(y.ad || '(adsız)')}</b>${y.yer ? ` <span class="soluk">· ${kacis(y.yer)}</span>` : ''}
    <span class="yolda-sure">${odaBtn}${odaBtn ? ' · ' : ''}${kacis(sure)}${y.uak ? ` · ÜAK ${kacis(y.uak.madde)} → ${y.uak.puan} puan` : ''}${y.uyari ? ` · <b class="turuncu-yazi">${kacis(y.uyari)}</b>` : ''}${y.hatalar?.length ? `<br><span class="turuncu-yazi">satırı düzelt: ${kacis(y.hatalar.join('; '))}</span>` : ''}</span></li>`;
}
window.ofisYolda = () => ({ liste: veri?.yolda ?? [], satir: yoldaSatiri });
function yoldaKutusu() {
  const l = veri.yolda ?? [];
  if (!l.length) return '';
  const uyari = l.filter(y => y.uyari).length;
  const puan = l.reduce((t, y) => t + (y.uak?.puan ?? 0), 0);
  return `<div class="kutu yolda"><h4>Yolda · ${l.length}</h4><p class="kutu-not">Gönderilmiş, henüz yayımlanmamış çalışmalar${puan ? ` · kabul edilirse ≈ ${puan} ÜAK puanı` : ''}${uyari ? ` · <b class="turuncu-yazi">${uyari} tanesinde 60 gündür haber yok</b>` : ''}.</p><ul>${l.map(yoldaSatiri).join('')}</ul></div>`;
}
// --- Bugün 3 iş (30.11): sunucunun seçtiği adaylardan (gunluk.mjs → bugun3) ilk üçü. "Geç" denen iş bugün için
// gizlenir ve yerine sıradaki aday gelir (bu tarayıcıda; ertesi gün liste sıfırlanır).
let bugunGecilen = { gun: '', anahtarlar: [] };
try { const b = JSON.parse(localStorage.getItem('ofis-bugun-gecilen') ?? 'null'); if (b && typeof b.gun === 'string' && Array.isArray(b.anahtarlar)) bugunGecilen = b; } catch {}
const BUGUN_TUR = { bugun: 'bugün', geciken: 'gecikti', teslim: 'teslim', karar: 'karar', yolda: 'yolda', temas: 'öğrenci', odak: 'odak', devam: 'devam' };
function bugunUcIs() {
  const gun = yerelGun(new Date());
  if (bugunGecilen.gun !== gun) bugunGecilen = { gun, anahtarlar: [] };
  const hepsi = veri.bugun3 ?? [];
  if (!hepsi.length) return '';
  const l = hepsi.filter(a => !bugunGecilen.anahtarlar.includes(a.anahtar)).slice(0, 3);
  const satir = (a, i) => {
    const o = a.oda ? veri.odalar.find(x => x.id === a.oda) : null;
    return `<li class="bugun3-is bugun3-${kacis(a.tur)}" style="--kat:${o ? katRengi(o.kat) : '#8a8378'}"><span class="bugun3-no">${i + 1}</span>
      <div><span class="bugun3-tur">${kacis(BUGUN_TUR[a.tur] ?? a.tur)}</span> ${kacis(a.metin)}
      <small>${o ? `<button type="button" class="oda-ac" data-oda="${kacis(o.id)}" title="Odanın durumunu aç">${kacis(o.kisaAd || o.ad.replace(/^Akademik · /, ''))}</button> · ` : ''}${kacis(a.neden ?? '')}</small></div>
      <button type="button" class="bugun3-gec" data-anahtar="${kacis(a.anahtar)}" title="Bugün için listeden kaldır; yerine sıradaki gelir" aria-label="${kacis(`${i + 1}. işi geç`)}">geç</button></li>`;
  };
  const gecilen = bugunGecilen.anahtarlar.length;
  return `<div class="kutu bugun3"><h4 tabindex="-1">Bugün 3 iş</h4>${l.length ? `<ol>${l.map(satir).join('')}</ol>` : '<p class="kutu-not">Bugünlük öneri kalmadı.</p>'}
    <p class="kutu-not">Ofis'in önerisi: bugünkü ve geciken tarihler, yaklaşan teslimler, kararlar, editöre yazılacaklar, sessiz öğrenciler, odak ve dün kaldığın yer.${gecilen ? ` <button type="button" class="bugun3-sifirla">geçilen ${gecilen} işi geri getir</button>` : ''}</p></div>`;
}
document.addEventListener('click', e => {
  const g = e.target.closest?.('.bugun3-gec, .bugun3-sifirla'); if (!g) return;
  const gun = yerelGun(new Date());
  if (bugunGecilen.gun !== gun) bugunGecilen = { gun, anahtarlar: [] };
  if (g.classList.contains('bugun3-sifirla')) bugunGecilen.anahtarlar = [];
  else if (!bugunGecilen.anahtarlar.includes(g.dataset.anahtar)) bugunGecilen.anahtarlar.push(g.dataset.anahtar);
  depola('ofis-bugun-gecilen', bugunGecilen);
  const kutu = document.querySelector('#bugun .kutu.bugun3');
  if (kutu) {
    const yeni = document.createElement('div'); yeni.innerHTML = bugunUcIs(); kutu.replaceWith(...yeni.childNodes);
    (document.querySelector('#bugun .kutu.bugun3 .bugun3-gec') ?? document.querySelector('#bugun .kutu.bugun3 h4'))?.focus();
  }
});
// --- Danışmanlık izi (30.11): durum dosyalarındaki "son temas · Ad: tarih" ve "sonraki görüşme · Ad: tarih" satırları.
// 14 gündür temas yoksa "sessiz", görüşme günü geçip temas yazılmadıysa "görüşme geçti".
const TEMAS_ETIKET = { gecti: 'görüşme geçti', sessiz: 'sessiz', bilinmiyor: 'tarih okunamadı', planli: 'görüşme planlı', tamam: 'yakın temas' };
function temasKutusu() {
  const l = veri.temas ?? [];
  if (!l.length) return '';
  const dikkat = l.filter(t => ['gecti', 'sessiz', 'bilinmiyor'].includes(t.durum)).length;
  const satir = t => {
    const o = veri.odalar.find(x => x.id === t.oda);
    const odaBtn = o ? `<button type="button" class="oda-ac" data-oda="${kacis(o.id)}" title="${kacis(o.ad)}">${kacis(o.kisaAd || o.ad)}</button>` : '';
    const bilgi = [t.sonTemas ? `son temas ${t.sessizGun === 0 ? 'bugün' : `${t.sessizGun} gün önce`}` : null,
      t.sonraki ? (t.sonrakiGun > 0 ? `görüşme ${t.sonrakiGun} gün sonra` : t.sonrakiGun === 0 ? 'görüşme bugün' : `görüşme ${t.sonraki}`) : null].filter(Boolean).join(' · ');
    return `<li class="temas-${kacis(t.durum)}" style="--kat:${o ? katRengi(o.kat) : '#8a8378'}"><span class="temas-durum">${kacis(TEMAS_ETIKET[t.durum] ?? t.durum)}</span> <b>${kacis(t.ad || 'Öğrenci')}</b> <small>${odaBtn}${odaBtn && bilgi ? ' · ' : ''}${kacis(bilgi)}${t.hatali ? ' · <span class="turuncu-yazi">bir tarih okunamadı ya da ileri tarihli; satırı düzelt</span>' : ''}</small></li>`;
  };
  return `<div class="kutu temas"><h4>Danışmanlık izi · ${l.length}</h4><p class="kutu-not">${dikkat ? `<b class="turuncu-yazi">${dikkat} öğrenciye bakmak gerek.</b> ` : ''}Oda yöneticisi durum dosyasına <code>son temas · Ad: 2026-11-19</code> ve <code>sonraki görüşme · Ad: 2026-12-05</code> yazar.</p><ul>${l.map(satir).join('')}</ul></div>`;
}
// --- Bu hafta (30.11): bugünden başlayan 7 gün; takvim.md, son tarihler, tarihli işler ve metinden tahmin edilen
// tarihler (topla.mjs → takvim.mjs). Geçmiş 14 günde kalan kesin kayıtlar "Geciken" sütununda.
const yerelGun = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function haftaSeridi() {
  const kayit = veri.takvim ?? [];
  const bugun = new Date(); bugun.setHours(0, 0, 0, 0);
  const gunler = Array.from({ length: 7 }, (_, i) => { const d = new Date(bugun); d.setDate(d.getDate() + i); return d; });
  const bugunD = yerelGun(bugun), sonD = yerelGun(gunler[6]);
  const gecikenler = kayit.filter(k => k.kaynak !== 'tahmin' && (k.bitis ?? k.tarih) < bugunD);
  if (!kayit.some(k => (k.bitis ?? k.tarih) >= bugunD && k.tarih <= sonD) && !gecikenler.length) return '';
  const odaAdi = id => { const o = veri.odalar.find(x => x.id === id); return o ? (o.kisaAd || o.ad.replace(/^Akademik · /, '')) : ''; };
  const satir = k => {
    const o = k.oda ? veri.odalar.find(x => x.id === k.oda) : null;
    const etiket = k.kaynak === 'sontarih' ? '<span class="hafta-teslim" title="odanın son tarihi">teslim</span> ' : '';
    const ad = o ? `<button type="button" class="oda-ac" data-oda="${kacis(o.id)}" title="${kacis(o.ad)}">${kacis(odaAdi(o.id))}</button> ` : '';
    return `<li class="hafta-${k.kaynak}" style="--kat:${o ? katRengi(o.kat) : '#8a8378'}" title="${kacis(k.metin)}${k.kaynak === 'tahmin' ? ' (metinden tahmin edilen tarih)' : ''}">${ad}${etiket}${kacis(k.metin)}</li>`;
  };
  const sutun = (baslik, sinif, liste) => `<div class="hafta-gun ${sinif}"><h5>${baslik}</h5>${liste.length ? `<ul>${liste.map(satir).join('')}</ul>` : '<p class="kutu-not">—</p>'}</div>`;
  const GUN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return `<div class="kutu hafta"><h4>Bu hafta</h4>
    <p class="kutu-not">Takvim, son tarihler ve tarihli işler; soluk olanlar metinden tahmin edildi. Ortak tarih <code>takvim.md</code>'ye, odanın tarihli işi durum dosyasına <code>- [ ] 2026-12-03 · iş</code> diye yazılır.</p>
    <div class="hafta-izgara">${gecikenler.length ? sutun('Geciken', 'geciken', gecikenler) : ''}${gunler.map((d, i) => {
      const gd = yerelGun(d);
      const o = kayit.filter(k => k.tarih <= gd && (k.bitis ?? k.tarih) >= gd);
      return sutun(i === 0 ? `Bugün · ${d.getDate()}` : `${GUN[d.getDay()]} ${d.getDate()}`, `${i === 0 ? 'bugun' : ''}${[0, 6].includes(d.getDay()) ? ' haftasonu' : ''}`, o);
    }).join('')}</div></div>`;
}
// Bakım kutusu: kullanıcı açıp kapatmadıkça bellek durumuna göre (null); yalnız elle tıklama kaydedilir
// (innerHTML ile "open" doğan kutu da toggle olayı verir, onu kullanıcı kararı sanmamak için).
let bakimAcik = null;
document.addEventListener('click', e => { const s = e.target.closest?.('details.bakim > summary'); if (s) bakimAcik = !s.parentElement.open; });
// Oturum başlığı: baştaki 👑 / 🏢 simgesi yerine sade "yönetici" etiketi (emoji yok).
function baslikHtml(s) {
  const temiz = String(s.baslik ?? '').replace(/^[👑🏢]\s*/u, '');
  return `${s.tac ? '<span class="yonetici-etiket">yönetici</span> ' : ''}${kacis(temiz)}`;
}

// Klavye: Bugün kutularındaki satırlar ve oda kartları Tab ile seçilir, Enter / Boşluk ile açılır.
// (tabindex ve role şablonlarda verilir; DOM gözlemcisi gerekmez)
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const hedef = e.target.closest?.('#bugun li[data-id], #bina .oda, #bina .dal');
  if (!hedef || e.target !== hedef) return;
  // Ağaç dalında Enter fareyle tıklamayla aynı yoldan gider (dal paneli açar, bölüm kolu proje ağacını açar)
  if (hedef.matches('.dal')) { e.preventDefault(); hedef.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
  e.preventDefault(); cekmeceAcKapa(hedef.dataset.id);
});
function hepsiniCiz() { ozetCiz(); bugunCiz(); binaCiz(); basligiYaz(); }
$('#sira-sende').addEventListener('click', e => {
  const oda = e.target.closest('button.oda-ac');
  if (oda) { e.stopPropagation(); cekmeceAcKapa(oda.dataset.oda); return; }
  const b = e.target.closest('button.gordum, button.ertele'); if (!b) return;
  e.stopPropagation();
  const k = b.dataset.anahtar;
  const siraNo = [...$('#sira-sende').querySelectorAll('li.soru')].indexOf(b.closest('li'));
  // Karar sunucuya da yazılır: Windows hatırlatması gelmez, başka tarayıcıda da gizli kalır.
  const geri = () => { delete ertelenen[k]; gizliSorular.delete(k); depola('ofis-ertelenen', ertelenen); depola('ofis-gorulen', [...gizliSorular]); hepsiniCiz(); yerelKarar('soru', { anahtar: k, islem: 'geri' }); };
  if (b.classList.contains('ertele')) {
    const bitis = b.dataset.sure === '2' ? Date.now() + 2 * 3600e3 : yarinSabah();
    ertelenen[k] = bitis; depola('ofis-ertelenen', ertelenen); hepsiniCiz();
    yerelKarar('soru', { anahtar: k, islem: 'ertele', bitis });
    bildirimGoster(b.dataset.sure === '2' ? `${new Date(bitis).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}'e kadar gizlendi` : 'Yarın sabah 08:00\'e kadar gizlendi', 'Geri al', geri);
  } else {
    gizliSorular.add(k); depola('ofis-gorulen', [...gizliSorular].slice(-300)); hepsiniCiz();
    yerelKarar('soru', { anahtar: k, islem: 'gordum' });
    bildirimGoster('Listeden kaldırıldı', 'Geri al', geri);
  }
  // Klavye odağı kaybolmasın: satır yeniden çizildi; aynı sıradaki (yoksa son) satırın aynı düğmesine geç
  if (e.detail !== 0) return; // fare tıklaması: odak taşınmaz
  const satirlar = [...$('#sira-sende').querySelectorAll('li.soru')];
  const hedef = satirlar[Math.min(siraNo, satirlar.length - 1)];
  const sec = b.classList.contains('ertele') ? `button.ertele[data-sure="${b.dataset.sure ?? ''}"]` : 'button.gordum';
  (hedef?.querySelector(sec) ?? hedef?.querySelector('button') ?? document.querySelector('#tost button'))?.focus({ preventScroll: true });
});

// --- Lejant süzgeci: seçilen durumlardaki masalar (ve onları içeren odalar) görünür; hiçbiri seçili değilse hepsi ---
const filtre = new Set();
try { for (const f of JSON.parse(localStorage.getItem('ofis-filtre') ?? '[]')) filtre.add(f); } catch {}
function masaDurumu(s) {
  const f = Date.now() - s.sonEtkinlik;
  return s.calisiyor ? 'calisiyor' : f < GUN ? 'bugun' : f < 7 * GUN ? 'hafta' : 'eski';
}
function masaUyar(s) {
  const durumlar = [...filtre].filter(f => f !== 'tac' && f !== 'bekliyor');
  if (filtre.has('tac') && !s.tac) return false;
  if (filtre.has('bekliyor') && !siraSende(s)) return false;
  return !durumlar.length || durumlar.includes(masaDurumu(s));
}
// Arama: oda adı, sıradaki işi ya da oturum başlığı (Türkçe büyük/küçük harf duyarsız).
let arama = '';
const kucukTr = s => String(s ?? '').toLocaleLowerCase('tr');
function filtreUygula(o) {
  let oturumlar = filtre.size ? o.oturumlar.filter(masaUyar) : o.oturumlar;
  if (arama) {
    const odaUyar = kucukTr(o.ad).includes(arama) || kucukTr(o.durum?.alanlar?.['sıradaki']).includes(arama);
    if (!odaUyar) oturumlar = oturumlar.filter(s => kucukTr(s.baslik).includes(arama));
  }
  if (!filtre.size && !arama) return o;
  return oturumlar.length ? { ...o, oturumlar } : null;
}
function lejantCiz() {
  for (const b of document.querySelectorAll('#lejant [data-f]')) { b.classList.toggle('secili', filtre.has(b.dataset.f)); b.setAttribute('aria-pressed', filtre.has(b.dataset.f)); }
  $('#lejant').classList.toggle('suzuyor', filtre.size > 0);
  $('#filtre-temizle').hidden = !filtre.size;
}
$('#lejant').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'filtre-temizle') filtre.clear();
  else filtre.has(b.dataset.f) ? filtre.delete(b.dataset.f) : filtre.add(b.dataset.f);
  try { localStorage.setItem('ofis-filtre', JSON.stringify([...filtre])); } catch {}
  lejantCiz(); if (veri) binaCiz();
});
lejantCiz();

function binaCiz() {
  queueMicrotask(guncelYaz); setTimeout(guncelYaz, 800); // görünüm değişince ağaç / 3B başlığındaki "son güncelleme" de dolsun (3B geç yüklenebilir)
  const sessizGoster = $('#sessiz').checked || filtre.size > 0 || !!arama;
  const katlar = new Map();
  for (const ham of veri.odalar) {
    const o = filtreUygula(ham); if (!o) continue;
    if (!sessizGoster && sessizMi(o) && !o.durum?.isler?.some(i => !i.bitti)) continue;
    (katlar.get(o.kat) ?? katlar.set(o.kat, []).get(o.kat)).push(o);
  }
  if (gorunum !== 'agac' && document.body.classList.contains('agac-tam')) window.agacTamEkran?.(false); // ağaç tam ekranı yalnız ağaçta
  // Proje ağacı (bir kitabın / makalenin başlıkları): panelden ya da ?proje=<oda>&p=<sıra> adresinden açılır
  if (gorunum === 'agac' && projeSecimi && typeof window.projeAgaciCiz === 'function') {
    const po = veri.odalar.find(x => x.id === projeSecimi.oda);
    // Proje adla bulunur (yönetici listenin üstüne yeni "# Proje" ekleyince başka projeye kaymasın); ad yoksa sırayla
    const pa = po?.projeAgaclari ?? [];
    let p = projeSecimi.ad ? pa.findIndex(x => x.ad === projeSecimi.ad) : -1;
    if (p < 0 && pa[projeSecimi.p]) p = projeSecimi.p;
    if (p >= 0) { const kaydi = projeSecimi.p !== p || projeSecimi.ad !== pa[p].ad; projeSecimi.p = p; projeSecimi.ad = pa[p].ad; if (kaydi) adresYaz(); window.bina3bBirak?.(); return window.projeAgaciCiz(po, p, $('#bina'), { arama }); }
    projeSecimi = null; adresYaz(); // dosya ya da proje kalktıysa akademik ağaca düş
  }
  if (gorunum === 'agac' && typeof window.agacCiz === 'function') {
    // Ağaç yalnız 03 Akademik katı; masa süzgeçleri burada yok (araç çubuğunda gizli). Arama dalları silmez,
    // uymayanları soluklaştırır (ağacın biçimi sabit kalsın).
    window.bina3bBirak?.();
    window.agacCiz(veri.odalar.filter(o => o.kat === '03'), $('#bina'), { arama });
    if (!document.body.classList.contains('agac-tam')) window.kitaplikCiz?.($('#bina')); // ağacın altında yayımlanmış eserler (kitaplik.js)
    return;
  }
  if (!katlar.size && (filtre.size || arama)) { window.bina3bBirak?.(); $('#bina').innerHTML = '<p class="bos">Bu süzgece uyan masa yok.</p>'; return; }
  if (gorunum === '3b' && typeof window.bina3bCiz === 'function') {
    // 3B'de kat numaraları atlamasın: bütün odaları sessiz olduğu için gizlenen katlar (ör. 05, 07) boş odalarıyla
    // yine çizilir. Süzgeç ya da arama açıkken yalnız uyanlar gösterilir.
    if (!filtre.size && !arama) {
      const eksik = new Set(veri.odalar.filter(o => o.id !== 'lobi' && !katlar.has(o.kat)).map(o => o.kat));
      for (const o of veri.odalar) if (eksik.has(o.kat)) (katlar.get(o.kat) ?? katlar.set(o.kat, []).get(o.kat)).push(o);
    }
    return window.bina3bCiz(katlar);
  }
  window.bina3bBirak?.(); // 3B tam ekrandaysa çık, çekmeceyi sahneden geri al (sahne silinmeden önce)
  if (!katlar.size) { $('#bina').innerHTML = '<p class="bos">Bu süzgece uyan masa yok.</p>'; return; }
  const uyari = gorunum === '3b' ? '<p class="bos">3B görünüm yüklenemedi (arayuz/vendor/three dosyaları eksik olabilir); 2B gösteriliyor.</p>' : '';
  $('#bina').innerHTML = uyari + [...katlar.keys()].sort().map(k => {
    // Sıra, kartın köşesinde yazan zamanla aynı ölçüte göre: senin son mesajın (en yeni önde).
    const odalar = katlar.get(k).sort((a, b) => (senZamani(b) ?? 0) - (senZamani(a) ?? 0));
    return `<div class="kat${acikRenk(katRengi(k)) ? ' acik-kat' : ''}" style="--kat:${katRengi(k)}"><h2><span class="no">${kacis(k)}</span>${kacis(veri.katlar[k] ?? '')}</h2>
      <div class="plan">${odalar.map(odaCiz).join('')}</div></div>`;
  }).join('');
}

// Çekmece kalıcı olmayan bir yan paneldir (aria-modal yok): açıkken de arkadaki oda, masa, ağaç dalı ya da 3B oda
// tıklanabilir ve panel hemen o odanınkiyle değişir (2B, 3B, tam ekran, ağaç). Esc ve × kapatır.
// Kapanınca odak, paneli en son açan satıra / karta döner; dakikalık yenileme o öğeyi yeniden çizmiş olabilir, kimliğinden bulunur.
let cekmeceOncekiOdak = null;
const ARKA = ['header.ust', '#saglik', '#sira-sende', '#karsi', '#bugun', 'nav.arac', '#bina'];
// Eski sürüm arka planı etkisiz (inert) yapıyordu; şimdi hiçbir şey etkisizleşmez. İşlev, 3B'nin çağrısı ve
// önceki sürümden kalmış bir inert durumu temizlemek için duruyor.
function arkaEtkisiz() {
  for (const s of ARKA) { const e = $(s); if (e) e.inert = false; }
  for (const e of document.querySelectorAll('.sahne3b > *')) e.inert = false;
}
// "Yönetici'ye not" taslakları oda başına: göndermeden başka odaya geçince yazılan kaybolmaz, geri dönünce yerinde.
const notTaslak = new Map();
window.cekmeceDurumu = () => arkaEtkisiz(!$('#cekmece').hidden); // ofis3b.js çekmeceyi taşıyınca çağırır
// Odağın yeri, aynı yapı yeniden çizildiğinde bulunabilsin diye bölgesinden itibaren çocuk sırasıyla tutulur
// (aynı oda birkaç kutuda geçtiği için data-id tek başına yetmez).
const ODAK_ALANLARI = '#sira-sende, #karsi, #bugun, #bina';
function odakYolu(el) {
  const alan = el?.closest?.(ODAK_ALANLARI); if (!alan || el === alan) return null;
  // Devir listesi yenilenince sırası değişebilir; satırı ve düğmesini not kimliğinden bul.
  if (el.dataset?.not) return { alan: alan.id, not: el.dataset.not, sinif: el.classList.contains('devir-yeniden') ? 'devir-yeniden' : 'satir-ac' };
  if (el.matches('.devir-notlari > summary')) return { alan: alan.id, devirBasligi: true };
  if (el.matches('.bugun3-gec')) return { alan: alan.id, bugun3: el.dataset.anahtar };
  const yol = [];
  for (let e = el; e !== alan; e = e.parentElement) yol.unshift([...e.parentElement.children].indexOf(e));
  return { alan: alan.id, yol, id: el.dataset?.id ?? el.dataset?.oda ?? null };
}
function yoldanBul(y) {
  if (!y) return null;
  let e = document.getElementById(y.alan);
  if (y.devirBasligi) return e?.querySelector('.devir-notlari > summary');
  if (y.bugun3) return e?.querySelector(`.bugun3-gec[data-anahtar="${CSS.escape(y.bugun3)}"]`) ?? e?.querySelector('.kutu.bugun3 h4');
  if (y.not) {
    const sec = `[data-not="${CSS.escape(y.not)}"]`;
    return e?.querySelector(`.${y.sinif}${sec}`) ?? e?.querySelector(`.satir-ac${sec}`) ?? e?.querySelector('.devir-notlari > summary');
  }
  for (const i of y.yol) { e = e?.children[i]; if (!e) break; }
  const uygun = e && (!y.id || (e.dataset.id ?? e.dataset.oda) === y.id);
  return uygun ? e : (y.id ? document.querySelector(`#${y.alan} [data-id="${CSS.escape(y.id)}"]`) : null);
}
$('#cekmece').addEventListener('input', e => {
  const f = e.target.closest('#not-formu'); if (!f || e.target.name !== 'metin') return;
  if (e.target.value.trim()) notTaslak.set(f.dataset.id, e.target.value); else notTaslak.delete(f.dataset.id);
});
function cekmeceKapat() {
  $('#cekmece').hidden = true; arkaEtkisiz(); window.ofis3bSec?.(null);
  const o = cekmeceOncekiOdak; cekmeceOncekiOdak = null;
  if (o?.el.isConnected) o.el.focus();
  else yoldanBul(o?.yol)?.focus();
}
// Kullanıcı bir odaya / masaya / dala / 3B odaya tıklayınca: o odanın paneli zaten açıksa kapanır, değilse açılır
// (başka odanınki açıksa ona geçer). Panelin kendi içindeki yenilemeler (not, odak, evre) cekmeceAc'ı doğrudan çağırır.
// Kapatma tıklanan ÖĞEYE bağlıdır (kaynak): aynı odanın başka bir dalına (ör. bir makaleden ötekine, bölüm 1 → bölüm 2)
// tıklamak paneli kapatmaz, açık bırakır.
let cekmeceOdasi = null, cekmeceKaynak = null;
function cekmeceAcKapa(id, kaynak = id) {
  if (!$('#cekmece').hidden && cekmeceOdasi === id && cekmeceKaynak === kaynak) { cekmeceKapat(); return; }
  cekmeceAc(id); cekmeceKaynak = kaynak;
}
window.cekmeceAcKapa = cekmeceAcKapa; // ofis3b.js (modül) kullanır
// Dakikalık yenilemede açık panel de tazelenir (sorular, oturumlar, bellek); içinde yazı yazılıyorsa dokunulmaz.
function cekmeceTazele() {
  const c = $('#cekmece'); if (c.hidden || !cekmeceOdasi) return;
  if (!veri.odalar.some(x => x.id === cekmeceOdasi)) { cekmeceKapat(); return; }
  if (c.contains(document.activeElement) && /TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName)) return;
  const SEC = 'button, a, select, summary';
  const kaydir = c.scrollTop, odakYol = c.contains(document.activeElement) ? [...c.querySelectorAll(SEC)].indexOf(document.activeElement) : -1;
  const acikKatlar = [...c.querySelectorAll('details')].map(d => d.open); // "Biten (n)" açıksa açık kalsın
  cekmeceAc(cekmeceOdasi, { yenile: true });
  [...c.querySelectorAll('details')].forEach((d, i) => { if (acikKatlar[i]) d.open = true; });
  c.scrollTop = kaydir;
  if (odakYol >= 0) [...c.querySelectorAll(SEC)][odakYol]?.focus({ preventScroll: true }); // klavye odağı aynı yerde kalsın
}
function cekmeceAc(id, { yenile = false } = {}) {
  const o = veri.odalar.find(x => x.id === id); if (!o) return;
  // panelin kendi düğmeleri (odak, evre, not) aynı odayı yeniden çizer; kaynak (hangi dal açtı) korunur
  if (!yenile && ($('#cekmece').hidden || cekmeceOdasi !== id)) cekmeceKaynak = id;
  cekmeceOdasi = id;
  if (!yenile) window.ofis3bSec?.(id); // 3B'de bu oda vurgulansın
  // 3B alt not çubuğu da bu odayı seçsin
  const sec = document.querySelector('.yonetici-cubugu select[name=oda]');
  if (sec && [...sec.options].some(x => x.value === id)) sec.value = id;
  const d = o.durum;
  const gelen = [...(o.gelen ?? [])].reverse();
  const alanlar = d ? Object.entries(d.alanlar).map(([k, v]) => `<dt>${kacis(k)}</dt><dd>${kacis(v)}</dd>`).join('') : '';
  // Açık işler üstte; bitenler katlı "Biten (n)" altında (uzun bitmiş listeler açık işleri aşağı itmesin)
  const isSatir = i => `<li class="${i.bitti ? 'bitti' : ''}">${i.bitti ? '☑' : '☐'} <span class="ad">${kacis(i.metin)}</span></li>`;
  const acikIsler = (d?.isler ?? []).filter(i => !i.bitti), bitenIsler = (d?.isler ?? []).filter(i => i.bitti);
  const isler = d?.isler?.length
    ? (acikIsler.length ? `<ul class="liste">${acikIsler.map(isSatir).join('')}</ul>` : '<p class="bos">Açık iş yok.</p>')
      + (bitenIsler.length ? `<details class="biten-isler"><summary>Biten (${bitenIsler.length})</summary><ul class="liste">${bitenIsler.map(isSatir).join('')}</ul></details>` : '')
    : '<p class="bos">İş listesi yok.</p>';
  const oturumlar = o.oturumlar.map(s => `<li${s.bekliyor ? ' class="soru-var"' : ''}><i class="${masaSinifi(s)}"></i><span class="ad"><a href="${oturumBag(s)}" title="Claude uygulamasında aç">${baslikHtml(s)}</a>${s.bekliyor ? `<q>${kacis(s.bekliyor.metin)} <span class="soluk">· ${goreli(s.bekliyor.zaman)}</span></q>` : ''}</span><span class="mb" title="Kayıt dosyası boyutu">${s.kayitMB ? s.kayitMB + ' MB kayıt' : ''}</span><span class="mb bellek-mb" title="Bu oturumun sürecinin şu an tuttuğu bellek">${s.bellekMB ? `${s.bellekMB} MB bellek` : ''}</span><span class="mb">${goreli(s.sonEtkinlik)}</span></li>`).join('');
  const yas = durumYasi(o);
  $('#cekmece-ic').innerHTML = `
    <h2 id="cekmece-baslik">${kacis(o.ad)}</h2>
    ${projeler(o).length > 1 ? `<div class="projeler" style="--kat:${katRengi(o.kat)}"><span class="soluk">Projeler:</span> ${projeler(o).map(p => `<span class="proje">${kacis(p)}</span>`).join('')}</div>` : ''}
    ${o.projeAgaclari?.length ? `<div class="proje-agac-dugmeleri">${o.projeAgaclari.map((p, i) => `<button type="button" class="proje-agac-dugme" data-oda="${kacis(o.id)}" data-p="${i}" title="${kacis(p.ad)}: bölümler ve alt başlıklar, evreleriyle">Proje ağacı${o.projeAgaclari.length > 1 ? `: ${kacis(p.ad)}` : ''} <span class="soluk">· ${p.bolumler.length} bölüm</span></button>`).join('')}${(() => { const h = window.agacDalHedefleri?.(o) ?? []; return h.map(x => `<button type="button" class="dal-odak-dugme" data-anahtar="${kacis(x.anahtar)}" title="Akademik ağaçta bu dalı odağa al: bölümler dalın iki yanına kol olarak açılır">⋔ Dalda aç${h.length > 1 ? `: ${kacis(x.ad)}` : ''}</button>`).join(''); })()}</div>` : ''}
    ${o.id !== 'lobi' ? `<button type="button" class="odak-dugme${odakOdalar.has(o.id) ? ' secili' : ''}" data-id="${kacis(o.id)}">${odakOdalar.has(o.id) ? '★ Odaktan çıkar' : '☆ Odağa al'}</button>` : ''}
    <p class="soluk">Kat ${kacis(o.kat)} · ${o.oturumlar.length} açık, ${o.arsivSayisi} arşivlenmiş oturum · senin son mesajın: ${senGoreli(o)}${o.bellekMB ? ` · bellekte ${gb(o.bellekMB)} (${o.oturumlar.filter(s => s.bellekMB).length} süreç)` : ''}</p>
    ${o.kat === '03' && window.AGAC_EVRE && !(o.calismalar?.length && !['durum', 'kullanici'].includes(o.evreKaynak)) ? `<label class="evre-sec">Ağaçtaki evre <select data-id="${kacis(o.id)}">${Object.entries(window.AGAC_EVRE).map(([k, e]) => `<option value="${k}"${o.evre === k ? ' selected' : ''}>${e.ad} · ${e.uzun}</option>`).join('')}</select></label><span class="soluk evre-kaynak">${o.evreKaynak === 'tahmin' ? 'tahmin (henüz kimse seçmedi)' : o.evreKaynak === 'durum' ? `yöneticinin durum dosyasından${o.evreTarih ? ` · ${onceMetni(Date.parse(o.evreTarih))}` : ''}; buradan seçersen seninki geçerli olur (yönetici yeniden yazana dek)` : `${kacis(o.evreKaynak)}${o.evreTarih ? ` · ${onceMetni(Date.parse(o.evreTarih))}` : ''}`}${o.evreNot ? ` · ${kacis(o.evreNot)}` : ''}</span>${o.calismalar?.length ? ` <span class="soluk evre-kaynak">Bu odadaki ayrı çalışmaların (${kacis(o.calismalar.map(c => c.ad).join(', '))}) evresini yönetici durum dosyasına yazar; buradaki seçici odanın kendi dalı içindir.</span>` : ''}` : o.kat === '03' && o.calismalar?.length ? `<span class="soluk evre-kaynak">Bu odanın dalları ayrı çalışmalar (${kacis(o.calismalar.map(c => c.ad).join(', '))}); evrelerini yönetici durum dosyasına yazar ("evre · Ad:" satırları).</span>` : ''}
    <h4>Durum${yas != null ? ` <span class="${yas >= 3 ? 'bayat-not' : ''}">· ${yas === 0 ? 'bugün' : `${yas} gün önce`} güncellendi</span>` : ''}</h4>
    ${d ? (alanlar ? `<dl class="alanlar">${alanlar}</dl>` : '') : `<p class="bos">Durum dosyası yok: <span class="yol">${kacis(o.durumDosyasi ?? '')}</span></p>`}
    ${d ? `<h4>İşler</h4>${isler}` : ''}
    ${d?.notlar?.length ? `<h4>Notlar</h4><p style="font-size:13px;white-space:pre-line">${kacis(d.notlar.join('\n'))}</p>` : ''}
    ${o.durumDosyasi ? `<h4>Yönetici'ye not</h4>
    <form id="not-formu" data-id="${kacis(o.id)}">
      <textarea name="metin" rows="3" maxlength="1000" placeholder="Yöneticinin bir dahaki açılışta okuyacağı not…" required></textarea>
      <div class="form-alt"><span class="soluk" id="not-sonuc">Dosyaya yazılır; oturum başlatmaz.</span><button type="submit">Not düş</button></div>
    </form>
    ${gelen.length ? `<ul class="liste gelen">${gelen.map(g => `<li class="${g.okundu ? 'bitti' : ''}">${g.okundu ? '☑' : '☐'} <span class="ad">${kacis(g.metin)}</span></li>`).join('')}</ul>` : ''}` : ''}
    <h4>Masalar (oturumlar)</h4>
    ${oturumlar ? `<ul class="liste">${oturumlar}</ul><p class="soluk ipucu">Başlığa tıklayınca oturum Claude uygulamasında açılır.</p>` : '<p class="bos">Açık oturum yok.</p>'}
    <h4>Klasörler</h4>
    ${o.klasorler.map(k => `<div class="klasor"><span class="yol">${kacis(k)}</span><button type="button" class="ac" data-klasor="${kacis(k)}">Aç</button></div>`).join('') || '<p class="bos">—</p>'}
    <h4>Durum dosyası</h4><div class="yol">${kacis(o.durumDosyasi ?? '—')}</div>`;
  const taslak = notTaslak.get(o.id);
  const ta = $('#not-formu textarea'); if (ta && taslak) ta.value = taslak;
  const c = $('#cekmece');
  if (yenile) return; // tazeleme: odak, kaydırma ve "paneli açan öğe" değişmez
  // Paneli açan öğe (ilk açılışta ya da panel açıkken arkadan başka bir odaya geçilince) hatırlanır; panelin içi değil.
  const a = document.activeElement;
  if (a && a !== document.body && !c.contains(a)) cekmeceOncekiOdak = { el: a, yol: odakYolu(a) };
  else if (c.hidden) cekmeceOncekiOdak = null;
  c.hidden = false; arkaEtkisiz();
  c.scrollTop = 0;
  $('#kapat').focus({ preventScroll: true });
}

// Oturum bağlantıları: tarayıcı claude:// adresini engelleyebildiği için açmayı yerel sunucu yapar.
// Sayfadaki bütün claude:// bağlantıları (Sıra sende, çekmece, 3B balonları, Dikkat) bu yoldan geçer.
// Kısa bilgi kutusu; eylem verilirse yanında bir düğme (ör. "Geri al") çıkar ve 6 sn kalır.
function bildirimGoster(metin, eylemAdi, eylem, sure) {
  let t = $('#tost');
  if (!t) { t = document.createElement('div'); t.id = 'tost'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); }
  // 3B tam ekranda bilgi kutusu sahnenin içinde olmalı (tam ekran öğesinin dışı hiç çizilmez).
  const kap = document.fullscreenElement ?? document.querySelector('.sahne3b.tam-pencere') ?? document.body;
  if (t.parentElement !== kap) kap.appendChild(t);
  t.textContent = metin;
  if (eylem) {
    const d = document.createElement('button'); d.type = 'button'; d.textContent = eylemAdi;
    d.onclick = () => { eylem(); t.classList.remove('gorunur'); };
    t.append(' ', d);
  }
  t.classList.add('gorunur');
  clearTimeout(t._z); t._z = setTimeout(() => t.classList.remove('gorunur'), sure ?? (eylem ? 6000 : 2600));
}
async function oturumuAc(id) {
  try { await postla('oturum', { id }); bildirimGoster('Claude uygulamasında açılıyor…'); }
  catch (h) { bildirimGoster(`Açılamadı: ${h.message}`); }
}
// 28.11: bağlantıyı Chrome'un kendisi açar (preventDefault yok). Tıklamayı alan öndeki süreç olduğu için Windows,
// açılan Claude'un öne gelmesine izin verir; sunucu üzerinden açınca Claude yalnız yanıp sönüyor ya da bir an gelip
// geri gidiyordu (ikinci görüş de aynı teşhis). İlk seferde Chrome "Claude açılsın mı?" diye sorar: "bu site için her zaman izin ver".
// Sunucudaki /oturum ucu yedek olarak durur (oturumuAc), ama tıklamada kullanılmaz.
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="claude://"]'); if (!a) return;
  e.stopPropagation(); // öbür pano işleyicileri (panel aç-kapa) tetiklenmesin
}, true);

$('#cekmece').addEventListener('click', e => {
  const d = e.target.closest('button.odak-dugme'); if (!d) return;
  const id = d.dataset.id;
  if (odakOdalar.has(id)) odakOdalar.delete(id);
  else {
    if (odakOdalar.size >= ODAK_EN_COK) { bildirimGoster(`En çok ${ODAK_EN_COK} oda odakta olabilir; önce birini çıkar.`); return; }
    odakOdalar.add(id);
  }
  depola('ofis-odak-odalar', [...odakOdalar]);
  yerelKarar('odak', { odalar: [...odakOdalar] }).then(() => yukle(true)); // bütün tarayıcılarda ve telefonda ortak; "Bugün 3 iş" yenilensin
  hepsiniCiz(); cekmeceAc(id);
  $('#cekmece button.odak-dugme')?.focus({ preventScroll: true }); // odak düğmede kalsın (× düğmesine atlamasın)
});
$('#ara')?.addEventListener('input', e => { arama = kucukTr(e.target.value.trim()); if (veri) binaCiz(); });
document.addEventListener('keydown', e => { if (e.key === '/' && !document.fullscreenElement && !document.querySelector('.sahne3b.tam-pencere') && !document.body.classList.contains('agac-tam') && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') { e.preventDefault(); $('#ara')?.focus(); } });

async function postla(yol, govde) {
  const y = await fetch(yol, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(govde) });
  const j = await y.json().catch(() => ({}));
  if (!y.ok) throw new Error(j.hata ?? `hata ${y.status}`);
  return j;
}

$('#cekmece').addEventListener('click', async e => {
  const d = e.target.closest('button.ac'); if (!d) return;
  d.disabled = true;
  try { await postla('ac', { klasor: d.dataset.klasor }); d.textContent = 'Açıldı'; }
  catch (h) { d.textContent = h.message; }
  setTimeout(() => { d.disabled = false; d.textContent = 'Aç'; }, 2500);
});
$('#cekmece').addEventListener('submit', async e => {
  const f = e.target.closest('#not-formu'); if (!f) return;
  e.preventDefault();
  const metin = f.metin.value.trim(); if (!metin) return;
  const dugme = f.querySelector('button'); dugme.disabled = true;
  let j;
  // İstek kimliği: yanıt kaybolup form yeniden gönderilirse sunucu aynı notu ikinci kez yazmaz (metin değişirse yeni kimlik)
  if (f.dataset.kimlikMetin !== metin) { f.dataset.kimlik = crypto.randomUUID(); f.dataset.kimlikMetin = metin; }
  try { j = await postla('not', { oda: f.dataset.id, metin, kimlik: f.dataset.kimlik }); }
  catch (h) { $('#not-sonuc').textContent = h.message; dugme.disabled = false; return; }
  notTaslak.delete(f.dataset.id); // gönderildi; taslak geri gelmesin
  delete f.dataset.kimlik; delete f.dataset.kimlikMetin;
  // Not yazıldı; yenileme başarısız olsa da formu bir daha gönderilebilir bırakma (çift not olmasın).
  if (await yukle(true)) { cekmeceAc(f.dataset.id); $('#not-formu textarea')?.focus({ preventScroll: true }); } else { f.metin.value = ''; dugme.disabled = false; }
  const s = $('#not-sonuc'); if (s) s.textContent = `Not düşüldü: ${j.dosya}`;
  // Yanlış odaya ya da yazım hatasıyla düştüyse 6 sn içinde geri alınabilir (yalnız okunmamış o satır silinir).
  const oda = f.dataset.id;
  // Yinelenen istek (ilk yanıt kaybolmuştu): sunucu satırı saklamaz, geri alma sunulmaz (not çekmecede görünür)
  if (!j.satir) { bildirimGoster('Not zaten düşülmüştü'); return; }
  bildirimGoster('Not düşüldü', 'Geri al', async () => {
    try { const g = await postla('not-geri', { oda, satir: j.satir }); bildirimGoster(g?.iptal ? `Geri alma istendi (${j.tekKip ? 'ana bilgisayar' : "Windows Ofis'i"} uygulayacak)` : 'Not geri alındı'); if (await yukle(true) && !$('#cekmece').hidden) cekmeceAc(oda); }
    catch (h) { bildirimGoster(`Geri alınamadı: ${h.message}`); }
  }, (j.devir ?? macta()) ? 55000 : undefined); // devir notunu sunucu 60 sn içinde geri alabilir
});

// Veri gelmezse (sunucu yeniden başlıyor, hata) eski veri yerinde kalır ama üstte "eski" uyarısı çıkar.
let sonBasari = 0;
async function yukle(tazele = false) {
  let yeni;
  try {
    const y = await fetch('veri.json' + (tazele ? '?tazele=1' : ''));
    if (!y.ok) throw new Error(`sunucu ${y.status}`);
    yeni = await y.json();
  } catch (h) {
    const k = $('#saglik');
    if (k) { k.hidden = false; k.innerHTML = `<b>Ofis'in kendisi:</b> veri alınamadı (${kacis(h.message)})${sonBasari ? `; gördüğün ${goreli(sonBasari)} önceki durum` : ''}. Sunucu kapalıysa masaüstündeki Ofis kısayolunu çalıştır.`; }
    if (tazele) bildirimGoster('Yenilenemedi: sunucuya ulaşılamadı');
    return false;
  }
  veri = yeni; sonBasari = Date.now();
  // Dakikalık yenileme klavye odağını kaybettirmesin: odaktaki satır / kart / düğme yeniden çizildikten sonra bulunur.
  const yol = odakYolu(document.activeElement);
  selamla(); saglikCiz(); try { karsiCiz(); } catch (h) { console.error('şerit çizilemedi:', h); } ozetCiz(); bugunCiz(); binaCiz(); basligiYaz(); guncelYaz(); cekmeceTazele();
  if (yol && !document.activeElement?.closest?.(ODAK_ALANLARI)) yoldanBul(yol)?.focus({ preventScroll: true });
  ayarEsitle();
  return true;
}

// Ofis'in kendi sağlığı: ölçümler beklenmedik biçimde boş ya da eskiyse üstte uyarı (topla.mjs → saglikDenetimi).
function saglikCiz() {
  const u = veri.saglik?.uyarilar ?? [];
  const k = $('#saglik'); if (!k) return;
  k.hidden = !u.length;
  k.innerHTML = u.length ? `<b>Ofis'in kendisi:</b> ${u.map(kacis).join(' · ')}` : '';
}

// İki bilgisayar (devir.mjs): öbür bilgisayarda son 7 günde çalışılan odalar ve devir notlarının durumu.
// Eski sunucu (devir alanı yok) için şerit gizli kalır. Satıra tıklamak o odanın panelini açar.
const DEVIR_DURUM = { bekliyor: ['bekliyor', "Windows Ofis'i henüz almadı (Windows kapalı ya da OneDrive eşitlemedi)"],
  aktarildi: ['yöneticide', 'Yöneticinin gelen notlarına düştü, henüz okunmadı (geç gelen geri alma burada kalır)'], islendi: ['işlendi', 'Yönetici okudu ([x])'], silindi: ['silindi', 'Satır [x] yapılmadan kayboldu: yönetici sildi ya da görmemiş olabilir'],
  'oda-yok': ['odası yok', "Bu oda Windows'taki eşlemede bulunamadı (eşleme gelince yeniden denenir)"],
  iptal: ['geri alındı', 'Not geri alındı'], 'iptal-istendi': ['geri alınıyor', "Geri alma istendi; Windows Ofis'i uygulayacak"] };
let devirNotlariAcik = false;
// Sunucu önizlemeyi harf sınırında keser ("… Codex bölümü 05:56'da ha…"); son yarım kelime atılır.
// (Baştan kelime ortasında başlayan özet sunucudan öyle geliyor: devir.mjs'deki özet çıkarımı; burada düzeltilmez.)
const kelimedeKes = t => { t = String(t ?? ''); if (!t.endsWith('…')) return t; const g = t.slice(0, -1), b = g.lastIndexOf(' '); return b > g.length * 0.6 ? `${g.slice(0, b).replace(/[\s,;:·—-]+$/, '')}…` : t; };
try { devirNotlariAcik = localStorage.getItem('ofis-devir-notlari-acik') === 'true'; } catch {}
function karsiCiz() {
  const k = $('#karsi'); if (!k) return;
  const d = veri.devir;
  // Tek kip uyarısı kalıcı bir durum kabında (index.html): yalnız metni değişir, ekran okuyucu her dakika yeniden okumaz.
  const u = $('#karsi-uyari'), uyari = d?.uyari ?? '';
  if (u && u.textContent !== uyari) u.textContent = uyari;
  const odalar = (d?.karsi?.odalar ?? []).filter(o => Date.now() - o.son < 7 * GUN);
  const notlar = (d?.notlar ?? []).slice(0, 5);
  if (!d || (!odalar.length && !notlar.length && !(veri.vekilOnerisi?.ac?.length || veri.vekilOnerisi?.cikar?.length))) { k.hidden = true; k.innerHTML = ''; return; }
  k.hidden = false;
  const bilinen = id => veri.odalar.some(o => o.id === id);
  // Öbür bilgisayar 30 dk'da bir "açığım" yazar; 60 dk'dır ses yoksa kapalı ya da eşitleme durmuş: "çalışılıyor" gösterilmez.
  // Eşik sunucudakiyle aynı (makine.mjs → NABIZ_TAZE): pano ile tek kip askısı aynı anda "açık" desin.
  const karsiT = Date.parse(d.karsi?.guncellendi ?? 0) || 0, karsiTaze = Date.now() - karsiT < 60 * 60e3;
  // Satır düz <li>; odayı açan ayrı, gerçek bir düğme (içinde başka düğme olan role="button" kalmasın).
  // Odası bilinmeyen satırda ad düz yazı kalır. Not satırlarında düğme not kimliğini taşır (odak yenilemeden sonra geri bulunur).
  const ac = (id, ad, not = null) => bilinen(id) ? `<button type="button" class="satir-ac" data-id="${kacis(id)}"${not ? ` data-not="${kacis(not)}"` : ''} aria-label="${kacis(`${ad}: odayı aç`)}">${kacis(ad)}</button>` : `<b>${kacis(ad)}</b>`;
  const satir = (id, ic, not = null) => `<li${bilinen(id) ? ` data-satir="${kacis(id)}"` : ''}${not ? ` data-not-satir="${kacis(not)}"` : ''}>${ic}</li>`;
  const sol = odalar.length ? `<div><h3>${d.karsiAdi === 'Mac' ? "💻 Mac'te" : "🖥 Windows'ta"} son çalışmalar
      <span class="soluk">· ${karsiTaze ? `${goreli(karsiT)} önce eşitlendi` : `${goreli(karsiT)}'dır haber yok (kapalı ya da OneDrive eşitlemiyor)`}</span></h3>
    <ul>${odalar.slice(0, 6).map(o => satir(o.id, `${ac(o.id, o.ad)} <span class="soluk">${goreli(o.son)} önce${o.calisan && karsiTaze ? ' · çalışılıyor' : ''}${o.vekil ? ' · 🛟' : ''}</span>${o.sonBaslik ? ` — ${kacis(o.sonBaslik)}` : ''}`)).join('')}</ul></div>` : '';
  const giden = d.tekKip || d.makine === 'mac';
  const sag = notlar.length ? `<details class="devir-notlari"${devirNotlariAcik ? ' open' : ''}>
    <summary>${d.tekKip ? 'Giden devir notları' : giden ? "Windows'a giden devir notları" : "Mac'ten gelen devir notları"} · ${notlar.length}</summary>
    <ul>${notlar.map(n => { const [ad, ip] = Object.hasOwn(DEVIR_DURUM, n.durum) ? DEVIR_DURUM[n.durum] : ['bilinmiyor', '']; return satir(n.oda,
      `<span class="devir-durum ${kacis(n.durum)}" title="${kacis(d.tekKip && n.durum === 'bekliyor' ? 'Ana bilgisayar henüz aktarmadı' : ip)}">${kacis(ad)}</span> ${ac(n.oda, n.odaAd || n.oda, n.id)} <span class="soluk">${goreli(Date.parse(n.zaman))} önce</span>${n.durum === 'silindi' && giden ? ` <button type="button" class="devir-yeniden" data-not="${kacis(n.id)}">yeniden gönder</button>` : ''} — ${kacis(kelimedeKes(n.ozet))}`, n.id); }).join('')}</ul></details>` : '';
  // Mac: vekili olmayan sık odalar ve uzun süredir boşta duran vekiller (vekil.mjs; haftalık bakım da aynı kuralı kullanır)
  const vo = veri.vekilOnerisi;
  const alt = vo && (vo.ac.length || vo.cikar.length) ? `<div class="vekil-onerisi"><h3>🛟 Vekil önerisi <span class="soluk">· haftalık bakım bunları kendiliğinden yapar</span></h3>
    ${vo.ac.length ? `<p>Sık kullanılıyor, vekili yok: ${vo.ac.map(x => `<b>${kacis(x.baslik.replace(/^🛟\s*|\s*·\s*Vekil$/g, ''))}</b> <span class="soluk">(${Math.round(x.dk / 60 * 10) / 10} sa)</span>`).join(', ')}</p>` : ''}
    ${vo.cikar.length ? `<p>21 gündür boşta (sabitten çıkabilir): ${vo.cikar.map(x => kacis(x.baslik)).join(', ')}</p>` : ''}</div>` : '';
  k.innerHTML = sol + sag + alt;
  if (alt) k.hidden = false;
}
$('#karsi')?.addEventListener('click', async e => {
  const baslik = e.target.closest('details.devir-notlari > summary');
  if (baslik) { devirNotlariAcik = !baslik.parentElement.open; depola('ofis-devir-notlari-acik', devirNotlariAcik); return; }
  const yb = e.target.closest('button.devir-yeniden');
  if (yb) { e.stopPropagation(); yb.disabled = true;
    try { await postla('devir-yeniden', { id: yb.dataset.not }); bildirimGoster(`Not yeniden gönderildi (${veri.devir?.tekKip ? 'ana bilgisayar' : 'Windows Ofis'} yöneticiye aktaracak)`); await yukle(true); }
    catch (h) { bildirimGoster(`Gönderilemedi: ${h.message}`); yb.disabled = false; }
    return; }
  // Düğme klavyeyle de tıklanır (Enter/Boşluk); fareyle satırın boş yerine tıklamak da odayı açar.
  const ac = e.target.closest('button.satir-ac') ?? e.target.closest('li[data-satir]');
  if (ac) cekmeceAc(ac.dataset.id ?? ac.dataset.satir); });

// Sekme başlığı: önce cevabını bekleyen sayısı, sonra çalışan masa. Ör. "(3) Ofis · 2 masa"
// Odak modunda sayı gösterilmez (sekme de dikkat çekmesin).
function basligiYaz() {
  const sira = sessizBitis > Date.now() ? 0 : siraSendeListesi().length;
  const calisan = veri.odalar.reduce((t, x) => t + x.calisan, 0);
  document.title = `${sira ? `(${sira}) ` : ''}Ofis${calisan ? ` · ${calisan} masa` : ''}`;
}

// --- Ofis sana gelsin: Windows bildirimlerini Ofis sunucusu gösterir (sayfa kapalıyken de).
// Tarayıcı bildirimi kullanılmaz: Claude uygulamasının içindeki tarayıcıda çalışmıyor. Bu düğme yalnız açıp kapar.
let bildirimAcik = true;
function bildirimDugmesi() {
  const d = $('#bildirim'); if (!d) return;
  d.hidden = false;
  d.textContent = bildirimAcik ? 'Bildirim: açık' : 'Bildirim: kapalı';
  d.setAttribute('aria-pressed', String(bildirimAcik));
  d.title = bildirimAcik ? 'Bir soru 30 dk cevapsız kalınca Windows hatırlatması gelir. Kapatmak için tıkla.' : 'Windows bildirimleri kapalı. Açmak için tıkla (bir deneme bildirimi gelir).';
}
// Odak modu: seçilen süre boyunca Windows bildirimi gelmez (ders, toplantı, ekran paylaşımı, derin çalışma).
let sessizBitis = 0;
function odakCiz() {
  const s = $('#odak'); if (!s) return;
  const aktif = sessizBitis > Date.now();
  const saat = aktif ? new Date(sessizBitis).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
  s.innerHTML = `<option value="" selected hidden>${aktif ? `Odak modu · ${saat}'e kadar` : 'Odak modu'}</option>
    <option value="60">1 saat sessiz</option><option value="120">2 saat sessiz</option><option value="180">3 saat sessiz</option>
    ${aktif ? '<option value="0">Odak modunu bitir</option>' : ''}`;
  s.classList.toggle('aktif', aktif);
  // Odak modunda sayfa da sakinleşir: yanıp sönen halkalar durur, sekmede soru sayısı görünmez.
  document.body.classList.toggle('odak-acik', aktif);
  window.ofis3bUyandir?.();
  if (veri) basligiYaz();
  s.title = aktif ? 'Bu saate kadar bildirim gelmez, sayfada yanıp sönme durur; bitince hâlâ bekleyen sorular tek bir hatırlatmayla gelir.' : 'Ders, toplantı ya da derin çalışma için bildirimleri ve sayfadaki hareketi sustur.';
}
$('#odak')?.addEventListener('change', async e => {
  const dk = e.target.value; if (dk === '') return;
  try { const a = await postla('ayar', { sessizDk: Number(dk) }); sessizBitis = a.sessizBitis ?? 0; odakCiz();
    bildirimGoster(Number(dk) ? 'Odak modu: bildirimler susturuldu' : 'Odak modu bitti'); }
  catch (h) { bildirimGoster(`Olmadı: ${h.message}`); odakCiz(); }
});
setInterval(() => { if (!document.hidden) odakCiz(); }, 60_000);
// Sunucudaki "gördüm / ertele" kararları bu tarayıcınınkilerle birleşir (başka tarayıcıda verilen karar da geçerli).
// Dakikalık yenilemede de yapılır (başka tarayıcıda verilen karar birkaç dakikada buraya da gelir). İlk seferde, yalnız bu
// tarayıcıda kalmış eski "gördüm" kararları (sunucu tutmaya başlamadan önceki) sunucuya bir kez gönderilir.
// Yerel değişiklik sayacı: eşitleme isteği yoldayken tıklanan bir karar, eski sunucu yanıtıyla geri alınmasın.
let yerelDegisiklik = 0;
function yerelKarar(yol, govde) {
  yerelDegisiklik++;
  return postla(yol, govde).catch(h => bildirimGoster(`Sunucuya yazılamadı: ${h.message}; sayfa yenilenince geri dönebilir`));
}
let ayarImza = '';
async function ayarEsitle() {
  const sayac = yerelDegisiklik;
  let a; try { a = await (await fetch('ayar')).json(); } catch { return; }
  if (sayac !== yerelDegisiklik) return; // arada yerel bir karar verildi; bir sonraki eşitleme alır
  bildirimAcik = a.bildirim !== false; sessizBitis = a.sessizBitis ?? 0; bildirimDugmesi(); odakCiz();
  const sunucuda = new Set(a.gorulen ?? []);
  if (!Array.isArray(a.gorulen)) { // sunucu henüz hiç tutmamışsa (bir kez): bu tarayıcının eski kararları gönderilir
    const simdi = Date.now();
    for (const k of gizliSorular) if (!sunucuda.has(k) && simdi - Number(k.split('|')[1]) < SORU_OMRU) { sunucuda.add(k); postla('soru', { anahtar: k, islem: 'gordum' }).catch(() => {}); }
  }
  // İlk göçten sonra tek doğruluk kaynağı sunucu: başka sekmede "Geri al" denen soru burada da geri gelir.
  gizliSorular = sunucuda; ertelenen = { ...(a.ertelenen ?? {}) };
  // Bugünün odağı: sunucuda hiç yoksa (ilk kez) bu tarayıcınınki gönderilir; sonra sunucudaki geçerlidir.
  if (!Array.isArray(a.odak)) { if (odakOdalar.size) postla('odak', { odalar: [...odakOdalar] }).catch(() => {}); }
  else { odakOdalar = new Set(a.odak); depola('ofis-odak-odalar', a.odak); }
  depola('ofis-gorulen', [...gizliSorular]); depola('ofis-ertelenen', ertelenen);
  const imza = JSON.stringify([a.gorulen, a.ertelenen, a.odak]);
  if (imza !== ayarImza) { ayarImza = imza; if (veri) hepsiniCiz(); }
}
odakCiz(); // sunucu kapalıyken de odak menüsü boş kalmasın (eşitleme yukle() içinden yapılır)
$('#bildirim')?.addEventListener('click', async () => {
  try {
    const a = await postla('ayar', { bildirim: !bildirimAcik, dene: !bildirimAcik });
    bildirimAcik = a.bildirim; bildirimDugmesi();
    bildirimGoster(bildirimAcik ? 'Bildirimler açık · deneme bildirimi gönderildi' : 'Bildirimler kapatıldı');
  } catch (h) { bildirimGoster(`Olmadı: ${h.message}`); }
});

// Ağaç dalının kaynağı kendi anahtarıdır (data-k): aynı odanın başka dalı paneli kapatmaz
// Telefondaki dal listesinin satırı (.dal-satir) dalın kendisiyle aynı kimliği taşır: aynı paneli açar.
$('#bina').addEventListener('click', e => { const o = e.target.closest('.oda, .oda3b, .dal, .dal-satir'); if (o) cekmeceAcKapa(o.dataset.id, o.dataset.k ?? o.dataset.id); });

// 2B / 3B görünüm: seçim bu tarayıcıda hatırlanır.
let gorunum = '2b';
const GORUNUMLER = ['2b', '3b', 'agac'];
try { const g = localStorage.getItem('ofis-gorunum'); if (GORUNUMLER.includes(g)) gorunum = g; } catch {}
// Adreste ?gorunum=3b|2b varsa o kazanır (ekran görüntüsü ve doğrudan bağlantı için; hatırlanmaz).
{ const g = new URLSearchParams(location.search).get('gorunum'); if (GORUNUMLER.includes(g)) gorunum = g; }
// Görünüm seçici: 2B (bütün katlar), 3B, Ağaç (yalnız 03 Akademik). Seçim bu tarayıcıda hatırlanır.
function gorunumDugmesi() {
  for (const b of document.querySelectorAll('.gorunum-sec button')) b.setAttribute('aria-pressed', String(b.dataset.g === gorunum));
  document.body.dataset.gorunum = gorunum; // ağaçta masa süzgeçleri ve "sessiz odalar" gizlenir (CSS)
}
// Proje ağacı seçimi: { oda, p } (p = odadaki proje sırası). Hatırlanmaz; ağaç düğmesi akademik ağaca döndürür.
let projeSecimi = null;
{ const q = new URLSearchParams(location.search); if (q.get('proje')) { projeSecimi = { oda: q.get('proje'), p: Number(q.get('p') ?? 0) || 0, ad: q.get('ad') }; gorunum = 'agac'; } }
// Adres çubuğu açık proje ağacını gösterir (yenileyince / paylaşınca aynı yer); kapanınca proje= silinir.
function adresYaz() {
  try {
    const u = new URL(location.href);
    if (projeSecimi) { u.searchParams.set('proje', projeSecimi.oda); u.searchParams.set('p', String(projeSecimi.p)); if (projeSecimi.ad) u.searchParams.set('ad', projeSecimi.ad); }
    else { u.searchParams.delete('proje'); u.searchParams.delete('p'); u.searchParams.delete('ad'); }
    if (u.href !== location.href) history.replaceState(null, '', u);
  } catch {}
}
function projeAgaciAc(oda, p, vurgu = null) {
  window.agacOdakSifirla?.(); // akademik ağaçtaki dal odağı proje ağacına taşınmasın
  projeSecimi = { oda, p, ad: veri?.odalar.find(x => x.id === oda)?.projeAgaclari?.[p]?.ad ?? null }; gorunum = 'agac'; adresYaz();
  try { localStorage.setItem('ofis-gorunum', gorunum); } catch {}
  if (!$('#cekmece').hidden) cekmeceKapat();
  gorunumDugmesi(); if (veri) binaCiz();
  window.scrollTo({ top: $('#bina').getBoundingClientRect().top + window.scrollY - 10 });
  // Dal odağında bir bölüme tıklanarak gelindiyse o bölüm seçili (odakta, önizlemesi altta) açılır
  const pj = veri?.odalar.find(x => x.id === oda)?.projeAgaclari?.[p], b = vurgu != null ? pj?.bolumler[vurgu] : null;
  const hedef = b && $(`#bina .dal[data-k="${CSS.escape(`${oda}|${pj.ad}|${b.no ?? vurgu}|${b.ad}`)}"]`);
  if (hedef) { hedef.classList.add('vurgu'); hedef.focus({ preventScroll: true }); hedef.dispatchEvent(new Event('mouseenter')); hedef.scrollIntoView({ block: 'center' }); }
  else $('#bina .agac-geri')?.focus({ preventScroll: true });
}
// Paneldeki "⋔ Dalda aç" için: 2B/3B'den ya da proje ağacından akademik ağaca geç (panel açık kalır)
window.akademikAgacaGec = () => {
  projeSecimi = null; adresYaz();
  if (gorunum !== 'agac') { gorunum = 'agac'; try { localStorage.setItem('ofis-gorunum', gorunum); } catch {} gorunumDugmesi(); }
  if (veri) binaCiz();
};
function akademikAgacaDon() { projeSecimi = null; adresYaz(); if (veri) binaCiz(); $('#bina .agac-tam-dugme')?.focus({ preventScroll: true }); }
document.addEventListener('click', e => {
  const d = e.target.closest?.('.proje-agac-dugme'); if (d) { projeAgaciAc(d.dataset.oda, Number(d.dataset.p)); return; }
  if (e.target.closest?.('.agac-geri')) akademikAgacaDon();
});
document.querySelector('.gorunum-sec').addEventListener('click', e => {
  const b = e.target.closest('button[data-g]'); if (!b) return;
  if (b.dataset.g === gorunum) { if (gorunum === 'agac' && projeSecimi) akademikAgacaDon(); return; }
  projeSecimi = null; adresYaz();
  gorunum = b.dataset.g;
  try { localStorage.setItem('ofis-gorunum', gorunum); } catch {}
  gorunumDugmesi(); if (veri) binaCiz();
});
gorunumDugmesi();
$('#bugun').addEventListener('click', e => {
  const oda = e.target.closest('button.oda-ac');
  if (oda) { e.stopPropagation(); cekmeceAcKapa(oda.dataset.oda); return; }
  const li = e.target.closest('li[data-id]'); if (li) cekmeceAcKapa(li.dataset.id);
});
// Kitaplık'taki Yolda rafının oda düğmesi (#bina içinde; oda kartı dinleyicisi .oda-ac'ı tanımaz)
$('#bina').addEventListener('click', e => { const b = e.target.closest('.kitaplik button.oda-ac'); if (b) { e.stopPropagation(); cekmeceAcKapa(b.dataset.oda); } }, true);
$('#kapat').addEventListener('click', cekmeceKapat);
// Panelin dışında boş bir yere tıklamak paneli kapatır (28.11). Başka odaya/dala/karta, düğmeye, bağlantıya, forma,
// 3B sahneye ve ağaç çizimine (sürükleyerek kaydırma) tıklamak sayılmaz; yazı seçerken de kapanmaz.
const DISARI_SAYILMAZ = '#cekmece, .oda, .oda3b, .dal, li[data-id], li[data-satir], a, button, input, select, textarea, label, summary, canvas, .sahne3b, .agac-svg, .agac-yakin, #tost';
document.addEventListener('click', e => {
  const c = $('#cekmece'); if (!c || c.hidden || e.button !== 0) return;
  if (!e.target.isConnected || e.target.closest?.(DISARI_SAYILMAZ)) return;
  if (String(window.getSelection?.() ?? '').trim()) return;
  cekmeceKapat();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#cekmece') && !$('#cekmece').hidden) { e.preventDefault(); cekmeceKapat(); } });
$('#sessiz').addEventListener('change', () => { if (veri) binaCiz(); });
$('#tazele').addEventListener('click', () => yukle(true));
yukle();
// Her koşulda dakikada bir yenilenir (yerel okuma, ucuz): Windows kısmen örtülen pencereyi "gizli" sayıp
// yenilemeyi durduruyordu (28.11, kullanıcı F5'e basmak zorunda kaldı). Pencereye dönünce / tıklayınca
// veri 30 sn'den eskiyse hemen yenilenir.
setInterval(() => yukle(), 60_000);
const uyaninca = () => { if (Date.now() - sonBasari > 30_000) yukle(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) uyaninca(); });
window.addEventListener('focus', uyaninca);
window.addEventListener('pageshow', uyaninca);

// Çekmecedeki "Ağaçtaki evre" seçici: sunucuya yazar (veri/agac.json), ağaç ve çekmece yenilenir.
$('#cekmece').addEventListener('change', async e => {
  const s = e.target.closest('.evre-sec select'); if (!s) return;
  s.disabled = true;
  try {
    await postla('evre', { oda: s.dataset.id, evre: s.value }); bildirimGoster('Evre değişti');
    if (await yukle(true)) { cekmeceAc(s.dataset.id); $('#cekmece .evre-sec select')?.focus(); } // klavyeyle seçen seçicide kalsın
  } catch (h) {
    bildirimGoster(`Olmadı: ${h.message}`);
    const onceki = veri.odalar.find(x => x.id === s.dataset.id)?.evre; if (onceki) s.value = onceki; // kaydedilmeyen seçim kalmasın
  }
  finally { if (s.isConnected) s.disabled = false; }
});

// Kısa yardım (başlığın yanındaki "?"): ilk kez açan biri için görünümler, renkler ve rozetler. Kalıcı olmayan
// açılır panel (aria-expanded + aria-controls). Açılınca odak panel başlığına geçer; Esc, ×, panel dışına
// tıklamak ya da odağın (Tab ile) panelden çıkması kapatır. Esc ve × ile kapanınca odak düğmeye döner. Esc öbür katmanlardan (çekmece, kitap, ağaç odağı) önce gelir.
{
  const dugme = $('#yardim-dugme'), panel = $('#yardim-panel');
  const yardimAc = acik => {
    panel.hidden = !acik;
    dugme.setAttribute('aria-expanded', String(acik));
    if (acik) panel.querySelector('#yardim-baslik')?.focus();
  };
  const yardimKapat = (odakla = true) => { if (panel.hidden) return; yardimAc(false); if (odakla) dugme.focus(); };
  if (dugme && panel) {
    dugme.addEventListener('click', () => (panel.hidden ? yardimAc(true) : yardimKapat()));
    panel.querySelector('.yardim-kapat')?.addEventListener('click', () => yardimKapat());
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || panel.hidden) return;
      e.preventDefault(); e.stopImmediatePropagation(); yardimKapat();
    }, true);
    // Dışarı tıklama kapatır; odak tıklanan yerde kalır
    document.addEventListener('click', e => { if (!panel.hidden && !e.target.closest?.('#yardim-panel, #yardim-dugme')) yardimKapat(false); }, true); // yakalama: başka işleyici yaymayı kesse de kapansın
    // Klavyeyle (Tab) panelin dışına çıkan odak da kapatır; odak gittiği yerde kalır. relatedTarget boşsa (panelin
    // odaklanmayan bir yerine tıklama, pencere değiştirme) karar bir tur sonra odağın gerçekten nerede olduğuna göre:
    // sayfanın gövdesine düşen odak kapatmaz (dışarı tıklamayı yukarıdaki işleyici kapatır).
    panel.addEventListener('focusout', e => {
      const ice = el => !!el && (panel.contains(el) || el === dugme);
      if (panel.hidden || ice(e.relatedTarget)) return;
      if (e.relatedTarget) { yardimKapat(false); return; }
      setTimeout(() => {
        const a = document.activeElement;
        if (panel.hidden || !document.hasFocus() || !a || a === document.body || ice(a)) return;
        yardimKapat(false);
      }, 0);
    });
  }
}
