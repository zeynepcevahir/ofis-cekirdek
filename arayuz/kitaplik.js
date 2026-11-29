// Kitaplık: yayımlanmış eserler, ağaç görünümünde ağacın altında. Her raf bir tür (Kitaplar · Makaleler ·
// Ansiklopedi maddeleri · Bildiri özetleri · Editörlük · Söyleşiler); boş raf çizilmez. Kitaplar rafı üç bölümlü
// (Tezden üretilenler · Tenkitli neşir · Özgün); boş bölümde yalnız ince ayraç ve bölüm adı görünür.
// Rafta yalnız sırtlar (renk gerçek kapağın baskın tonundan); tıklayınca rafın altında ayrıntı: kapak, künye, rol,
// ISBN, bağlantı, tez işareti, puanlama karşılığı. Sırtlarda puan yok; toplam puan rafların üstünde tek kutuda (Hoca'nın isteği, 28.11.2026).
// Veri: GET /kitaplik.json (sunucu: kitaplik.mjs; künye web sitesinin yayinlar.bib'inden). ofis.js'nin kacis'ini kullanır.
// ofis.js ağacı çizdikten sonra window.kitaplikCiz(kap) çağırır (ağaç kap.innerHTML'i her çizimde yeniler).
(() => {
  const GUN = 864e5;
  let veri = null, alindi = 0, yukleniyor = null, secili = null, puanAcik = false, puanDokumu = null;
  const renkler = new Map(); // anahtar → { zemin, yazi } (kapaktan)
  // Kapaksız yayınların sırt rengi raf türünden (sakin, kâğıt paletine uyan tonlar)
  const RAF_RENGI = { kitaplar: '#6d4c3d', makaleler: '#4f6d7a', ansiklopedi: '#7a6a3a', bildiriler: '#5d6b52', editorluk: '#6b5670', soylesiler: '#57707a' };
  const BICIM = { kitaplar: 'cilt', makaleler: 'dergi', ansiklopedi: 'fasikul', bildiriler: 'kitapcik', editorluk: 'cilt', soylesiler: 'dergi' };
  const KOYU_YAZI = '#2e2a24';

  async function kitaplikAl() {
    let v = null;
    for (let deneme = 0; deneme < 2; deneme++) {
      if (deneme) await new Promise(coz => setTimeout(coz, 5000)); // Sunucu yeniden başlıyorsa bir kez daha dene.
      try {
        const r = await fetch('kitaplik.json', { cache: 'no-store' });
        if (r.ok) v = await r.json();
        if (v && !v.hata) break;
      } catch {}
    }
    if (v && !(v.hata && !v.yayinlar?.length && veri)) veri = v;
    if (v?.hata) console.warn('kitaplık:', v.hata);
  }

  function yukle() {
    return yukleniyor ??= kitaplikAl().finally(() => { alindi = Date.now(); yukleniyor = null; });
  }

  // Kapağın baskın tonu: küçük tuvalde ortalama, biraz koyulaştırılmış (sırtta yazı okunsun)
  function kapakRengi(y) {
    if (!y.kapak || renkler.has(renkAnahtari(y))) return Promise.resolve();
    return new Promise(coz => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = 24;
          const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
          const d = x.getImageData(0, 0, 24, 24).data;
          // Doygun (renkli) noktalar yeterliyse yalnız onların ortalaması: beyaz zeminli kapak gri sırt vermesin
          const topla = secim => { let r = 0, g = 0, b = 0, n = 0;
            for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
              if (secim(mx ? (mx - mn) / mx : 0)) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } }
            return n ? [n, Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [0, 0, 0, 0]; };
          let [n, r, g, b] = topla(s => s > 0.25);
          if (n < 24) [n, r, g, b] = topla(() => true);
          // Yazı rengi kontrasta göre (WCAG göreli parlaklık): koyu ya da açık yazıdan hangisi daha okunaklıysa;
          // ikisi de 4,5:1'e varmıyorsa zemin açık yazıya göre koyulaştırılır.
          const L = (R, G, B) => [R, G, B].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
          const oran = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          const KOYU = L(0x2e, 0x2a, 0x24), ACIK = L(0xfb, 0xf9, 0xf4);
          let yazi;
          for (let adim = 0; adim < 20; adim++) {
            const z = L(r, g, b), k = oran(z, KOYU), a = oran(z, ACIK);
            if (Math.max(k, a) >= 4.5) { yazi = k >= a ? KOYU_YAZI : '#fbf9f4'; break; }
            [r, g, b] = [r, g, b].map(v => Math.round(v * 0.9));
          }
          renkler.set(renkAnahtari(y), { zemin: `rgb(${r},${g},${b})`, yazi: yazi ?? '#fbf9f4' });
        } catch {}
        coz();
      };
      img.onerror = () => coz();
      img.src = kapakAdresi(y);
    });
  }

  function kapakAdresi(y) { return `kapak/${encodeURIComponent(y.anahtar)}.jpg?v=${encodeURIComponent(y.kapakSurum ?? 0)}`; }
  function renkAnahtari(y) { return `${y.anahtar}|${y.kapakSurum ?? 0}`; }
  const yeniMi = y => y.eklendi && Date.now() - new Date(y.eklendi).getTime() < 30 * GUN;
  const tezAdi = t => t === 'DR' ? 'doktora tezinden' : t === 'YL' ? 'yüksek lisans tezinden' : '';

  function sirt(y, ayrintiAcik) {
    const rk = renkler.get(renkAnahtari(y)) ?? { zemin: RAF_RENGI[y.raf] ?? '#6b6357', yazi: '#fbf9f4' };
    const bicim = BICIM[y.raf] ?? 'cilt';
    const acik = rk.yazi === KOYU_YAZI ? ' acik' : '';
    const etiket = `${y.kisaAd} (${y.yil ?? 'tarihsiz'}${y.tez ? `, ${tezAdi(y.tez)}` : ''})`;
    return `<div class="sirt-yuva"><button type="button" class="sirt ${bicim}${acik}${secili === y.anahtar ? ' secili' : ''}" data-yayin="${kacis(y.anahtar)}"
      style="--sirt:${rk.zemin};--sirt-yazi:${rk.yazi}" aria-expanded="${secili === y.anahtar}"${ayrintiAcik ? ' aria-controls="kitap-ayrinti"' : ''}
      title="${kacis(`${y.baslik} · ${y.yil ?? ''}`)}" aria-label="${kacis(etiket)}">
      ${y.tez ? `<span class="sirt-tez" aria-hidden="true">${kacis(y.tez)}</span>` : ''}
      ${y.raf === 'editorluk' ? '<span class="sirt-ed" aria-hidden="true">Ed.</span>' : ''}
      <span class="sirt-ad" aria-hidden="true">${kacis(y.kisaAd)}</span>
      ${y.raf === 'ansiklopedi' ? '<span class="sirt-muhur" aria-hidden="true">TEES</span>' : ''}
      ${yeniMi(y) ? '<span class="sirt-yeni" aria-hidden="true"></span>' : ''}
    </button></div>`;
  }

  function ayrinti(y) {
    const rk = renkler.get(renkAnahtari(y)) ?? { zemin: RAF_RENGI[y.raf] ?? '#6b6357', yazi: '#fbf9f4' };
    const satir = (ad, d) => d ? `<dt>${kacis(ad)}</dt><dd>${d}</dd>` : ''; // d çağıranda kaçırılmış HTML
    const kisiler = [
      y.yazarlar?.length ? satir(y.yazarlar.length > 1 ? 'Yazarlar' : 'Yazar', kacis(y.yazarlar.join(', '))) : '',
      y.editorler?.length ? satir(y.tur === 'Neşir' ? (y.rol ?? 'Neşreden') : (y.editorler.length > 1 ? 'Editörler' : 'Editör'), kacis(y.editorler.join(', '))) : '',
    ].join('');
    const u = y.uak;
    // Toplamdaki kalem (ortak grupta bütün üyeler aynı kalemdedir): bekleyen, temkinli ya da doğrulanmamış ise nedeniyle
    const k = uakKalemi(y.anahtar);
    const puanMetni = !u?.puan ? '' : k?.bekleyen ? ` · <b>${k.bekleyen} puan bekliyor</b> (toplama katılmadı)`
      : k && k.puan !== u.puan ? ` · ${u.puan} puan karşılığı, <b>${k.puan} puan sayıldı</b>` : ` · <b>${u.puan} puan</b>`;
    const durumlar = [
      y.dogrulanmadi && 'Bu kaydın kanıtı henüz doğrulanmadı.',
      k?.anahtarlar?.length > 1 && `Ortak kalem: ${k.anahtarlar.length} kayıt${k.dogrulanmayan?.length ? `, ${k.dogrulanmayan.length} doğrulanmamış` : ''}.`,
      k?.temkinli && !String(k.not ?? '').includes(k.temkinli) && `Temkinli: ${k.temkinli}`,
      k?.not, k?.uyari,
    ].filter(Boolean);
    const uakHtml = u ? `<div class="uak"><b>${kacis(veri?.puanlama?.baslik || 'Puan karşılığı')}</b>${veri?.puanlama?.aciklama ? ` <span class="soluk">(${kacis(veri.puanlama.aciklama)})</span>` : ''}<br>
      ${u.madde ? `Madde <b>${kacis(u.madde)}</b> · ` : ''}${kacis(u.ad)}${puanMetni}
      ${durumlar.map(d => `<br><span class="uak-durum">${kacis(d)}</span>`).join('')}
      ${u.not ? `<br><span class="soluk">${kacis(u.not)}</span>` : ''}</div>` : '';
    const bag = y.bag && /^https?:\/\//i.test(y.bag) ? `<a href="${kacis(y.bag)}" target="_blank" rel="noopener noreferrer">${y.doi ? `doi: ${kacis(y.doi)}` : 'Yayına git'} ↗</a>` : '';
    return `<div class="kitap-ayrinti" id="kitap-ayrinti" role="region" aria-label="${kacis(y.kisaAd)} · ayrıntı">
      <button type="button" class="kitap-kapat" aria-label="Ayrıntıyı kapat" title="Kapat (Esc)">×</button>
      <div class="kapak">${y.kapak ? `<img src="${kacis(kapakAdresi(y))}" alt="${kacis(y.kisaAd)} kapağı" loading="lazy">`
        : `<div class="kapak-sade" style="--sirt:${rk.zemin};--sirt-yazi:${rk.yazi}">${kacis(y.kisaAd)}</div>`}</div>
      <div class="kunye-metin">
        <h3 tabindex="-1">${kacis(y.baslik)}</h3>
        <p class="isaretler">${y.tur ? `<span>${kacis(y.tur)}</span>` : ''}${y.rol ? `<span>${kacis(y.rol)}</span>` : ''}${y.tez ? `<span class="tez">${kacis(y.tez)} tezi · ${kacis(tezAdi(y.tez))} üretildi</span>` : ''}${yeniMi(y) ? '<span class="yeni">yeni</span>' : ''}</p>
        <dl>${kisiler}${satir('Künye', kacis(y.kunye))}${satir('ISBN', y.isbn ? kacis(y.isbn) : '')}${satir('Not', y.not ? kacis(y.not) : '')}${satir('Bağlantı', bag)}</dl>
        ${uakHtml}
      </div>
    </div>`;
  }

  function uakKalemi(anahtar) {
    for (const m of veri?.uakToplam?.maddeler ?? []) for (const k of m.kalemler ?? []) if (k.anahtarlar?.includes(anahtar)) return k;
    return null;
  }

  // Uzmanın özetini (docentlik.json → ozet) Kitaplık'ın hesabıyla karşılaştırır. Uzmanın "temkinli"si kesin + koşulludur;
  // karşılığı u.toplam (u.kesin değil). Kesin ve doktora sonrası da varsa karşılaştırılır. Aynıysa tek kısa satır,
  // farklıysa hangi sayının farklı olduğu (iki değer birlikte; biri sessizce seçilmez). Karşılaştırılacak sayı yoksa ''.
  function uzmanKarsilastir(ozet, u) {
    if (!ozet || !u) return '';
    const sayi = x => Number.isFinite(x);
    const ciftler = [['toplam (kesin + koşullu)', ozet.temkinli, u.toplam], ['doktora sonrası', ozet.temkinliSonrasi, u.sonrasi],
      ['kesin', ozet.kesin, u.kesin]]
      .filter(([, a, b]) => sayi(a) && sayi(b));
    if (!ciftler.length) return '';
    const farklar = ciftler.filter(([, a, b]) => Math.abs(a - b) > 0.005);
    if (!farklar.length) {
      const ana = [ozet.temkinli, ozet.temkinliSonrasi].filter(sayi);
      return `uzmanın hesabıyla aynı${ana.length ? ` (${ana.join(' / ')})` : ''}`;
    }
    return `uzmanın hesabından farklı: ${farklar.map(([ad, a, b]) => `${ad} uzmanda ${a}, Kitaplık'ta ${b}`).join('; ')}`;
  }

  // Kısmen temkinli ve koşullu kalemin sayılan kısmı koşullu sayılır (kitaplik.mjs → disKalem); ipucu bunu açıklar.
  const KOSULLU_IPUCU = 'Koşulu sağlanınca kesinleşecek puan. Kısmen temkinli bir kalem koşulluysa, sayılan kısmı da koşullu sayılır (koşul bütün kalemin; sağlanmadan kesin sayılmaz).';

  const guncelVeri = () => veri;
  function puanOzeti(v = guncelVeri()) {
    const veri = v;
    const u = veri.uakToplam;
    if (!u) return '';
    const baslik = veri.puanlama?.baslik || 'ÜAK';
    const maddePuani = m => m.sinir === null ? `${m.sayilan}` : `${m.sayilan} / ${m.sinir}`;
    const dokum = u.maddeler.filter(m => m.madde !== null).map(m => `Madde ${m.madde}: ${maddePuani(m)}`).join(' · ');
    const maddeler = u.maddeler.map(m => {
      const ad = m.madde === null ? m.ad : `Madde ${m.madde}${m.ad ? ` · ${m.ad}` : ''}`;
      const puan = m.ham === m.sayilan ? `${m.sayilan} puan` : `${m.ham} ham puan, ${m.sayilan} puan sayıldı`;
      const donemAdi = d => d === 'once' ? ' · Dr. öncesi' : d === 'sonra' ? ' · Dr. sonrası' : d === 'karisik' ? ' · dönem karışık' : '';
      const kalemler = m.kalemler.map(k => `<li>${kacis(`${k.kisaAd}${k.madde ? ` · ${k.madde}` : ''} · ${k.puan} puan${k.yazarSayisi ? ` (${k.yazarSayisi} yazara bölündü)` : ''}${donemAdi(k.donem)}`)}
        ${k.kosul ? `<span class="soluk">${kacis(`(${k.kosul})`)}</span>` : ''}
        ${k.not ? `<span class="soluk">${kacis(k.not)}</span>` : ''}${k.uyari ? ` <span class="soluk">${kacis(k.uyari)}</span>` : ''}</li>`).join('');
      return `<p><b>${kacis(ad)}</b> · ${kacis(puan)}</p><ul>${kalemler}</ul>`;
    }).join('');
    // Başlık yalnız kesin puanı söyler; koşullu ve bekleyen puan ayrı satırlarda. Eşik ve hariç madde kurallardan
    // (uakKurallari: doktoraSonrasiEsik, doktoraSonrasiHaricMadde); eski sunucu yanıtında alan yoksa örnek tablo değerleri.
    const kural = u.kural ?? {};
    const esik = Number.isFinite(kural.doktoraSonrasiEsik) ? kural.doktoraSonrasiEsik : 90;
    const haric = kural.doktoraSonrasiHaricMadde === undefined ? '3' : kural.doktoraSonrasiHaricMadde;
    const kesin = Number.isFinite(u.kesin) ? u.kesin : u.toplam - (u.kosulluPuan ?? 0);
    const kaynak = [kural.kaynak, kural.yururluk && `yürürlük ${kural.yururluk}`, kural.sonDenetim && `son denetim ${kural.sonDenetim}`].filter(Boolean).join(' · ');
    // Doçentlik takibi (docentlik.json): yayın dışı kalemler toplama katılır; zorunlu koşullar ve uzmanın özeti olduğu gibi.
    // Uzmanın özeti Kitaplık'ın hesabından farklıysa ikisi de görünür (biri sessizce seçilmez).
    const doc = veri.docentlik;
    const altSatir = u.yayin && u.yayinDisi ? `Yayın: ${u.yayin.kesin} · Yayın dışı: ${u.yayinDisi.kesin}` : '';
    const ozet = doc?.ozet ?? null;
    const uzman = uzmanKarsilastir(ozet, u);
    const uzmanDokum = ozet?.dokum ? `<p><b>${kacis('Uzmanın dökümü')}</b></p><ul>${Object.entries(ozet.dokum).map(([a, m]) => `<li>${kacis(`${a}: ${m}`)}</li>`).join('')}</ul>` : '';
    // Bekleyen iki satır: teyit bekleyen (temkinli ya da belirsiz) ve henüz gerçekleşmemiş (süren iş). Eski sunucu
    // yanıtında ayrım yoksa tek satır.
    const ayrik = Number.isFinite(u.teyitBekleyenPuan) && Number.isFinite(u.gerceklesmemisPuan);
    const bekleyenSatirlari = ayrik
      ? [u.teyitBekleyenPuan ? `<small class="puan-bekleyen">${kacis(`+${u.teyitBekleyenPuan} puan teyit bekliyor (temkinli ya da belirsiz; toplama katılmadı)`)}</small>` : '',
        u.gerceklesmemisPuan ? `<small class="puan-bekleyen">${kacis(`+${u.gerceklesmemisPuan} puan henüz gerçekleşmedi (süren iş; tamamlanınca, toplama katılmadı)`)}</small>` : ''].join('')
      : u.bekleyenPuan ? `<small class="puan-bekleyen">${kacis(`+${u.bekleyenPuan} puan kanıt ya da teyit bekliyor (toplama katılmadı)`)}</small>` : '';
    const IM = { tamam: ['✓', 'tamam'], eksik: ['✕', 'eksik'], belirsiz: ['?', 'belirsiz'] };
    const kosullar = doc?.kosullar?.length ? `<div class="puan-kosullar"><b>${kacis('Zorunlu koşullar')}</b><ul>${doc.kosullar.map(k => {
      const [im, ad] = IM[k.durum] ?? IM.belirsiz;
      return `<li class="kosul-${kacis(k.durum)}"${k.detay ? ` title="${kacis(k.detay)}"` : ''}><span class="kosul-im" role="img" aria-label="${kacis(ad)}">${im}</span> ${kacis(k.ad)}${k.detay ? ` <small class="soluk">${kacis(k.detay)}</small>` : ''}</li>`;
    }).join('')}</ul></div>` : '';
    const takip = doc ? `<p class="puan-kaynak soluk">${kacis(`Doçentlik takibi: ${doc.guncellendi ?? 'tarih yok'} · ayrıntı DOCENTLIK-TAKIP.md`)}</p>` : '';
    const docHata = doc?.hata ? `<p class="puan-uyari">${kacis(`${doc.hata} (yalnız geçerli kalemler sayıldı)`)}</p>` : '';
    const uyari = doc && !(doc.hata && !doc.kalemSayisi)
      ? 'Yayın dışı kalemler (atıf, proje, eğitim-öğretim …) ve zorunlu koşullar doçentlik takibinden gelir; 100/90 eşiği yukarıdaki koşullarda izlenir, Kitaplık kendisi denetlemez.'
      : 'Bu toplam yalnız yayınları sayar; 100/90 eşiği ve zorunlu koşullar burada denetlenmez (doçentlik takibi dosyası yok ya da okunamadı).';
    return `<div class="puan-ozeti">
      <div class="puan-ozeti-baslik"><strong>${kacis(`${veri.puanlama?.toplamBaslik || `${baslik} toplamı`} (kesin): ${kesin} puan`)}</strong>
        ${altSatir ? `<small class="puan-alt">${kacis(altSatir)}</small>` : ''}
        ${uzman ? `<small class="puan-uzman">${kacis(uzman)}</small>` : ''}
        ${u.kosulluPuan ? `<small class="puan-kosullu" title="${kacis(KOSULLU_IPUCU)}">${kacis(`+${u.kosulluPuan} puan koşullu (koşul sağlanırsa toplam ${u.toplam})`)}<span class="gizli-okunur">${kacis(` · ${KOSULLU_IPUCU}`)}</span></small>` : ''}
        ${bekleyenSatirlari}
        ${dokum ? `<small>${kacis(dokum)}</small>` : ''}
        ${Number.isFinite(u.sonrasi) ? `<small class="puan-sonrasi">${kacis(`Doktora sonrası: ${u.sonrasi} / ${esik}${haric ? ` (madde ${haric} hariç)` : ''}${u.donemsiz ? ` · ${u.donemsiz} kalemin dönemi yazılmamış` : ''}${u.karisik ? ` · ${u.karisik} grubun dönemi karışık` : ''}`)}</small>` : ''}</div>
      ${kosullar}
      <p class="puan-uyari">${kacis(uyari)}</p>
      ${docHata}
      ${kaynak ? `<p class="puan-kaynak soluk">${kacis(`Kurallar: ${kaynak}`)}</p>` : ''}
      ${takip}
      <details${puanAcik ? ' open' : ''}>
        <summary>${kacis('Puan dökümü')}</summary>
        ${maddeler}
        ${u.notlar.length ? `<ul class="soluk">${u.notlar.map(n => `<li>${kacis(n)}</li>`).join('')}</ul>` : ''}
        ${uzmanDokum}
      </details>
    </div>`;
  }

  function ciz(kap) {
    if (!veri) return;
    const agac = kap.querySelector('.agac:not(.proje-agaci)');
    if (!agac) return; // yalnız akademik ağacın altında (proje ağacında değil)
    // Yeniden çizimde klavye odağı yerinde kalsın. Ağaç çizimi kitaplığı bizden önce sildiği için odak focusin ile
    // önceden kaydedilir (sonOdak); odak hâlâ kitaplıktaysa ya da silinmeyle sayfaya düştüyse geri konur.
    const eski = kap.querySelector('.kitaplik');
    const etkin = document.activeElement;
    const odak = sonOdak && (!etkin || etkin === document.body || eski?.contains(etkin)) ? sonOdak : null;
    // Ağaç daha önce kaldırmış olsa da son dökümün open değeri düğümden okunabilir.
    puanAcik = puanDokumu?.open ?? puanAcik;
    eski?.remove();
    puanDokumu = null;
    const yay = veri.yayinlar ?? [];
    if (secili && !yay.some(y => y.anahtar === secili)) secili = null;
    const raflar = (veri.raflar ?? []).map(r => ({ ...r, yay: yay.filter(y => y.raf === r.id) })).filter(r => r.yay.length);
    if (!raflar.length) { agac.querySelector('.kok-izi')?.remove(); return; }
    const aciksa = raflar.flatMap(r => r.yay).find(y => y.anahtar === secili);
    const rafHtml = r => {
      const bolumler = r.bolumler?.length ? r.bolumler.map(b => ({ ...b, yay: r.yay.filter(y => y.bolum === b.id) })) : [{ id: '', ad: '', yay: r.yay }];
      // Bölümü yazılmamış ya da tanınmayan kitap ilk bölüme konmaz: kendi adsız bölümünde görünür (kaybolmasın)
      if (r.bolumler?.length) { const kalan = r.yay.filter(y => !r.bolumler.some(b => b.id === y.bolum)); if (kalan.length) bolumler.push({ id: '', ad: '', yay: kalan }); }
      return `<section class="raf raf-${kacis(r.id)}" aria-label="${kacis(`${r.ad}, ${r.yay.length} yayın`)}">
        <h3 class="raf-ad">${kacis(r.ad)} · ${r.yay.length}</h3>
        <div class="raf-ic">${bolumler.map(b => `<div class="bolum${b.yay.length ? '' : ' bos'}"${b.ad ? ` aria-label="${kacis(b.ad)}"` : ''} role="group">
          ${b.yay.length ? `<div class="bolum-sira">${b.yay.map(y => sirt(y, !!aciksa)).join('')}</div>` : ''}
          ${b.ad ? `<span class="raf-bolum-ad">${kacis(b.ad)}</span>` : ''}</div>`).join('')}</div>
      </section>`;
    };
    const bolum = document.createElement('section');
    bolum.className = 'kitaplik'; bolum.id = 'kitaplik';
    bolum.setAttribute('aria-label', 'Kitaplık: yayımlanmış eserler');
    // Ayrıntı rafların ardından açılır; türlerin dizilişi ve satırları değişmez.
    bolum.innerHTML = `<h2 tabindex="-1">📚 Kitaplık <small class="soluk">yayımlanmış ${yay.length} eser · künye için sırta tıklayın</small></h2>
      ${puanOzeti()}<div class="raflar">${raflar.map(rafHtml).join('')}</div>${aciksa ? ayrinti(aciksa) : ''}`;
    puanDokumu = bolum.querySelector('.puan-ozeti details');
    agac.after(bolum);
    // Ağacın dibinde kök izi: kitaplığa iner (metni her çizimde güncel)
    let iz = agac.querySelector('.kok-izi');
    if (!iz) {
      iz = document.createElement('button');
      iz.type = 'button'; iz.className = 'kok-izi'; iz.title = 'Kitaplığa in: yayımlanmış eserler';
      iz.setAttribute('aria-controls', 'kitaplik');
      agac.querySelector('.agac-svg')?.after(iz);
    }
    iz.textContent = `📚 ${yay.length} yayın ↓`;
    if (odak) {
      const hedef = odak.yayin ? bolum.querySelector(`.sirt[data-yayin="${CSS.escape(odak.yayin)}"]`) : odak.tur ? bolum.querySelector(odak.tur) : null;
      (hedef ?? bolum.querySelector('h2'))?.focus({ preventScroll: true });
    }
  }

  let sonOdak = null; // { yayin, tur }: kitaplıkta en son odaklanan denetim
  const odakTuru = el => ['.kitap-kapat', '#kitap-ayrinti h3', '#kitap-ayrinti a', '.kitaplik > h2', '.puan-ozeti summary'].find(s => el.matches(s)) ?? null;
  document.addEventListener('focusin', e => {
    const el = e.target;
    sonOdak = el.closest?.('.kitaplik') ? { yayin: el.dataset?.yayin ?? null, tur: odakTuru(el) } : null;
  });
  // Başka yere tıklamak (odaklanmayan bir yere de olsa) kaydı siler: yeniden çizim odağı kitaplığa geri çekmesin
  document.addEventListener('pointerdown', e => { if (!e.target.closest?.('.kitaplik')) sonOdak = null; }, true);

  function yenidenCiz() { const kap = document.querySelector('#bina'); if (kap) ciz(kap); }

  // Sürmekte olan istek varsa onun arkasından yeni bir istek (yeni dosya içeriği kaçmasın)
  let tazeleSozu = null; // Yenile'nin isteği: kitaplikVerisiAl aynı tıklamada ikinci bir istek açmasın
  function tazele() {
    const once = yukleniyor ?? Promise.resolve();
    const soz = tazeleSozu = once.then(() => yukle());
    soz.finally(() => { if (tazeleSozu === soz) tazeleSozu = null; });
    soz.then(() => Promise.all((veri?.yayinlar ?? []).map(kapakRengi))).then(() => { if (document.body.dataset.gorunum === 'agac') yenidenCiz(); });
  }

  // Ortak yükleyici: kitaplik.json sayfada tek yerden alınır (agac.js'in hasat işareti de bunu kullanır).
  // Önbellek 10 dakika; zorla = true önbelleği atlar. Sürmekte olan istek varsa yenisi açılmaz, onun sonucu döner.
  window.kitaplikVerisiAl = (zorla = false) => {
    if (tazeleSozu) return tazeleSozu.then(() => veri);
    if (yukleniyor) return yukleniyor.then(() => veri);
    if (veri && !zorla && alindi && Date.now() - alindi < 10 * 60e3) return Promise.resolve(veri);
    return yukle().then(() => veri);
  };

  window.kitaplikCiz = kap => {
    if (!kap) return;
    if (veri) ciz(kap);
    // İlk açılışta ve 10 dakikada bir yeniden alınır (bib ya da kitaplik.json değişmiş olabilir)
    if (!alindi || Date.now() - alindi > 10 * 60e3) {
      yukle().then(() => Promise.all((veri?.yayinlar ?? []).map(kapakRengi))).then(() => { if (document.body.dataset.gorunum === 'agac') yenidenCiz(); });
    }
  };

  // Bir yayını göster (ağaçtaki "Kitaplıkta gör"): sırtı görünür kılar, ayrıntıyı açar (açıksa açık bırakır) ve
  // odağı ayrıntı başlığına taşır. Kitaplık henüz çizilmediyse veri beklenir; sırt yoksa kitaplığın başlığına iner.
  window.kitaplikGoster = async anahtar => {
    const davranis = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (!veri) await window.kitaplikVerisiAl();
    if (anahtar && (veri?.yayinlar ?? []).some(y => y.anahtar === anahtar)) { secili = anahtar; yenidenCiz(); }
    const s = anahtar && sirtBul(anahtar), panel = s && document.querySelector('#kitap-ayrinti');
    if (!s || !panel) {
      const k = document.querySelector('#kitaplik');
      k?.scrollIntoView({ behavior: davranis, block: 'start' }); k?.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    // Önce sırt ortaya (anında), sonra ayrıntı görünene kadar (yumuşak); iki yumuşak kaydırma birbirini keserdi
    s.scrollIntoView({ behavior: 'auto', block: 'center' });
    panel.querySelector('h3')?.focus({ preventScroll: true });
    panel.scrollIntoView({ behavior: davranis, block: 'nearest' });
  };
  window.kitaplikIslev = { uzmanKarsilastir, puanOzeti, KOSULLU_IPUCU }; // araclar/arayuz-testi.mjs bunları sınar

  function sirtBul(anahtar) { return document.querySelector(`.kitaplik .sirt[data-yayin="${CSS.escape(anahtar)}"]`); }
  function kitapKapat() {
    const anahtar = secili;
    secili = null;
    yenidenCiz();
    sirtBul(anahtar)?.focus();
  }

  document.addEventListener('click', e => {
    if (e.target.closest?.('.kok-izi')) { const k = document.querySelector('#kitaplik'); k?.scrollIntoView({ behavior: 'smooth', block: 'start' }); k?.querySelector('h2')?.focus({ preventScroll: true }); return; }
    if (e.target.closest?.('#tazele')) { tazele(); return; } // Yenile: kitaplık da hemen yeniden alınsın
    if (e.target.closest?.('.kitap-kapat')) { kitapKapat(); return; }
    const s = e.target.closest?.('.kitaplik .sirt');
    if (!s) return;
    secili = secili === s.dataset.yayin ? null : s.dataset.yayin;
    yenidenCiz();
    const panel = document.querySelector('#kitap-ayrinti');
    // Düğmenin Enter/Boşluk ile ürettiği tıklamada ayrıntı başlığına geç.
    const hedef = panel && e.detail === 0 ? panel.querySelector('h3') : sirtBul(s.dataset.yayin);
    hedef?.focus({ preventScroll: !!panel });
    panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  // Esc: önce oda çekmecesi (ofis.js), sonra kitap ayrıntısı
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || !secili || !document.querySelector('#kitap-ayrinti')) return;
    if (document.querySelector('#cekmece')?.hidden === false) return;
    e.preventDefault();
    kitapKapat();
  });
})();
