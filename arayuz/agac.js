// Akademik ağaç: 03 Akademik katındaki her çalışma bir dal. Dalın hâli çalışmanın evresini gösterir:
//   filiz (çıplak dal, uçta tomurcuk) → yaprak (yeşeriyor) → çiçek (beş yapraklı rozet) → meyve (yapraklı kırmızı meyve)
//   → olgun (iri, parlak altın meyve).
// Canlılık kullanıcının son mesajından gelir (2B'deki "senin son mesajın" ile aynı ölçü; yönetici ve otomatik
// işler saymaz; hiç mesaj yoksa odadaki son çalışma): 7 gün içinde canlı yeşil, 7–30 gün soluk, 30 günden eski
// "uykuda" (kış dalı). Yaşlı (olgun) dallar aşağıda ve kalın, yeni dallar yukarıda, ince ve daha dik.
// Ad dal boyunca, gövdeye yakın yarıda yazılır; yapraklar ve sürgünler dalın altında ya da yazının ötesinde kalır.
// Düz SVG; hareket yok. ofis.js'nin genel adları kullanılır: kacis, siraSende, sonTarihGunu, yaklasanMi, goreli,
// senZamani, katRengi, veri, odakOdalar.
(() => {
  const EVRE = {
    filiz: { sira: 0, ad: 'filiz', uzun: 'yeni dal' },
    yaprak: { sira: 1, ad: 'yaprak', uzun: 'yeşeriyor' },
    cicek: { sira: 2, ad: 'çiçek', uzun: 'çiçek açtı' },
    meyve: { sira: 3, ad: 'meyve', uzun: 'meyve veriyor' },
    olgun: { sira: 4, ad: 'olgun', uzun: 'olgunlaştı' },
  };
  const GUN = 864e5;
  // Zihin haritası odağı: akademik ağaçta açık olan dal (tohumAnahtar). Aynı anda tek dal açılır; dakikalık
  // yenilemede korunur. Açıkken görünüm o dala yakınlaşır, öbür dallar geri çekilir.
  let acikDal = null;
  const HARF = 8.6; // 15 px yazıda ortalama harf genişliği (yaklaşık)
  // Kararlı sözde rastgele (oda kimliğinden): her çizimde yapraklar aynı yerde kalır.
  const tohum = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; };
  // Kısa ad en çok 18 harf (proje ağacında bölüm adları için 30)
  const sinirla = (t, n = 18) => t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
  const kisa = o => sinirla(kisaHam(o), o.adSiniri);
  const kisaHam = o => {
    if (o.kisaAd) return o.kisaAd;
    const son = o.ad.split(/\s*·\s*/).at(-1).split(',')[0].trim();
    return son.split(/\s+/).slice(0, 2).join(' ');
  };
  // Zaman ve ne kadar kesin olduğu: kesin = kullanıcının son mesajı kayıtta görüldü; enAz = yalnız üst sınır
  // biliniyor (son mesaj en az bu kadar önce); etkinlik = ondan mesaj yok, odadaki son çalışma.
  // Kesin olmayan zaman dalı en çok "soluk" yapar: yönetici ve otomatik işler dalı canlı göstermez.
  const sonCalisma = o => o.sonSenden ? { t: o.sonSenden, tur: o.sonSendenKesin === false ? 'enAz' : 'kesin' } : { t: o.sonEtkinlik || 0, tur: 'etkinlik' };
  function canlilik(o) {
    const { t, tur } = sonCalisma(o);
    if (!t) return 'uykuda';
    const yas = Date.now() - t;
    return yas < 7 * GUN && tur === 'kesin' ? 'canli' : yas < 30 * GUN ? 'soluk' : 'uykuda';
  }
  const zamanMetni = o => {
    const { t, tur } = sonCalisma(o);
    if (!t) return 'henüz çalışma yok';
    return tur === 'kesin' ? `son mesajın ${onceMetni(t)}` : tur === 'enAz' ? `son mesajın en az ${onceMetni(t)}` : Date.now() - t < 7 * GUN ? `senden mesaj yok, son çalışma ${onceMetni(t)}` : `son çalışma ${onceMetni(t)}`; // 7 günden eski kayıtlar mesaj için taranmaz
  };
  const R = { canli: ['#4f9a4a', '#6cb35f', '#3f8a3d'], soluk: ['#9bb38a', '#b4c3a2', '#8aa27a'], uykuda: ['#c9c2b6', '#bdb6a9', '#d3cdc2'] };
  const kucuk = s => String(s ?? '').toLocaleLowerCase('tr');

  // --- Hasat dalı (degerlendirme/2026-11-28-agac-kitaplik-danisma.md → "Ağaçla bağ — KARAR") ---
  // Yayımlanan çalışma hemen kendi rafına girer; dalı ağaçta HASAT_GUN gün altın halkalı bir "hasat" meyvesi ve
  // "Kitaplıkta gör" bağlantısı taşır. Eşleşme kitaplik.json'daki yayının isteğe bağlı oda + eklendi ("YYYY-MM-DD")
  // alanlarından. Süre dolunca yalnız işaret kalkar; dalın kendisini kaldırmak odanın verisine bağlı (bu sürümde yok).
  const HASAT_GUN = 30;
  // "YYYY-MM-DD" → o günün yerel gece yarısı; biçim ya da gün geçersizse (ör. 2026-02-30) null
  const gunOku = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? '').trim());
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  };
  // Eklendiği günden bugüne kaç takvim günü geçti (aynı gün 0; yaz saati geçişinde de tam gün: yuvarlanır)
  const gecenGun = (eklendi, bugun = new Date()) => {
    const d = gunOku(eklendi);
    if (!d) return null;
    return Math.round((new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate()) - d) / GUN);
  };
  // Hasatta mı: eklendiği gün dahil HASAT_GUN gün (0…29). İleri tarihli (yanlış yazılmış) kayıt sayılmaz.
  const hasatMi = (y, bugun = new Date()) => { const g = y?.oda ? gecenGun(y.eklendi, bugun) : null; return g !== null && g >= 0 && g < HASAT_GUN; };
  // Yayınları dallara bağlar: tohumAnahtar → hasattaki yayınlar (yeniden eskiye). Odanın birden çok dalı varsa
  // adı yayının kısa adıyla / başlığıyla örtüşen dal; yoksa odanın kendi (işaretli) dalı; o da yoksa ilk dalı.
  function hasatEsle(yayinlar, dallar, bugun = new Date()) {
    const sonuc = new Map();
    for (const y of yayinlar ?? []) {
      if (!hasatMi(y, bugun)) continue;
      const aday = (dallar ?? []).filter(d => d.id === y.oda);
      if (!aday.length) continue;
      const yk = kucuk(y.kisaAd), yb = kucuk(y.baslik);
      const adUyar = d => { const a = kucuk(d.kisaAd ?? d.gorunenAd); return !!a && (yb.includes(a) || yk.includes(a) || (!!yk && a.includes(yk))); };
      const dal = aday.find(adUyar) ?? aday.find(d => !d.isaretsiz) ?? aday[0];
      const liste = sonuc.get(dal.tohumAnahtar) ?? sonuc.set(dal.tohumAnahtar, []).get(dal.tohumAnahtar);
      liste.push({ ...y, gecen: gecenGun(y.eklendi, bugun) });
    }
    for (const l of sonuc.values()) l.sort((a, b) => a.gecen - b.gecen);
    return sonuc;
  }
  // Bir dalın hasat bağlantıları. Satır listesinde (yer geniş) her yayına bir düğme; SVG'de (yer dar) ilki
  // "Kitaplıkta gör" bağlantısı, ötekiler tek "+n" bağlantısı (ipucunda adları; tıklayınca ikinciye gider).
  const hasatAdi = y => y.kisaAd ?? y.baslik ?? y.anahtar;
  const hasatSatirlari = hasat => (hasat ?? []).map(y => `<button type="button" class="hasat-satir" data-yayin="${kacis(y.anahtar)}" aria-label="${kacis(`Kitaplıkta gör: ${hasatAdi(y)}`)}"><span class="isaret-hasat" aria-hidden="true"></span>${hasat.length > 1 ? `${kacis(hasatAdi(y))} ↓` : 'Kitaplıkta gör ↓'}</button>`).join('');
  function hasatSvgBag(hasat, bx, by, sol) {
    if (!hasat?.length) return '';
    const ilk = hasat[0], kalan = hasat.slice(1), uc = sol ? ' text-anchor="end"' : '';
    let s = `<a class="hasat-bag" href="#kitaplik" data-yayin="${kacis(ilk.anahtar)}" aria-label="${kacis(`Kitaplıkta gör: ${hasatAdi(ilk)}`)}">`
      + `<text x="${f1(bx)}" y="${f1(by)}"${uc}>Kitaplıkta gör ↓</text></a>`;
    if (kalan.length) {
      const ipucu = `${kalan.length} yeni yayın daha: ${kalan.map(hasatAdi).join(', ')}`;
      s += `<a class="hasat-bag hasat-arti" href="#kitaplik" data-yayin="${kacis(kalan[0].anahtar)}" aria-label="${kacis(`${ipucu}. Kitaplıkta gör: ${hasatAdi(kalan[0])}`)}">`
        + `<title>${kacis(ipucu)}</title><text x="${f1(bx)}" y="${f1(by + 17)}"${uc}>+${kalan.length}</text></a>`;
    }
    return s;
  }
  // kitaplik.json ortak yükleyiciden (kitaplik.js → window.kitaplikVerisiAl; tek istek, önbellekli); o yoksa kendi
  // isteği (seyrek: 10 dakikada bir). Yalnız oda + eklendi alanı olan kayıtlar tutulur; değişince ağaç yeniden çizilir.
  let hasatYayinlari = [], hasatAlindi = 0, hasatSurer = false;
  const kitaplikJsonAl = zorla => typeof window.kitaplikVerisiAl === 'function' ? window.kitaplikVerisiAl(zorla)
    : fetch('kitaplik.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
  // Yeniden çizimde klavye odağı yerinde kalsın: ofis.js'nin odakYolu / yoldanBul'u; dal yeniden sıralanmış ya da
  // hasat bağlantısı araya girmişse yol tutmaz, o zaman aynı sınıftaki öğe dalın data-k anahtarıyla bulunur.
  function odagiKoruyarakCiz() {
    const etkin = document.activeElement;
    const yol = typeof odakYolu === 'function' ? odakYolu(etkin) : null;
    const k = etkin?.dataset?.k ?? null, sinif = etkin?.classList?.contains('dal-satir') ? '.dal-satir' : '.dal';
    binaCiz();
    if (!etkin || etkin.isConnected) return;
    let hedef = typeof yoldanBul === 'function' ? yoldanBul(yol) : null;
    if (k && hedef?.dataset?.k !== k) hedef = document.querySelector(`#bina ${sinif}[data-k="${CSS.escape(k)}"]`) ?? hedef;
    hedef?.focus({ preventScroll: true });
  }
  function hasatTazele(zorla = false) {
    if (hasatSurer || (!zorla && hasatAlindi && Date.now() - hasatAlindi < 10 * 60e3)) return Promise.resolve();
    hasatSurer = true;
    return kitaplikJsonAl(zorla).then(v => {
      if (!Array.isArray(v?.yayinlar)) return;
      const yeni = v.yayinlar.filter(y => y?.oda && y?.eklendi).map(y => ({ anahtar: y.anahtar, oda: y.oda, eklendi: y.eklendi, kisaAd: y.kisaAd, baslik: y.baslik }));
      const degisti = JSON.stringify(yeni) !== JSON.stringify(hasatYayinlari);
      hasatYayinlari = yeni;
      if (degisti && document.body.dataset.gorunum === 'agac' && typeof binaCiz === 'function') odagiKoruyarakCiz();
    }).catch(() => {}).finally(() => { hasatAlindi = Date.now(); hasatSurer = false; });
  }
  window.agacHasat = { HASAT_GUN, gunOku, gecenGun, hasatMi, hasatEsle, hasatSatirlari, hasatSvgBag, hasatTazele }; // araclar/arayuz-testi.mjs bunları sınar
  // "Kitaplıkta gör": kitaplik.js genel bir gösterme işlevi verirse o; yoksa sırtı bulup gösterir ve açar
  // (açıksa yeniden tıklamak kapatırdı: yalnız odaklanır). Tam ekranda kitaplık çizilmez: önce tam ekrandan çıkılır.
  async function kitaplikGit(anahtar) {
    if (document.body.classList.contains('agac-tam')) await window.agacTamEkran?.(false);
    if (typeof window.kitaplikGoster === 'function') return window.kitaplikGoster(anahtar);
    const davranis = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const s = anahtar && document.querySelector(`.sirt[data-yayin="${CSS.escape(anahtar)}"]`);
    if (!s) { // kitaplık henüz yüklenmediyse en azından kitaplığa in
      const k = document.querySelector('#kitaplik');
      k?.scrollIntoView({ behavior: davranis, block: 'start' }); k?.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    s.scrollIntoView({ behavior: davranis, block: 'center' });
    if (s.getAttribute('aria-expanded') === 'true') s.focus({ preventScroll: true });
    else s.click();
  }

  // Kübik Bezier üzerinde nokta ve teğet
  const bez = (p, t) => {
    const u = 1 - t;
    return [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
      u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]];
  };
  const teget = (p, t) => {
    const u = 1 - t;
    const x = 3 * u * u * (p[1][0] - p[0][0]) + 6 * u * t * (p[2][0] - p[1][0]) + 3 * t * t * (p[3][0] - p[2][0]);
    const y = 3 * u * u * (p[1][1] - p[0][1]) + 6 * u * t * (p[2][1] - p[1][1]) + 3 * t * t * (p[3][1] - p[2][1]);
    const l = Math.hypot(x, y) || 1; return [x / l, y / l];
  };
  // Dalın aşağı (ekranda) bakan normali
  const altNormal = (tx, ty) => { const n = [-ty, tx]; return n[1] >= 0 ? n : [ty, -tx]; };
  const yol = p => `M${p[0].map(n => n.toFixed(1))} C${p.slice(1).map(q => q.map(n => n.toFixed(1)).join(',')).join(' ')}`;
  const f1 = n => n.toFixed(1);
  const yaprakCiz = (x, y, aci, rx, ry, renk) => `<ellipse class="yaprak" cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${renk}" transform="rotate(${aci.toFixed(0)} ${f1(x)} ${f1(y)})"/>`;
  // Çiçek: beş yapraklı rozet, koyu merkez. Meyve: yuvarlak + tepede yaprakçık. Olgun: iri, parlak altın, ışık lekesi.
  const cicekCiz = (x, y, r, uyku) => {
    let s = `<g class="cicek${uyku ? ' uykuda' : ''}">`;
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; s += `<circle cx="${f1(x + Math.cos(a) * r * .62)}" cy="${f1(y + Math.sin(a) * r * .62)}" r="${f1(r * .5)}"/>`; }
    return s + `<circle class="cicek-orta" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * .36)}"/></g>`;
  };
  const meyveCiz = (x, y, r, olgun, uyku) => `<g class="meyve${olgun ? ' olgun' : ''}${uyku ? ' uykuda' : ''}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`
    + (olgun ? `<ellipse class="parilti" cx="${f1(x - r * .35)}" cy="${f1(y - r * .35)}" rx="${f1(r * .28)}" ry="${f1(r * .18)}"/>`
      : `<ellipse class="meyve-yaprak" cx="${f1(x + r * .45)}" cy="${f1(y - r * 1.05)}" rx="${f1(r * .55)}" ry="${f1(r * .24)}" transform="rotate(-30 ${f1(x + r * .45)} ${f1(y - r * 1.05)})"/>`) + '</g>';

  // Proje ağacı: bir kitabın / makalenin kendi başlıkları (agac/<oda>.md; topla.mjs → projeAgaclari). Aynı çizim:
  // gövde proje, dallar bölümler (1. bölüm en altta, sıra numaradan), ince dallar alt başlıklar. Canlılık odanınki.
  window.projeAgaciCiz = (oda, pi, kap, secenek = {}) => {
    const proje = oda?.projeAgaclari?.[pi];
    if (!proje) { kap.innerHTML = '<p class="bos">Bu projenin ağaç dosyası bulunamadı.</p>'; return; }
    const dallar = proje.bolumler.map((b, i) => ({
      ...oda, gorunenAd: `${b.no ? b.no + ' ' : ''}${b.ad}`, kisaAd: `${b.no ? b.no + ' ' : ''}${b.ad}`, adSiniri: 40,
      evre: b.evre, evreYok: b.evreYok, evreNot: b.not, hedef: null, isaretsiz: true, tohumAnahtar: `${oda.id}|${proje.ad}|${b.no ?? i}|${b.ad}`,
      altlar: b.alt, bolum: b,
    }));
    window.agacCiz([], kap, { ...secenek, proje: { ad: proje.ad, oda, dallar, dosya: oda.projeAgaciDosyasi, guncellendi: oda.projeAgaciGuncellendi } });
  };

  // Bir odanın ağaçtaki dalları: odanın kendi dalı (ayrı çalışma yoksa her zaman; varsa ancak odanın kendi evresini
  // yönetici (durum dosyası) ya da kullanıcı (çekmece) verdiyse; Claude'un tahmini fazladan dal açmaz) + ayrı çalışmalar.
  const odaDallari = o => {
    const calismalar = o.calismalar ?? [];
    const anaVar = !calismalar.length || ['durum', 'kullanici'].includes(o.evreKaynak);
    const alt = calismalar.map((c, j) => ({ ...o, gorunenAd: c.ad, kisaAd: c.ad, evre: c.evre, hedef: c.hedef, evreKaynak: 'durum', evreNot: null, evreTarih: o.durum?.guncellendi ? new Date(o.durum.guncellendi).toISOString() : o.evreTarih, tohumAnahtar: `${o.id}|${c.ad}`, isaretsiz: anaVar || j > 0 }));
    return [...(anaVar ? [{ ...o, gorunenAd: o.ad, tohumAnahtar: o.id, isaretsiz: false }] : []), ...alt];
  };
  // Dalın proje ağacı (⋔) var mı, hangisi: adı eşleşen proje; tek proje varsa o (ayrı çalışmalı odanın yan dalı hariç)
  const projeBilgi = o => {
    const pa = o.projeAgaclari ?? [];
    const eslesen = pa.findIndex(x => kucuk(x.ad) === kucuk(o.kisaAd ?? '') || kucuk(x.ad) === kucuk(o.gorunenAd));
    return { pa, var: eslesen >= 0 || (pa.length === 1 && !(o.calismalar?.length && o.isaretsiz)), sira: eslesen >= 0 ? eslesen : 0 };
  };
  // Panel için: bu odanın dal odağına alınabilen dalları (⋔ olanlar) — panel her görünümde bunu sorar
  window.agacDalHedefleri = o => o?.kat === '03' ? odaDallari(o).filter(d => projeBilgi(d).var).map(d => ({ anahtar: d.tohumAnahtar, ad: d.gorunenAd })) : [];

  window.agacCiz = (odalar, kap, secenek = {}) => {
    const PR = secenek.proje ?? null;
    // Dal sırası: olgun aşağıda, filiz yukarıda; aynı evrede adla.
    // Bir odada birden çok ayrı çalışma varsa (durum dosyasında "evre · Ad:" satırları) her biri ayrı dal olur;
    // soru, odak, son tarih ve sıradaki iş odanın kendi dalında (yoksa ilk ayrı çalışmada) durur (aynı soru iki dalda görünmesin).
    const acilmis = PR ? [] : odalar.flatMap(odaDallari);
    // Açık dal artık yoksa (liste silindi, çalışma adı değişti) odak çizimden ÖNCE kapanır; yoksa bütün dallar sönük kalırdı
    if (!PR && acikDal && !acilmis.some(o => o.tohumAnahtar === acikDal && projeBilgi(o).var)) acikDal = null; // çizimle aynı ölçüt (⋔)
    // Proje ağacında sıra listedeki sıradır (1. bölüm en altta); akademik ağaçta olgunluk.
    const dallar = PR ? PR.dallar : acilmis.sort((a, b) => (EVRE[b.evre]?.sira ?? 0) - (EVRE[a.evre]?.sira ?? 0) || a.gorunenAd.localeCompare(b.gorunenAd, 'tr'));
    const n = dallar.length;
    // Hasat: son HASAT_GUN günde yayımlanıp kitaplığa giren çalışmaların dalları (proje ağacında yok)
    if (!PR) hasatTazele();
    const hasatlar = PR ? new Map() : hasatEsle(hasatYayinlari, dallar);
    const tam = document.body.classList.contains('agac-tam');
    const tamDugme = `<button type="button" class="agac-tam-dugme" aria-pressed="${tam}" aria-label="${tam ? 'Tam ekrandan çık' : 'Tam ekran: yalnız ağaç'}" title="${tam ? 'Tam ekrandan çık (F ya da Esc)' : 'Tam ekran (F): yalnız ağaç; tekerlekle büyüt, sürükleyerek kaydır'}">${tam ? '✕' : '⛶'}</button>`;
    const baslikHtml = PR
      ? `<div class="agac-ust">${tamDugme}<button type="button" class="agac-geri" title="Bütün çalışmaların ağacına dön">← Akademik ağaç</button><h2><span class="no" style="--kat:${katRengi(PR.oda.kat)}">${kacis(PR.oda.kat)}</span>${kacis(PR.ad)} · proje ağacı <small class="soluk guncel-saat"></small></h2>`
      : `<div class="agac-ust">${tamDugme}${acikDal ? '<button type="button" class="agac-geri agac-odak-kapat" title="Odağı kapat (Esc)">✕ Bütün ağaç</button>' : ''}<h2><span class="no" style="--kat:${katRengi('03')}">03</span>${kacis(veri.katlar?.['03'] ?? 'Akademik')} · ağaç <small class="soluk guncel-saat"></small></h2>`;
    if (!n) {
      kap.innerHTML = `<section class="agac" aria-label="Akademik ağaç">${baslikHtml}<p class="bos">03 katında henüz çalışma yok. Bir oda eklenince burada dal olarak görünür.</p></div></section>`;
      return;
    }
    // Alt başlıklı proje ağacında dallar arası daha geniş: ince dalların yazıları alttaki bölümün adına binmesin
    const satirAra = PR && dallar.some(o => o.altlar?.length) ? 58 : 38;
    const H = Math.max(640, 220 + n * satirAra), W = 1000, YER = H - 36, GX = 500;
    const ust = 150, alt = H - 140; // dalların gövdeye bağlandığı yükseklik aralığı
    const govdeUst = ust - 40;
    const arama = kucuk(secenek.arama);
    const parca = [], dalParca = [], odakParca = []; // odakParca: açık dal ve kolları en üstte çizilir (arka dallar üstüne binmesin)
    // Toprak ve gövde; gövde tepede iki kola ayrılır
    parca.push(`<ellipse cx="${GX}" cy="${YER + 4}" rx="300" ry="20" class="agac-toprak"/>`);
    parca.push(`<path class="agac-govde" d="M${GX - 34},${YER} C${GX - 24},${YER - 120} ${GX - 16},${alt - 40} ${GX - 8},${govdeUst + 30} L${GX + 8},${govdeUst + 30} C${GX + 16},${alt - 40} ${GX + 24},${YER - 120} ${GX + 34},${YER} Z"/>`);
    parca.push(`<path class="agac-kol" d="M${GX - 3},${govdeUst + 34} C${GX - 10},${govdeUst + 10} ${GX - 24},${govdeUst - 10} ${GX - 40},${govdeUst - 34} M${GX + 3},${govdeUst + 34} C${GX + 10},${govdeUst + 6} ${GX + 20},${govdeUst - 14} ${GX + 34},${govdeUst - 42}"/>`);
    parca.push(`<path class="agac-kok" d="M${GX - 34},${YER} q-30,6 -58,2 M${GX + 34},${YER} q30,6 58,2 M${GX - 10},${YER} q-6,10 -18,14 M${GX + 10},${YER} q6,10 18,14"/>`);

    const etiketYollari = [];
    let acikAd = ''; // odaktaki dalın adı (önizleme satırı için)
    let uyanSay = 0;
    // Telefon listesi (≤600 px): dal adları çizimde ~7,5 px'e iner; aynı dallar ağacın altında okunur satırlar olarak
    // da verilir (ad · evre · son tarih). Satıra dokunmak dala tıklamakla aynı paneli açar. Çizim değişmez.
    const listeSatirlari = [];
    dallar.forEach((o, i) => {
      const e = EVRE[o.evre] ?? EVRE.yaprak;
      const c = canlilik(o);
      const uyku = c === 'uykuda';
      const sol = i % 2 === 0;
      const yon = sol ? -1 : 1;
      const rnd = tohum(o.tohumAnahtar);
      const y0 = n > 1 ? alt - (alt - ust) * (i / (n - 1)) : (alt + ust) / 2;
      const x0 = GX + yon * (6 + (y0 - govdeUst) / (YER - govdeUst) * 14);
      const sq = o.isaretsiz ? 0 : o.oturumlar.filter(s => siraSende(s)).length;
      const odak = !o.isaretsiz && typeof odakOdalar !== 'undefined' && odakOdalar.has(o.id);
      const gun = o.isaretsiz ? null : sonTarihGunu(o);
      const tarih = yaklasanMi(gun, 14) ? (gun < 0 ? `${-gun} gün geçti` : gun === 0 ? 'bugün' : `${gun} gün`) : '';
      const adMetin = kisa(o);
      // Akademik ağaçta: bu çalışmanın proje ağacı (başlıklar) varsa adın yanında küçük çatal işareti
      const pb = projeBilgi(o), pa = pb.pa;
      const projeVar = !PR && pb.var;
      const projeSira = pb.sira;
      // Zihin haritası odağı: bu dal açıksa bölümleri dalın üstünde dallanır, öbür dallar geri çekilir
      const acik = projeVar && acikDal === o.tohumAnahtar;
      const arkada = !PR && acikDal && !acik;
      if (acik) acikAd = kisaHam(o);
      const yaziBoy = (adMetin.length + (tarih ? tarih.length + 3 : 0) + (odak ? 2 : 0) + (projeVar ? 2 : 0)) * HARF;
      // Taç biçimi: alttaki (yaşlı) dallar uzun ve yataya yakın, üsttekiler kısa ve dik. Dal en az yazısı kadar uzun.
      const oran = i / Math.max(1, n - 1);
      let uzun = Math.min(435, Math.max(340 - oran * 150 + e.sira * 8 + rnd() * 16, (yaziBoy + 24) / .84));
      // Odaktaki dal uzar: adından sonra her bölüm koluna ~19 px yer (öbür dallar zaten geri çekilmiş, taşabilir)
      if (acik) uzun = Math.min(470, Math.max(uzun, (yaziBoy + 24) / .84 + (pa[projeSira]?.bolumler.length ?? 0) * 19));
      const yuksel = 14 + rnd() * 10 + oran * oran * 85;
      // gövdeye yakın hafif sarkma, uca doğru yukarı kıvrılma (doğal dal)
      const p = [[x0, y0], [x0 + yon * uzun * .3, y0 + 10 - oran * 12], [x0 + yon * uzun * .68, y0 - yuksel * .45], [x0 + yon * uzun, y0 - yuksel - 12]];
      const kalin = 4 + e.sira * 2.2;
      const renk = R[c];
      const g = [];
      // odak halkası (yalnız klavyeyle gelince görünür) en altta
      g.push(`<path class="dal-odak" d="${yol(p)}" stroke-width="${kalin + 9}"/>`);
      g.push(`<path class="dal-govde ${c}" d="${yol(p)}" stroke-width="${kalin}"/>`);
      // yazının bittiği yer (dal parametresi): bundan ötesi dalın üstünde de yapraklanabilir
      const yaziBitis = Math.min(1, .12 + (yaziBoy + 12) / uzun);
      // ince yan sürgünler: dalın altına doğru (üstteki yazıdan geçmez)
      for (const t of o.altlar?.length ? [] : [.42, .72]) { // proje ağacında yerlerini alt başlık dalları alır
        const [bx, by] = bez(p, t), [tx, ty] = teget(p, t), [nx, ny] = altNormal(tx, ty);
        const l = 22 + rnd() * 14;
        const ex = bx + tx * l * .7 + nx * l * .7, ey = by + ty * l * .7 + ny * l * .7;
        g.push(`<path class="dal-govde ${c}" d="M${f1(bx)},${f1(by)} Q${f1(bx + tx * l * .5)},${f1(by + ty * l * .5 + 4)} ${f1(ex)},${f1(ey)}" stroke-width="${f1(Math.max(1.5, kalin * .35))}"/>`);
        if (!uyku && e.sira >= 1) g.push(yaprakCiz(ex, ey, Math.atan2(ey - by, ex - bx) * 180 / Math.PI, 8, 4, renk[0]));
      }
      // Yapraklar: dalın altında; yazının ötesinde dalın üstünde de (taç hacmi). Uykuda az ve gri.
      // ince dallı bölümde yarısı; odaktaki dalda hiç (kolların yazıları yaprağa karışmasın)
      const yaprakSay = acik ? 0 : (uyku ? (e.sira ? 4 : 0) : [0, 8, 10, 11, 12][e.sira]) >> (o.altlar?.length ? 1 : 0);
      for (let k = 0; k < yaprakSay; k++) {
        const t = .35 + (k / Math.max(1, yaprakSay - 1)) * .65;
        const [bx, by] = bez(p, t), [tx, ty] = teget(p, t), [nx, ny] = altNormal(tx, ty);
        const d = 7 + rnd() * 10;
        const ax = bx + nx * d + (rnd() * 8 - 4), ay = by + ny * d;
        g.push(yaprakCiz(ax, ay, Math.atan2(ty, tx) * 180 / Math.PI + (rnd() * 70 - 35), 9 + rnd() * 4, 4.5 + rnd() * 1.5, renk[k % 3]));
      }
      if (!uyku && !acik && e.sira >= 1) {
        for (let t = Math.max(.62, yaziBitis + .04); t < .97; t += .1) { // yazının ötesi, dalın üstü
          const [bx, by] = bez(p, t), [tx, ty] = teget(p, t), [nx, ny] = altNormal(tx, ty);
          const d = 8 + rnd() * 8;
          g.push(yaprakCiz(bx - nx * d, by - ny * d, Math.atan2(ty, tx) * 180 / Math.PI + (rnd() * 60 - 30), 10, 5, renk[Math.round(t * 10) % 3]));
        }
      }
      const uc = p[3];
      if (!uyku && !acik && e.sira >= 1) { // uçta yaprak öbeği
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + rnd();
          g.push(yaprakCiz(uc[0] + Math.cos(a) * (10 + rnd() * 6), uc[1] + Math.sin(a) * (8 + rnd() * 5), a * 180 / Math.PI, 11, 5.5, renk[k % 3]));
        }
      }
      if (e.sira === 0) g.push(`<ellipse class="tomurcuk${uyku ? ' uykuda' : ''}" cx="${f1(uc[0] + yon * 4)}" cy="${f1(uc[1] - 3)}" rx="6" ry="4.5"/>`);
      const sus = (say, r, ciz) => {
        for (let k = 0; k < say; k++) {
          const t = .5 + (k / Math.max(1, say - 1)) * .45;
          const [bx, by] = bez(p, t);
          const cy = by + 12 + rnd() * 10;
          g.push(`<line class="sap" x1="${f1(bx)}" y1="${f1(by)}" x2="${f1(bx)}" y2="${f1(cy - r)}"/>${ciz(bx, cy, r)}`);
        }
      };
      // Alt başlıkları olan bölümde çiçek / meyve ince dalların ucunda durur (ana dal sade kalsın)
      const az = o.altlar?.length ? 0 : 1;
      // odakta çiçek / meyve kolların ucundadır; dalın kendi üstüne çizilmez
      if (!acik && az) {
        if (e.sira === 2) sus(5, 6.5, (x, y, r) => cicekCiz(x, y, r, uyku));
        else if (e.sira === 3) sus(5, 6.5, (x, y, r) => meyveCiz(x, y, r, false, uyku));
        else if (e.sira === 4) sus(7, 8.5, (x, y, r) => meyveCiz(x, y, r, true, uyku));
      }
      const kollar = [];
      // Açık dal (zihin haritası): her bölüm dalın iki yanına sırayla açılan bir kol; ucunda evresi, kol boyunca adı.
      // Yalnız birinci düzey (bölümler); alt başlıklar proje ağacındadır (bölüme tıkla).
      if (acik) {
        const hep = pa[projeSira]?.bolumler ?? [];
        hep.forEach((b, j) => {
          const eb = EVRE[b.evre] ?? EVRE.filiz;
          // kollar dalın adının bittiği yerden sonra başlar (ad ile çiçekler çakışmasın) ve dala ~60° açılır (yazı okunur kalsın)
          const t0 = Math.min(.55, Math.max(.3, yaziBitis + .05));
          const t = t0 + (hep.length > 1 ? j / (hep.length - 1) : .5) * (.98 - t0);
          const [bx, by] = bez(p, t), [tx, ty] = teget(p, t), [nx, ny] = altNormal(tx, ty);
          const s = j % 2 === 0 ? -1 : 1; // sırayla üste ve alta
          // ~60°: komşu kolların yazıları arasında yer kalsın
          let dx = nx * s * .85 + tx * .45, dy = ny * s * .85 + ty * .45; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
          const L = 34 + (j % 4) * 7;
          const ex = bx + dx * L, ey = by + dy * L;
          const yolB = `M${f1(bx)},${f1(by)} Q${f1(bx + tx * L * .4)},${f1(by + ty * L * .4)} ${f1(ex)},${f1(ey)}`;
          let uc3 = eb.sira === 0 ? `<ellipse class="tomurcuk${uyku ? ' uykuda' : ''}" cx="${f1(ex)}" cy="${f1(ey)}" rx="5" ry="3.8"/>`
            : (uyku ? '' : yaprakCiz(ex - 4, ey, -30, 6.5, 3.2, renk[0]) + yaprakCiz(ex + 4, ey, 30, 6.5, 3.2, renk[1]))
              + (eb.sira === 2 ? cicekCiz(ex, ey, 5, uyku) : eb.sira === 3 ? meyveCiz(ex, ey, 4.6, false, uyku) : eb.sira === 4 ? meyveCiz(ex, ey, 5.6, true, uyku) : '');
          let aci = Math.atan2(dy, dx) * 180 / Math.PI, bas = 'start';
          if (dx < 0) { aci += 180; bas = 'end'; } // yazı ters dönmesin
          const lx = ex + dx * 9, ly = ey + dy * 9;
          const ad = `${b.no ? b.no + ' ' : ''}${b.ad}`;
          const bilgiB = [eb.uzun + (b.evreYok ? ' (evre yazılmamış)' : ''), b.alt.length && `${b.alt.length} alt başlık`, b.not].filter(Boolean).join(' · ');
          kollar.push(`<g class="dal bolum-dal ${c}" data-oda="${kacis(o.id)}" data-p="${projeSira}" data-sira="${j}" data-onizleme="${kacis(`${ad} · ${bilgiB} · tıkla: proje ağacı`)}" tabindex="0" role="button" aria-label="${kacis(`bölüm ${ad} · ${bilgiB} · proje ağacını aç`)}">`
            + `<path class="dal-alan" d="M${f1(bx + dx * 10)},${f1(by + dy * 10)} L${f1(ex)},${f1(ey)}" style="stroke-width:12px"/><path class="dal-odak" d="${yolB}" stroke-width="9"/>`
            + `<path class="dal-govde ${c}" d="${yolB}" stroke-width="2.4"/>${uc3}`
            + `<text class="bolum-ad" x="${f1(lx)}" y="${f1(ly)}" text-anchor="${bas}" dominant-baseline="middle" transform="rotate(${aci.toFixed(0)} ${f1(lx)} ${f1(ly)})">${kacis(sinirla(ad, 32))}</text></g>`);
        });
      }
      // Proje ağacı: alt başlıklar dalın altına doğru açılan ince dallar; ucunda kendi evresinin biçimi, yanında numarası.
      // Her biri ayrı seçilir (üstüne gelince / Tab: tam ad · evre · not).
      const inceler = [];
      (o.altlar ?? []).forEach((a, j, hep) => {
        const ea = EVRE[a.evre] ?? EVRE.filiz;
        const t = .3 + (hep.length > 1 ? j / (hep.length - 1) : .5) * .62;
        const [bx, by] = bez(p, t), [tx, ty] = teget(p, t), [nx, ny] = altNormal(tx, ty);
        const L = 30 + rnd() * 8;
        let dx = tx * .5 + nx * .9, dy = ty * .5 + ny * .9; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        const ex = bx + dx * L, ey = by + dy * L;
        const yolI = `M${f1(bx)},${f1(by)} Q${f1(bx + tx * L * .45)},${f1(by + ty * L * .45 + 3)} ${f1(ex)},${f1(ey)}`;
        let uc2 = '';
        if (ea.sira === 0) uc2 = `<ellipse class="tomurcuk${uyku ? ' uykuda' : ''}" cx="${f1(ex)}" cy="${f1(ey)}" rx="4.5" ry="3.4"/>`;
        else {
          uc2 = uyku ? '' : yaprakCiz(ex - 4, ey - 1, -30, 6, 3, renk[0]) + yaprakCiz(ex + 4, ey + 1, 30, 6, 3, renk[1]);
          if (ea.sira === 2) uc2 += cicekCiz(ex, ey + 6, 4.5, uyku);
          if (ea.sira === 3) uc2 += meyveCiz(ex, ey + 7, 4.2, false, uyku);
          if (ea.sira === 4) uc2 += meyveCiz(ex, ey + 7, 5.2, true, uyku);
        }
        const sag = dx >= 0;
        const etiket = a.no ?? sinirla(a.ad, 12);
        const lx = ex + (sag ? 9 : -9), ly = ey + 16;
        const ad = `${a.no ? a.no + ' ' : ''}${a.ad}`;
        const bilgiA = [ea.uzun + (a.evreYok ? ' (evre yazılmamış)' : ''), a.not].filter(Boolean).join(' · ');
        const silikA = arama && !kucuk(`${ad} ${a.not ?? ''}`).includes(arama);
        // Tab'da yalnız bölümler durur (alt başlıklar bölümün erişim adında okunur); fareyle her ince dal ayrı seçilir.
        inceler.push(`<g class="dal ince-dal ${c}${silikA ? ' silik' : ''}" data-id="${kacis(o.id)}" data-k="${kacis(`${o.tohumAnahtar}|${a.no ?? a.ad}`)}" data-onizleme="${kacis(`${ad} · ${bilgiA}`)}" aria-hidden="true">`
          // fare alanı dalın dibinden 12 px ötede başlar: bölüm dalının üstü bölüme kalsın
          + `<path class="dal-alan" d="M${f1(bx + dx * 12)},${f1(by + dy * 12)} L${f1(ex)},${f1(ey)}"/><circle class="dal-alan-uc" cx="${f1(ex)}" cy="${f1(ey + 4)}" r="9"/><path class="dal-odak" d="${yolI}" stroke-width="8"/><path class="dal-govde ${c}" d="${yolI}" stroke-width="2"/>${uc2}`
          + `<text class="ince-ad" x="${f1(lx)}" y="${f1(ly)}"${sag ? '' : ' text-anchor="end"'}>${kacis(etiket)}</text></g>`);
      });
      // Ad: dalın üst yanında, gövdeye yakın yarıda. Sol dallarda yol uçtan gövdeye çizilir ki yazı ters dönmesin;
      // iki yanda da yazı gövdeden aynı uzaklıkta başlar (sol: sona hizalı %88, sağ: başa hizalı %12).
      const ust2 = p.map(q => [q[0], q[1] - kalin / 2 - 6]);
      const ey = sol ? ust2.slice().reverse() : ust2;
      const eid = `agac-etiket-${i}`;
      etiketYollari.push(`<path id="${eid}" d="${yol(ey)}"/>`);
      g.push(`<text class="dal-ad ${c}"${sol ? ' text-anchor="end"' : ''}><textPath href="#${eid}" startOffset="${sol ? '88%' : '12%'}">${odak ? '<tspan class="dal-yildiz">★ </tspan>' : ''}${kacis(adMetin)}${projeVar ? '<tspan class="dal-proje"> ⋔</tspan>' : ''}${tarih ? `<tspan class="dal-tarih"> · ${kacis(tarih)}</tspan>` : ''}</textPath></text>`);
      if (sq) {
        const gen = sq > 1 ? 15 : 11;
        const sx = Math.min(W - gen - 4, Math.max(gen + 4, uc[0] + yon * 22)), sy = Math.max(15, uc[1] - 22);
        // Soru işareti konuşma balonu biçiminde (köşeli + kuyruk): yuvarlak meyvelerle karışmasın
        g.push(`<g class="dal-soru"><path d="M${f1(sx - 6)},${f1(sy + 10)} l-4,8 l10,-8 z"/><rect x="${f1(sx - gen)}" y="${f1(sy - 11)}" width="${gen * 2}" height="22" rx="4"/><text x="${f1(sx)}" y="${f1(sy + 4.5)}">?${sq > 1 ? sq : ''}</text></g>`);
      }
      // Hasat: uçta altın halkalı tek altın meyve (olgun meyvelerden ayrılsın) ve dalın dışında "Kitaplıkta gör"
      // bağlantısı (dalın kendisi düğme; bağlantı onun içine konmaz). Odakta arkada kalan dalda bağlantı çizilmez.
      const hasat = hasatlar.get(o.tohumAnahtar) ?? null;
      let hasatBag = '';
      if (hasat) {
        const hx = uc[0] - yon * 4, hy = uc[1] + 17;
        g.push(`<g class="hasat-isaret"><line class="sap" x1="${f1(hx)}" y1="${f1(uc[1] + 2)}" x2="${f1(hx)}" y2="${f1(hy - 7)}"/><circle class="hasat-halka" cx="${f1(hx)}" cy="${f1(hy)}" r="10.5"/>${meyveCiz(hx, hy, 6.5, true, false)}</g>`);
        if (!arkada) hasatBag = hasatSvgBag(hasat, hx + yon * 14, hy + 24, sol);
      }
      // tıklama alanı: dal boyunca kalın görünmez çizgi
      g.unshift(`<path class="dal-alan" d="${yol(p)}"/>`);
      const zaman = zamanMetni(o);
      const sirada = o.isaretsiz ? null : o.durum?.alanlar?.['sıradaki'];
      // Önizleme satırı ile ekran okuyucu aynı bilgiyi alır (önizleme aria-hidden)
      const bilgi = PR
        ? [e.uzun + (o.evreYok ? ' (evre yazılmamış)' : ''), o.altlar?.length && `${o.altlar.length} alt başlık`, o.evreNot].filter(Boolean)
        : [e.uzun + (uyku ? ', uykuda' : c === 'soluk' ? ', soluk' : ''), zaman, sq && `${sq} soru seni bekliyor`, tarih && `son tarih ${tarih}`, o.hedef && `hedef: ${o.hedef}`, sirada && `sıradaki: ${sirada}`, o.evreNot, hasat && `hasat: ${hasat.map(y => y.kisaAd ?? y.baslik).join(', ')} yayımlandı, kitaplıkta (${HASAT_GUN - hasat[0].gecen} gün daha altın meyveli)`, projeVar && (acik ? 'açık: bölüme tıkla → proje ağacı · dala tıkla → panel · Esc → bütün ağaç' : '⋔ işaretine tıkla: bölümleri dalda aç')].filter(Boolean);
      // Proje ağacında arama bölüm adında, notunda ve alt başlıklarında (odanın adında değil: her bölüm onu taşır)
      const aranan = PR ? [o.gorunenAd, o.evreNot, e.ad, ...(o.altlar ?? []).flatMap(a => [`${a.no ?? ''} ${a.ad}`, a.not])]
        : [o.gorunenAd, o.ad, sirada, o.hedef, e.ad, e.uzun, ...(o.isaretsiz ? [] : o.oturumlar.map(s => s.baslik))];
      const silik = arama && !aranan.some(x => kucuk(x).includes(arama));
      if (!silik) uyanSay++;
      const altOku = PR && o.altlar?.length ? ` · alt başlıklar: ${o.altlar.map(a => `${a.no ? a.no + ' ' : ''}${a.ad} (${(EVRE[a.evre] ?? EVRE.filiz).ad}${a.evreYok ? ', evre yazılmamış' : ''})`).join('; ')}` : '';
      const erisim = PR ? `bölüm ${o.gorunenAd} · ${bilgi.join(' · ')}${altOku}${silik ? ' · aramaya uymuyor' : ''}`
        : `${odak ? 'odakta, ' : ''}${o.gorunenAd}${o.gorunenAd !== o.ad ? ` (${o.ad})` : ''} · ${bilgi.join(' · ')}${silik ? ' · aramaya uymuyor' : ''}`;
      const onizleme = [(odak ? '★ ' : '') + kisaHam(o), ...bilgi].join(' · ');
      // (dizi sonunda ters çevrilir: ince dallar Tab sırasında kendi bölümünden hemen sonra gelsin diye önce eklenir)
      {
        const sonTarih = o.isaretsiz ? null : o.durum?.sonTarih;
        const tarihYazi = tarih ? (gun < 0 ? tarih : `${tarih} kaldı`) : sonTarih && !isNaN(new Date(`${sonTarih}T00:00:00`)) ? new Date(`${sonTarih}T00:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
        listeSatirlari.push(`<li${silik ? ' class="silik"' : ''}><button type="button" class="dal-satir" data-id="${kacis(o.id)}" data-k="${kacis(o.tohumAnahtar)}">
          <span class="dal-satir-ad">${odak ? '★ ' : ''}${kacis(o.gorunenAd)}${sq ? ` <span class="isaret-soru">?${sq > 1 ? sq : ''}</span>` : ''}</span>
          <span class="dal-satir-evre">${kacis(e.ad)}${o.evreYok ? ' (yazılmamış)' : ''}</span>
          <span class="dal-satir-tarih${gun !== null && gun <= 7 ? ' yakin' : ''}">${tarihYazi ? `son tarih: ${kacis(tarihYazi)}` : ''}</span></button>${hasat ? hasatSatirlari(hasat) : ''}</li>`);
      }
      const dalG = `<g class="dal ${c}${silik ? ' silik' : ''}${acik ? ' acik' : ''}${arkada ? ' arka' : ''}"${projeVar ? ` data-genis="${kacis(o.tohumAnahtar)}"` : ''} data-id="${kacis(o.id)}" data-k="${kacis(o.tohumAnahtar)}" data-onizleme="${kacis(onizleme)}" tabindex="${arkada ? -1 : 0}"${arkada ? ' aria-hidden="true"' : ''} role="button" aria-label="${kacis(erisim)}">${g.join('')}</g>`;
      // Açık dal ve kolları ayrı tutulur: en sonda (en üstte) çizilir, Tab dal → 1. bölüm → son bölüm sırasıyla gider
      // (hasat bağlantısı Tab sırasında dalın hemen ardından gelir)
      if (acik) odakParca.push(dalG, hasatBag, ...kollar);
      else dalParca.push(...inceler.reverse(), hasatBag, dalG);
    });
    // Tab sırası üstten alta: DOM'da üstteki (yeni) dallar önce
    parca.push(...dalParca.reverse(), ...odakParca);
    // Tepedeki taç: iki kolun ucunda yaprak öbekleri; rengi ve dolgunluğu en üstteki üç dalın canlılığından
    // (üst dallar uykudaysa tepe de kış: az, gri yaprak)
    // yalnız yapraklı (filiz olmayan, uykuda olmayan) üst dallar sayılır; hiçbiri yoksa tepe kış
    const ustCan = dallar.slice(-3).filter(o => (EVRE[o.evre]?.sira ?? 1) >= 1).map(canlilik);
    const tepeRenk = ustCan.includes('canli') ? R.canli : ustCan.includes('soluk') ? R.soluk : R.uykuda;
    const tepeKis = !ustCan.includes('canli') && !ustCan.includes('soluk');
    const tr = tohum('tepe');
    for (const [cx, cy, say] of [[GX - 40, govdeUst - 38, 11], [GX + 34, govdeUst - 46, 11], [GX - 2, govdeUst - 14, 8]]) {
      for (let k = 0; k < (tepeKis ? Math.ceil(say / 3) : say); k++) {
        const halka = k < say - 4 ? 22 : 9, a = (k / say) * Math.PI * 2 * 2 + tr();
        const ax = cx + Math.cos(a) * halka * 1.15, ay = cy + Math.sin(a) * halka * .8;
        parca.push(yaprakCiz(ax, ay, a * 180 / Math.PI, 12, 6, tepeRenk[k % 3]));
      }
    }

    const sayim = Object.fromEntries(Object.keys(EVRE).map(k => [k, dallar.filter(o => (o.evre ?? 'yaprak') === k).length]));
    const canSay = c => dallar.filter(o => canlilik(o) === c).length;
    const simge = ic => `<svg viewBox="0 0 30 20" aria-hidden="true">${ic}</svg>`;
    const lejant1 = Object.entries(EVRE).map(([k, e]) => `<span class="evre-lejant">${simge(lejantSimge(k))}${e.ad} <b>${sayim[k]}</b></span>`).join('');
    const lejant2 = `<span class="evre-lejant">${simge(`<path class="dal-govde canli" d="M2,16 Q14,12 28,4" stroke-width="3"/>${yaprakCiz(16, 13, -25, 6, 3, R.canli[0])}`)}canlı (7 gün) <b>${canSay('canli')}</b></span>`
      + `<span class="evre-lejant">${simge(`<path class="dal-govde soluk" d="M2,16 Q14,12 28,4" stroke-width="3"/>${yaprakCiz(16, 13, -25, 6, 3, R.soluk[0])}`)}soluk (7–30 gün) <b>${canSay('soluk')}</b></span>`
      + `<span class="evre-lejant">${simge('<path class="dal-govde uykuda" d="M2,16 Q14,12 28,4" stroke-width="3"/>')}uykuda (30+ gün) <b>${canSay('uykuda')}</b></span>`
      + `<span class="evre-lejant ayrac"><span class="dal-proje-l">⋔</span> başlık listesi var (⋔ işaretine tıkla: bölümler dalda açılır)</span>`
      + (hasatlar.size ? `<span class="evre-lejant">${simge(`<circle class="hasat-halka" cx="15" cy="10" r="8"/>${meyveCiz(15, 10, 5, true, false)}`)}hasat: yeni yayımlandı (${HASAT_GUN} gün)</span>` : '')
      + `<span class="evre-lejant"><span class="isaret-soru">?</span> seni bekleyen soru</span><span class="evre-lejant"><span class="dal-yildiz-l">★</span> odakta</span><span class="evre-lejant"><span class="dal-tarih-l">n gün</span> son tarih</span>`;
    const tahmin = dallar.filter(o => o.evreKaynak === 'tahmin').length;
    // Evrelerin gözden geçirilmesi: en son ne zaman; kaç dalın evresi 14 günden eski (ya da hiç verilmemiş)
    const tarihler = dallar.map(o => Date.parse(o.evreTarih ?? '') || 0);
    const enSon = Math.max(0, ...tarihler);
    const eskiSay = tarihler.filter(t => !t || Date.now() - t > 14 * GUN).length;
    const evreSatiri = (enSon ? `Evreler en son ${new Date(enSon).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} gözden geçirildi.` : 'Evreler henüz gözden geçirilmedi.')
      + (eskiSay ? ` ${eskiSay} dalın evresi 14 günden eski ya da hiç verilmedi; Claude'a "ağacı güncelle" de.` : '');
    const aramaSatiri = arama ? (uyanSay ? `Aramaya ${uyanSay} dal uyuyor; ötekiler soluk.` : 'Aramaya uyan dal yok.') : '';
    const ilk = aramaSatiri || (PR ? 'Bir bölümün ya da alt başlığın üstüne gel ya da Tab ile seç: ad · evre · not.' : 'Bir dalın üstüne gel ya da Tab ile seç: ad · evre · son mesaj · soru · son tarih · hedef · sıradaki.');
    let aciklama, svgAd, bolumAd;
    if (PR) {
      const altSay = dallar.reduce((t, o) => t + (o.altlar?.length ?? 0), 0);
      const ileri = dallar.filter(o => (EVRE[o.evre]?.sira ?? 0) >= 3).length;
      const yokSay = dallar.filter(o => o.evreYok).length + dallar.reduce((t, o) => t + (o.altlar ?? []).filter(a => a.evreYok).length, 0);
      const gT = PR.guncellendi ? new Date(PR.guncellendi).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) : null;
      // Özet evre dağılımıdır ("13 çiçek · 3 yaprak"); "0/16 meyve" gibi bir oran ilerlemeyi gizliyordu
      const dagilim = Object.entries(EVRE).map(([k, ev]) => [ev.ad, dallar.filter(o => o.evre === k).length]).filter(([, k]) => k).reverse().map(([a, k]) => `${k} ${a}`).join(' · ');
      aciklama = `Her dal bir bölüm (1. bölüm en altta), ince dallar alt başlıklar. ${n} bölüm${altSay ? `, ${altSay} alt başlık` : ''}: <b>${kacis(dagilim)}</b>${ileri ? ` (${ileri} bölüm meyve ve üstünde)` : ''}. `
        + `Başlıkları ve evreleri odanın yöneticisi yazar ve çalışma ilerledikçe günceller (<span class="yol">${kacis(PR.dosya ?? '')}</span>${gT ? `, en son ${gT}` : ''}); ağaç dakikada bir kendiliğinden yenilenir.`
        + (yokSay ? ` <span class="bayat-not">${yokSay} başlığın evresi yazılmamış ya da tanınmadı (filiz çizildi).</span>` : '');
      svgAd = `${PR.ad} proje ağacı, ${n} bölüm`; bolumAd = `Proje ağacı: ${PR.ad}`;
    } else {
      aciklama = `Her dal bir çalışma; aşağıdaki dallar daha olgun. Canlılık senin son mesajından. Dala tıkla: ayrıntı ve evreyi değiştirme.${tahmin ? ` ${tahmin} dalın evresi tahmin.` : ''} <span class="${eskiSay ? 'bayat-not' : ''}">${evreSatiri}</span>`;
      svgAd = `Akademik çalışmalar ağacı, ${n} dal`; bolumAd = 'Akademik ağaç: 03 katındaki çalışmalar';
    }
    kap.innerHTML = `<section class="agac${PR ? ' proje-agaci' : ''}" aria-label="${kacis(bolumAd)}">
      ${baslikHtml}
        <p class="soluk">${aciklama}</p></div>
      <svg class="agac-svg" viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W}/${H};${H > 640 ? `max-height:${H}px` : ''}" role="group" aria-label="${kacis(svgAd)}"><defs>${etiketYollari.join('')}</defs>${parca.join('')}</svg>
      <div class="agac-yakin" role="group" aria-label="Yakınlaştırma"><button type="button" data-z="+" title="Yakınlaştır (+; tam ekranda tekerlek, normalde Ctrl + tekerlek)" aria-label="Yakınlaştır">+</button><button type="button" data-z="-" title="Uzaklaştır (−)" aria-label="Uzaklaştır">−</button><button type="button" data-z="0" title="Başa dön (0)" aria-label="Başa dön">⟲</button></div>
      <p class="agac-onizleme" id="agac-onizleme" aria-hidden="true">${kacis(ilk)}</p>
      <ul class="agac-liste" aria-label="${kacis(PR ? 'Bölümler listesi' : 'Dallar listesi')}">${listeSatirlari.reverse().join('')}</ul>
      <div class="agac-lejant">${lejant1}</div>${PR ? '' : `<div class="agac-lejant">${lejant2}</div>`}
    </section>`;
    // Arama sonucu, sayfada bir kez kurulan canlı bölgeden duyurulur (yalnız metin değişince)
    const duyuru = document.getElementById('agac-duyuru');
    if (duyuru && duyuru.textContent !== aramaSatiri) duyuru.textContent = aramaSatiri;
    const oniz = kap.querySelector('#agac-onizleme');
    const goster = d => { oniz.textContent = d.dataset.onizleme; oniz.classList.add('dolu'); };
    // fare çıkınca klavye odağındaki dal (varsa) yeniden gösterilir
    const birak = () => { const f = kap.querySelector('.dal:focus'); if (f) return goster(f); oniz.textContent = ilk; oniz.classList.remove('dolu'); };
    for (const d of kap.querySelectorAll('.dal')) {
      d.addEventListener('mouseenter', () => goster(d)); d.addEventListener('focus', () => goster(d));
      d.addEventListener('mouseleave', birak); d.addEventListener('blur', () => setTimeout(birak));
    }
    // Ağaç büyüyebildiği kadar büyür: uzun dallar ve yazıları sabit 1000 birimlik alanın dışına taşarsa kesilmesin diye
    // çizim alanı içeriğin gerçek sınırına göre genişletilir (gövde ortada kalsın: iki yana eşit pay). Odak yoksa geçerli.
    if (!(!PR && acikDal)) try {
      const svgEl = kap.querySelector('.agac-svg'), b = svgEl.getBBox();
      if (b.width > 0) {
        const pay = 16, tasma = Math.max(0, pay - b.x, b.x + b.width + pay - W);
        const ustTasma = Math.max(0, pay - b.y), altTasma = Math.max(0, b.y + b.height + pay - H);
        if (tasma || ustTasma || altTasma) svgEl.setAttribute('viewBox', `${f1(-tasma)} ${f1(-ustTasma)} ${f1(W + 2 * tasma)} ${f1(H + ustTasma + altTasma)}`);
      }
    } catch {}
    // Odak: görünüm açık dala ve bölüm kollarına yakınlaşır (zihin haritasında bir dalı öne almak gibi)
    if (!PR && acikDal) {
      const svgEl = kap.querySelector('.agac-svg'), g = kap.querySelector('.dal.acik');
      // dal kalmadıysa odak kapanır ve ağaç odaksız yeniden çizilir (yoksa bütün dallar silik ve tıklanmaz kalırdı)
      if (!g) { acikDal = null; window.agacCiz(odalar, kap, secenek); return; }
      try {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const b of [g, ...kap.querySelectorAll('.bolum-dal')].map(x => x.getBBox())) {
          x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
        }
        const pad = 36, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const w = Math.max(x1 - x0 + 2 * pad, 560), h = Math.max(y1 - y0 + 2 * pad, 340);
        svgEl.setAttribute('viewBox', `${f1(cx - w / 2)} ${f1(cy - h / 2)} ${f1(w)} ${f1(h)}`);
        svgEl.classList.add('odakli');
        oniz.textContent = `Odakta: ${acikAd} — bölüme tıkla: proje ağacı · dala tıkla: panel · Esc ya da boş yere tıkla: bütün ağaç`;
        oniz.classList.add('dolu');
      } catch {}
    }
    // Yakınlaştırma ve kaydırma: hangi ağaca / hangi odağa bakıldığı anahtardır; dakikalık yenilemede görünüş korunur
    const svgSon = kap.querySelector('.agac-svg');
    if (svgSon && typeof svgSon.getBoundingClientRect === 'function') yakinlastirmaKur(svgSon, PR ? `p|${PR.oda.id}|${PR.ad}` : `a|${acikDal ?? ''}`);
  };

  // --- Yakınlaştırma / kaydırma (ağaç ve proje ağacı) ---
  // Tam ekranda (odak modunda) tekerlek yakınlaştırır; normal sayfada Ctrl + tekerlek (yoksa sayfa kayar). Tutup
  // sürüklemek kaydırır, iki parmak yakınlaştırır; + − ⟲ düğmeleri ve + / − / 0 tuşları da var. En çok 12 kat.
  // Sürüklemeden sonra gelen tıklama dalı açmaz (yanlışlıkla panel açılmasın).
  let gorus = null, suruklendi = false, aktif = null;
  function yakinlastirmaKur(svg, anahtar) {
    const temel = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    let vb = gorus?.anahtar === anahtar ? gorus.vb.slice() : temel.slice();
    const uygula = () => {
      svg.setAttribute('viewBox', vb.map(n => n.toFixed(1)).join(' '));
      gorus = { anahtar, vb: vb.slice() };
      svg.classList.toggle('yakin', vb[2] < temel[2] * .98);
    };
    uygula();
    const olcu = () => { const r = svg.getBoundingClientRect(); const s = Math.min(r.width / vb[2], r.height / vb[3]) || 1; return { r, s, ox: r.left + (r.width - vb[2] * s) / 2, oy: r.top + (r.height - vb[3] * s) / 2 }; };
    const olcekle = (k, cx, cy) => {
      const { r, s, ox, oy } = olcu();
      if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
      const px = vb[0] + (cx - ox) / s, py = vb[1] + (cy - oy) / s;
      const w = Math.min(temel[2] * 1.5, Math.max(temel[2] / 12, vb[2] * k)), f = w / vb[2];
      vb = [px - (px - vb[0]) * f, py - (py - vb[1]) * f, w, vb[3] * f]; uygula();
    };
    aktif = { olcekle, sifirla: () => { vb = temel.slice(); uygula(); } };
    svg.addEventListener('wheel', e => {
      if (!document.body.classList.contains('agac-tam') && !e.ctrlKey) return;
      e.preventDefault(); olcekle(Math.exp(e.deltaY * .0015), e.clientX, e.clientY);
    }, { passive: false });
    const imler = new Map(); let bas = null, cimdik = null;
    svg.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      imler.set(e.pointerId, [e.clientX, e.clientY]);
      if (imler.size === 1) { bas = { x: e.clientX, y: e.clientY, vb: vb.slice() }; suruklendi = false; }
      else if (imler.size === 2) { const [a, b] = [...imler.values()]; cimdik = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, w: vb[2] }; bas = null; }
    });
    svg.addEventListener('pointermove', e => {
      if (!imler.has(e.pointerId)) return;
      imler.set(e.pointerId, [e.clientX, e.clientY]);
      if (imler.size === 2 && cimdik) {
        const [a, b] = [...imler.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
        suruklendi = true; olcekle((cimdik.w * cimdik.d / d) / vb[2], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); return;
      }
      if (!bas) return;
      const dx = e.clientX - bas.x, dy = e.clientY - bas.y;
      if (!suruklendi && Math.hypot(dx, dy) < 6) return;
      if (!suruklendi) { suruklendi = true; svg.classList.add('suruk'); try { svg.setPointerCapture(e.pointerId); } catch {} }
      const s = olcu().s;
      vb = [bas.vb[0] - dx / s, bas.vb[1] - dy / s, vb[2], vb[3]]; uygula();
    });
    const birak = e => { imler.delete(e.pointerId); if (imler.size < 2) cimdik = null; if (!imler.size) { bas = null; svg.classList.remove('suruk'); setTimeout(() => { suruklendi = false; }, 0); } };
    svg.addEventListener('pointerup', birak); svg.addEventListener('pointercancel', birak);
    svg.addEventListener('click', e => { if (suruklendi) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  document.addEventListener('click', e => {
    const z = e.target.closest?.('.agac-yakin button[data-z]'); if (!z || !aktif) return;
    e.stopPropagation();
    if (z.dataset.z === '0') aktif.sifirla(); else aktif.olcekle(z.dataset.z === '+' ? 1 / 1.4 : 1.4);
  });
  // Tıklama: ⋔ işaretine tıklanınca dal yerinde açılır (dalın kendisi paneli açar); açık dalın bölüm koluna tıklamak o projenin
  // proje ağacını açar; ağacın boş yerine ya da "✕ Bütün ağaç"a tıklamak odağı kapatır. Yakalama evresinde çalışır ki
  // ofis.js'in "dala tıkla → panel" işleyicisinden önce gelsin.
  window.agacOdakSifirla = () => { acikDal = null; }; // ofis.js: panelden proje ağacına geçerken
  // Paneldeki "⋔ Dalda aç": odanın ⋔ dalını odağa alır (ağaç görünümünde değilse önce ona geçer)
  window.agacDalAc = anahtar => {
    if (!anahtar) return;
    const gecis = document.body.dataset.gorunum !== 'agac' || new URLSearchParams(location.search).has('proje');
    acikDal = anahtar; // çizim bu dalı açık çizer (dal yoksa çizim öncesi kendiliğinden kapanır)
    if (window.akademikAgacaGec) window.akademikAgacaGec(); // 2B/3B ya da proje ağacındaysa akademik ağaca geç
    else if (typeof binaCiz === 'function') binaCiz();
    if (gecis && !document.body.classList.contains('agac-tam')) document.querySelector('#bina')?.scrollIntoView({ block: 'start' }); // başka görünümden gelindi: ağaç görünsün
    const acikEl = document.querySelector('#bina .dal.acik');
    acikEl?.focus({ preventScroll: true });
    // panel kapanınca odak açık dala dönsün (2B'deki eski öğe artık yok)
    if (acikEl && typeof cekmeceOncekiOdak !== 'undefined' && typeof odakYolu === 'function') cekmeceOncekiOdak = { el: acikEl, yol: odakYolu(acikEl) };
  };
  const odakKapat = () => { if (!acikDal) return false; acikDal = null; if (typeof binaCiz === 'function') binaCiz(); document.querySelector('#bina .agac-tam-dugme')?.focus({ preventScroll: true }); return true; };
  document.addEventListener('click', e => {
    // Paneldeki "⋔ Dalda aç" her görünümde çalışır (gerekirse ağaca geçer)
    const pd = e.target.closest?.('.dal-odak-dugme');
    if (pd) { e.stopPropagation(); window.agacDalAc?.(pd.dataset.anahtar); return; }
    if (document.body.dataset.gorunum !== 'agac' || suruklendi) return; // sürükleme sonrası tıklama sayılmaz
    // Hasat dalının "Kitaplıkta gör" bağlantısı (çizimde ve telefon listesinde): aşağı kayıp ilgili sırtı açar
    const hb = e.target.closest?.('#bina .hasat-bag, #bina .hasat-satir');
    if (hb) { e.preventDefault(); e.stopPropagation(); kitaplikGit(hb.dataset.yayin); return; }
    const bd = e.target.closest?.('#bina .bolum-dal');
    if (bd) { e.stopPropagation(); acikDal = null; window.projeAgaciAc?.(bd.dataset.oda, Number(bd.dataset.p), Number(bd.dataset.sira)); return; }
    if (e.target.closest?.('#bina .agac-odak-kapat')) { e.stopPropagation(); odakKapat(); return; }
    // Dal odağı yalnız istenince açılır: dalın adındaki ⋔ işaretine tıklayınca ya da paneldeki "⋔ Dalda aç" düğmesiyle.
    // Dalın kendisine tıklamak öbür dallardaki gibi paneli açar (ofis.js).
    const d = e.target.closest?.('#bina .dal[data-genis]');
    if (d && e.target.closest('.dal-proje')) {
      if (acikDal === d.dataset.genis) { e.stopPropagation(); odakKapat(); return; } // ⋔ ikinci tıklama: odak kapanır
      {
        e.stopPropagation(); acikDal = d.dataset.genis;
        // panel başka bir odada açıksa bu odaya geçsin (açık panel eski odada kalmasın)
        const c = document.querySelector('#cekmece');
        if (c && !c.hidden && typeof cekmeceAc === 'function') { cekmeceAc(d.dataset.id); cekmeceKaynak = d.dataset.k; } // kaynak bu dal: ikinci tıklama paneli kapatmasın, açık kalsın
        if (typeof binaCiz === 'function') binaCiz();
        document.querySelector('#bina .dal.acik')?.focus({ preventScroll: true });
      }
      return;
    }
    if (acikDal && e.target.closest?.('#bina .agac-svg') && !e.target.closest('.dal')) odakKapat();
  }, true);
  function lejantSimge(k) {
    const dal = '<path class="dal-govde canli" d="M2,16 Q14,12 28,4" stroke-width="3"/>';
    if (k === 'filiz') return dal + '<ellipse class="tomurcuk" cx="27" cy="5" rx="3.5" ry="2.6"/>';
    const y = '<ellipse class="yaprak" cx="12" cy="16" rx="6" ry="3" fill="#4f9a4a" transform="rotate(-20 12 16)"/><ellipse class="yaprak" cx="25" cy="8" rx="5" ry="2.6" fill="#6cb35f" transform="rotate(-30 25 8)"/>';
    if (k === 'yaprak') return dal + y;
    if (k === 'cicek') return dal + y + cicekCiz(20, 14, 5, false);
    if (k === 'meyve') return dal + y + meyveCiz(20, 15, 4, false, false);
    return dal + y + meyveCiz(20, 14, 5, true, false);
  }
  window.AGAC_EVRE = EVRE;

  // Tam ekran: sayfanın geri kalanı gizlenir, ağaç bütün pencereyi kaplar (body.agac-tam). Tarayıcı izin verirse
  // gerçek tam ekran da açılır (sayfanın tamamı; böylece dakikalık yeniden çizim ve çekmece tam ekranda da çalışır).
  // ⛶ düğmesi ya da F aç/kapa; Esc çıkar (çekmece açıksa önce çekmeceyi kapatır). Adreste ?gorunum=agac&tam=1 ile açılır.
  let apiIle = false;
  const tamYenile = () => { if (document.body.dataset.gorunum === 'agac' && typeof veri !== 'undefined' && veri) binaCiz(); };
  async function agacTamEkran(ac = !document.body.classList.contains('agac-tam')) {
    if (ac) {
      document.body.classList.add('agac-tam');
      try { await document.documentElement.requestFullscreen(); apiIle = true; } catch { apiIle = false; }
      // Gerçek tam ekranda Esc'i tarayıcı yutar; kilitlenebiliyorsa sayfaya gelsin ki sıra panel → dal odağı → tam ekran olsun
      if (apiIle) try { await navigator.keyboard?.lock?.(['Escape']); } catch {}
    } else {
      document.body.classList.remove('agac-tam');
      try { navigator.keyboard?.unlock?.(); } catch {}
      if (document.fullscreenElement) { apiIle = false; await document.exitFullscreen().catch(() => {}); }
    }
    tamYenile();
    document.querySelector('.agac-tam-dugme')?.focus();
  }
  window.agacTamEkran = agacTamEkran;
  document.addEventListener('click', e => { if (e.target.closest?.('.agac-tam-dugme')) agacTamEkran(); if (e.target.closest?.('#tazele')) setTimeout(() => hasatTazele(true), 0); }); // Yenile: hasat da yeniden alınsın (kitaplik.js'in Yenile isteği açıldıktan sonra: aynı isteği paylaşır)
  // Tarayıcının kendi tam ekranından (Esc) çıkılınca sayfa içi tam pencere de kapanır
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && apiIle && document.body.classList.contains('agac-tam')) { apiIle = false; document.body.classList.remove('agac-tam'); tamYenile(); }
  });
  document.addEventListener('keydown', e => {
    if (document.body.dataset.gorunum !== 'agac' || e.ctrlKey || e.altKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); agacTamEkran(); }
    else if ((e.key === '+' || e.key === '=') && aktif) { e.preventDefault(); aktif.olcekle(1 / 1.4); }
    else if ((e.key === '-' || e.key === '_') && aktif) { e.preventDefault(); aktif.olcekle(1.4); }
    else if (e.key === '0' && aktif) { e.preventDefault(); aktif.sifirla(); }
    // Esc sırası: oda çekmecesi → kitap ayrıntısı → dal odağı → tam ekran
    else if (e.key === 'Escape') {
      if (e.defaultPrevented || document.querySelector('#cekmece')?.hidden === false ||
          document.activeElement?.closest('.kitaplik') || document.querySelector('#kitap-ayrinti')) return;
      if (acikDal) { e.preventDefault(); odakKapat(); }
      else if (document.body.classList.contains('agac-tam')) agacTamEkran(false);
    }
  });
  { const q = new URLSearchParams(location.search); if (q.get('gorunum') === 'agac' && q.get('tam') === '1') document.body.classList.add('agac-tam'); }
})();
