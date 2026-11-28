// Ofis · 3B görünüm (Three.js). Basamaklı katlar (01 önde en aşağıda); her kat bir proje kümesi, her oda cam bölmeli
// bir bölüm, her açık oturum bir masa. Son 7 günde çalışılmış masada biri oturur; çalışan masanın altında yeşil ışık
// yanar ve kişi klavyeye vurur; cevap bekleyen masanın üstünde turuncu "?" balonu durur; yöneticinin başında taç vardır.
// ofis.js'deki veri, kacis, katRengi, siraSende, oturumBag, cekmeceAc, postla, yukle, binaCiz, gorunum kullanılır.
// Three.js arayuz/vendor/three@0.160.0 içindedir (internetsiz çalışır); yüklenemezse 2B görünüm kalır.
// Enerji: sahne yalnız gerektiğinde çizilir (kamera oynarken, veri değişince, çalışan biri varken saniyede ~12 kare).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const GUN = 864e5;
const ODA_W = 12, ODA_D = 9, KORIDOR_X = 4, KORIDOR_Z = 6, MASA_ENCOK = 8;
const YERLESIM_ORANI = 1.5; // sütun sayısı ekran oranından bağımsız: pencere boyu değişince odalar yer değiştirmez

// --- Ortak malzemeler ve biçimler (bellek için paylaşılır) ---
const M = (renk, ek = {}) => new THREE.MeshStandardMaterial({ color: renk, roughness: .7, metalness: 0, ...ek });
const MAL = {
  zemin: M(0xf1f0ec, { roughness: .3 }),
  odaZeminKoyu: M(0x3b4049, { roughness: .6 }),
  duvar: M(0xd9d6d0),
  cam: new THREE.MeshStandardMaterial({ color: 0xcfe3ee, transparent: true, opacity: .16, roughness: .05, depthWrite: false }),
  cerceve: M(0x5d6068, { roughness: .4, metalness: .3 }),
  tabla: M(0xd8b98d, { roughness: .55 }),
  ayak: M(0x2f2f33, { metalness: .4, roughness: .4 }),
  ekran: M(0x1d1f24, { roughness: .3 }),
  sandalye: M(0x2e3138),
  ten: M(0xe7b996), sac: M(0x3a2a20), pantolon: M(0x3c4150),
  taci: M(0xe0b23a, { metalness: .6, roughness: .3, emissive: 0x5a3c00 }),
  kadife: M(0x9c1f2e, { roughness: .9 }),
  saksi: M(0xf0efe9), yaprak: M(0x4f8a4a, { roughness: .8 }),
  koltuk: M(0x6c7380), kitap: [M(0xb5543c), M(0x3d6e8f), M(0xd8a441), M(0x5b8c5a), M(0x7a5c8e)],
  raf: M(0x3a3430), pencere: M(0xbfdcf0, { emissive: 0x9cc6e6, emissiveIntensity: .55, roughness: .1 }),
  platform: M(0xe4e0d8, { roughness: .7 }), basamak: M(0xd2cdc3, { roughness: .6 }), dis: M(0xc9cdc6, { roughness: 1 }), kagit: M(0xc4513f),
};
const LAMBA = {
  calisiyor: new THREE.MeshStandardMaterial({ color: 0x3f9a6b, emissive: 0x4fe08f, emissiveIntensity: 1.6 }),
  bugun: new THREE.MeshStandardMaterial({ color: 0x3e8fa3, emissive: 0x4fb3cc, emissiveIntensity: .8 }),
  hafta: new THREE.MeshStandardMaterial({ color: 0x9db3c7, emissive: 0x6d9bc7, emissiveIntensity: .5 }),
  eski: new THREE.MeshStandardMaterial({ color: 0x777777 }),
};
// Masanın altındaki ışık halesi: uzaktan "kim çalışıyor / bugün kim çalıştı" görünsün diye
const HALE = {
  calisiyor: new THREE.MeshBasicMaterial({ color: 0x3fd483, transparent: true, opacity: .55, depthWrite: false }),
  bugun: new THREE.MeshBasicMaterial({ color: 0x4fb3cc, transparent: true, opacity: .28, depthWrite: false }),
};
const GOMLEK = [0xe07a5f, 0x3d6e8f, 0x81b29a, 0xf2cc8f, 0x7a5c8e, 0xd4a5a5, 0x5b8c5a, 0x8d99ae, 0xc97b4a].map(c => M(c));
const B = {
  kutu: new THREE.BoxGeometry(1, 1, 1),
  kure: new THREE.SphereGeometry(.5, 20, 14),
  yarimKure: new THREE.SphereGeometry(.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  silindir: new THREE.CylinderGeometry(.5, .5, 1, 16),
  koni: new THREE.ConeGeometry(.5, 1, 5),
  daire: new THREE.CircleGeometry(1, 36),
};
function parca(geo, mal, [sx, sy, sz], [x, y, z], golge = true) {
  const m = new THREE.Mesh(geo, mal);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = golge; m.receiveShadow = true;
  return m;
}
const ozet = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const durumu = (s, simdi) => { const f = simdi - s.sonEtkinlik; return s.calisiyor ? 'calisiyor' : f < GUN ? 'bugun' : f < 7 * GUN ? 'hafta' : 'eski'; };

// --- Bir masa: tabla, ayaklar, ekran, durum lambası, sandalye, ışık halesi, (son 7 günse ya da yöneticiyse) oturan kişi ---
function masaKur(s, simdi, kisiler) {
  const g = new THREE.Group();
  const durum = durumu(s, simdi);
  g.add(parca(B.kutu, MAL.tabla, [2.2, .08, 1.1], [0, .78, 0]));
  for (const [x, z] of [[-1, -.45], [1, -.45], [-1, .45], [1, .45]]) g.add(parca(B.kutu, MAL.ayak, [.06, .78, .06], [x, .39, z]));
  // ekran kişiye (arkaya, -z) dönük; kamera kişinin yüzünü görür
  g.add(parca(B.kutu, MAL.ekran, [.95, .55, .05], [0, 1.15, .32]));
  g.add(parca(B.kutu, MAL.ayak, [.08, .25, .08], [0, .9, .36]));
  g.add(parca(B.kure, LAMBA[durum], [.22, .22, .22], [.72, .93, .3], false)); // tablanın üstüne oturur (tabla üstü .82)
  if (HALE[durum]) {
    const hale = parca(B.daire, HALE[durum], [1.55, 1.55, 1], [0, .075, -.4], false);
    hale.rotation.x = -Math.PI / 2; hale.receiveShadow = false; g.add(hale);
  }
  if (s.alarm) for (let i = 0; i < 4; i++) g.add(parca(B.kutu, MAL.kagit, [.4, .05, .3], [-.75, .85 + i * .055, .05]));
  // sandalye (yönetici de aynı sandalyede; taç başında)
  g.add(parca(B.kutu, MAL.sandalye, [.7, .1, .65], [0, .5, -.95]));
  g.add(parca(B.kutu, MAL.sandalye, [.7, .7, .08], [0, .9, -1.28]));
  g.add(parca(B.silindir, MAL.ayak, [.08, .45, .08], [0, .25, -.95]));
  if (durum !== 'eski' || s.tac) { // yönetici her zaman masasında oturur
    const k = new THREE.Group();
    const gomlek = GOMLEK[ozet(s.id) % GOMLEK.length]; // yönetici de gömlekli; ayırt eden yalnız taç
    k.add(parca(B.kutu, MAL.pantolon, [.5, .18, .55], [0, .64, -.75]));          // uyluk
    k.add(parca(B.kutu, MAL.pantolon, [.45, .5, .16], [0, .35, -.45]));          // baldır
    k.add(parca(B.kutu, gomlek, [.6, .7, .32], [0, 1.08, -.95]));                 // gövde
    const kolSol = parca(B.kutu, gomlek, [.14, .14, .55], [-.33, 1.0, -.62]);
    const kolSag = parca(B.kutu, gomlek, [.14, .14, .55], [.33, 1.0, -.62]);
    k.add(kolSol, kolSag);
    const bas = new THREE.Group(); bas.position.set(0, 1.62, -.95);
    bas.add(parca(B.kure, MAL.ten, [.42, .46, .42], [0, 0, 0]));
    bas.add(parca(B.yarimKure, MAL.sac, [.45, .4, .45], [0, .04, -.02]));
    if (s.tac) {
      // Taç (3B, emoji değil): altın halka, beş sivri diş ve uçlarında küçük toplar, önde kırmızı taş. Uzaktan seçilsin diye iri.
      const tac = new THREE.Group(); tac.scale.setScalar(1.3); tac.position.y = -.09;
      tac.add(parca(B.silindir, MAL.taci, [.56, .2, .56], [0, .3, 0]));
      for (let d = 0; d < 5; d++) {
        const a = d * Math.PI * 2 / 5 + Math.PI / 2, x = Math.cos(a) * .22, z = Math.sin(a) * .22;
        tac.add(parca(B.koni, MAL.taci, [.14, .3, .14], [x, .54, z]));
        tac.add(parca(B.kure, MAL.taci, [.07, .07, .07], [x, .71, z], false));
      }
      tac.add(parca(B.kure, MAL.kadife, [.1, .1, .06], [0, .3, .28], false));
      bas.add(tac);
    }
    k.add(bas);
    g.add(k);
    if (durum === 'calisiyor') kisiler.push({ bas, kolSol, kolSag, faz: (ozet(s.id) % 100) / 16 });
  }
  if (siraSende(s)) {
    const el = document.createElement('a');
    el.className = 'soru3b'; el.href = oturumBag(s);
    el.textContent = s.bekliyor.tur === 'onay' ? '!' : '?';
    el.title = `${s.baslik}\n${s.bekliyor.metin}\n(tıkla: oturumu aç)`;
    el.setAttribute('aria-label', `${s.baslik}: ${s.bekliyor.tur === 'onay' ? 'onay bekliyor' : 'cevap bekliyor'}. Oturumu aç`);
    const balon = new CSS2DObject(el); balon.position.set(0, s.tac ? 2.9 : 2.45, -.95); g.add(balon);
  }
  return g;
}

// --- Bir oda: zemin, cam bölmeler, masalar, ad levhası ---
// Kat rengi: oda zemini bu rengin açık tonu, levha şeridi rengin kendisi (ofis.js → katRengi).
const katZeminOnbellek = new Map();
function katZemini(k) {
  const renk0 = katRengi(k);
  if (!katZeminOnbellek.has(renk0)) {
    const renk = new THREE.Color(renk0).lerp(new THREE.Color(0xffffff), .5);
    katZeminOnbellek.set(renk0, M(renk, { roughness: .5 }));
  }
  return katZeminOnbellek.get(renk0);
}
// Kısa ad: odalar.json'da elle verilen "kisaAd"; yoksa "·" sonrasındaki son parça, virgülden öncesi, en çok 2 kelime.
// Ör. "Akademik · Şiir Algısı, Yöntem Notları…" → "Şiir Algısı"; "Kod Projeleri · Sözlük" → "Sözlük".
function kisaAd(o) {
  if (o.kisaAd) return o.kisaAd;
  const son = o.ad.split(/\s*·\s*/).at(-1).split(',')[0].trim();
  return son.split(/\s+/).slice(0, 2).join(' ');
}
// Oda ad levhası: ön camın alt bandında (masaları örtmesin diye alçak). Beyaz zemin, solda kat renginde şerit, koyu ad;
// sağda emoji yerine çizilmiş rozetler: turuncu "? n" (cevap bekliyor), yeşil nokta (çalışan var), kırmızı "!" (devir),
// mavi "not n" (okunmamış not), gri "+n" (masaya sığmayan oturum), gri "∅" (yöneticisiz kalabalık oda).
const LEVHA_H = 1.55, LEVHA_G = ODA_W * .96;
function rozet(c, sagX, renk, metin, Y) {
  const h = Y * .62, y = (Y - h) / 2;
  c.font = `700 ${Math.round(h * .72)}px "Segoe UI", sans-serif`;
  const w = metin ? Math.max(h, c.measureText(metin).width + h * .6) : h;
  c.fillStyle = renk; c.beginPath(); c.roundRect(sagX - w, y, w, h, h / 2); c.fill();
  if (metin) { c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(metin, sagX - w / 2, Y / 2 + 2); }
  return w;
}
function adLevhasi(ad, rozetler, renk, soruVar) {
  const G = 1024, Y = Math.round(G * LEVHA_H / LEVHA_G), cv = document.createElement('canvas'); cv.width = G; cv.height = Y;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(255,255,255,.95)'; c.fillRect(0, 0, G, Y);
  c.fillStyle = renk; c.fillRect(0, 0, 22, Y);
  c.strokeStyle = soruVar ? '#e0714a' : 'rgba(0,0,0,.18)'; c.lineWidth = soruVar ? 7 : 3; c.strokeRect(2, 2, G - 4, Y - 4);
  let x = G - 14;
  for (const [r, m] of rozetler) x -= rozet(c, x, r, m, Y) + 10;
  c.textAlign = 'left'; c.textBaseline = 'middle';
  let boy = Math.round(Y * .78); c.font = `700 ${boy}px "Segoe UI", sans-serif`;
  while (c.measureText(ad).width > x - 50 && boy > 30) { boy -= 3; c.font = `700 ${boy}px "Segoe UI", sans-serif`; }
  c.fillStyle = '#2e2a24'; c.fillText(ad, 40, Y / 2 + 3);
  const doku = new THREE.CanvasTexture(cv); doku.anisotropy = 8; doku.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(LEVHA_G, LEVHA_H), new THREE.MeshBasicMaterial({ map: doku, transparent: true }));
}
// Masaya sığmayan oturum varsa önce cevap bekleyen, çalışan ve yönetici masaları gösterilir (sığanlar kendi sırasında kalır).
const oncelik = s => siraSende(s) ? 0 : s.calisiyor ? 1 : s.tac ? 2 : 3;
function odaKur(o, x, z, simdi, kisiler, tiklananlar) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const zemin = parca(B.kutu, o.alarm === 'devir' ? MAL.odaZeminKoyu : katZemini(o.kat), [ODA_W, .06, ODA_D], [0, .03, 0], false);
  zemin.userData.odaId = o.id; tiklananlar.push(zemin); g.add(zemin);
  // Cam bölmeler: arka, sol ve ön tam (ad levhası önün alt bandında); kapı sağ yan duvarın ön ucuna yakın bir boşluk.
  const H = 2.4, t = .06;
  const cam = (w, d, px, pz) => {
    g.add(parca(B.kutu, MAL.cam, [w, H, d], [px, H / 2, pz], false));
    g.add(parca(B.kutu, MAL.cerceve, [w + (d > w ? .08 : 0), .07, d + (w > d ? .08 : 0)], [px, H, pz]));
    g.add(parca(B.kutu, MAL.cerceve, [w + (d > w ? .08 : 0), .05, d + (w > d ? .08 : 0)], [px, .05, pz]));
  };
  const KAPI = 2.2, kapiOn = 1.2; // kapının ön köşeye uzaklığı
  const sagArka = ODA_D - kapiOn - KAPI; // kapının arkasında kalan yan duvar boyu
  cam(ODA_W, t, 0, -ODA_D / 2); cam(t, ODA_D, -ODA_W / 2, 0); cam(ODA_W, t, 0, ODA_D / 2);
  cam(t, sagArka, ODA_W / 2, -ODA_D / 2 + sagArka / 2); cam(t, kapiOn, ODA_W / 2, ODA_D / 2 - kapiOn / 2);
  for (const [px, pz] of [[-ODA_W / 2, -ODA_D / 2], [ODA_W / 2, -ODA_D / 2], [-ODA_W / 2, ODA_D / 2], [ODA_W / 2, ODA_D / 2], [ODA_W / 2, ODA_D / 2 - kapiOn], [ODA_W / 2, ODA_D / 2 - kapiOn - KAPI]])
    g.add(parca(B.kutu, MAL.cerceve, [.08, H, .08], [px, H / 2, pz]));
  // masalar: 2 sıra × 4
  const masalar = o.oturumlar.length > MASA_ENCOK ? o.oturumlar.slice().sort((a, b) => oncelik(a) - oncelik(b)) : o.oturumlar;
  masalar.slice(0, MASA_ENCOK).forEach((s, i) => {
    const m = masaKur(s, simdi, kisiler);
    m.position.set(-ODA_W / 2 + 1.6 + (i % 4) * 2.95, 0, -ODA_D / 2 + 2.6 + Math.floor(i / 4) * 3.4);
    g.add(m);
  });
  // köşede bitki
  g.add(parca(B.silindir, MAL.saksi, [.5, .5, .5], [ODA_W / 2 - .5, .25, -ODA_D / 2 + .5]));
  g.add(parca(B.kure, MAL.yaprak, [.9, 1.1, .9], [ODA_W / 2 - .5, .95, -ODA_D / 2 + .5]));
  // Levha rozetleri: yalnız eylem isteyen ya da durumu söyleyen işaretler. Tam ad, zaman ve yönetici çekmecede.
  const sira = o.oturumlar.filter(siraSende).length;
  const not = (o.gelen ?? []).filter(n => !n.okundu).length;
  const fazla = o.oturumlar.length - MASA_ENCOK;
  const gun = typeof sonTarihGunu === 'function' ? sonTarihGunu(o) : null;
  const rozetler = [ // sağdan sola
    sira && ['#e0714a', `? ${sira}`],
    yaklasanMi(gun, 7) && ['#3d5a74', gun < 0 ? `${-gun}g geçti` : gun === 0 ? 'bugün' : `${gun} gün`],
    odakOdalar.has(o.id) && ['#3d5a74', '★'],
    o.calisan && ['#3f9a6b', ''],
    o.alarm === 'devir' && ['#b8322a', '!'],
    not && ['#3d6e8f', `not ${not}`],
    fazla > 0 && ['#8a8f98', `+${fazla}`],
    !o.tac && !macta() && o.oturumlar.length > 3 && ['#8a8f98', '∅'],
  ].filter(Boolean);
  const levha = adLevhasi(kisaAd(o), rozetler, katRengi(o.kat), !!sira);
  S.levhalar[o.id] = levha;
  levha.position.set(0, LEVHA_H / 2 + .08, ODA_D / 2 + .06);
  levha.userData.odaId = o.id; tiklananlar.push(levha);
  g.add(levha);
  return g;
}

// --- Bina kabuğu: zemin, arka ve sol duvar, pencereler, salon köşesi, kitaplık ---
function kabukKur(W, D, hMax = 0) {
  const g = new THREE.Group();
  g.add(parca(B.kutu, MAL.zemin, [W, .2, D], [0, -.1, 0], false));
  g.add(parca(B.kutu, MAL.dis, [W + 400, .1, D + 400], [0, -.3, 0], false)); // binanın çevresi
  const H = hMax + 5.5; // duvarlar en yüksek katın üstüne çıkar
  g.add(parca(B.kutu, MAL.duvar, [W, H, .3], [0, H / 2, -D / 2]));
  g.add(parca(B.kutu, MAL.duvar, [.3, H, D], [-W / 2, H / 2, 0]));
  g.add(parca(B.kutu, MAL.cerceve, [W, .12, .34], [0, H, -D / 2]));
  g.add(parca(B.kutu, MAL.cerceve, [.34, .12, D], [-W / 2, H, 0]));
  for (let x = -W / 2 + 4; x < W / 2 - 3; x += 7) g.add(parca(B.kutu, MAL.pencere, [5, 2.6, .05], [x + 1.5, hMax + 3.1, -D / 2 + .17], false));
  for (let z = -D / 2 + 4; z < D / 2 - 3; z += 7) g.add(parca(B.kutu, MAL.pencere, [.05, 2.6, 5], [-W / 2 + .17, hMax + 3.1, z + 1.5], false));
  // salon köşesi (sol ön; sağ önde zemine merdiven iner): koltuklar, sehpa, bitkiler
  const sx = -W / 2 + 7, sz = D / 2 - 5;
  g.add(parca(B.kutu, MAL.koltuk, [4.2, .5, 1.4], [sx, .45, sz + 1.6]));
  g.add(parca(B.kutu, MAL.koltuk, [4.2, .9, .35], [sx, .9, sz + 2.2]));
  g.add(parca(B.kutu, MAL.koltuk, [1.4, .5, 3], [sx + 2.8, .45, sz]));
  g.add(parca(B.silindir, MAL.tabla, [1.6, .08, 1.6], [sx, .5, sz - .2]));
  g.add(parca(B.silindir, MAL.ayak, [.1, .5, .1], [sx, .25, sz - .2]));
  for (const [px, pz, py] of [[sx - 3.6, sz + 2, 0], [W / 2 - 1.2, D / 2 - 1.2, 0], [W / 2 - 1.2, -D / 2 + 1.2, hMax]]) {
    g.add(parca(B.silindir, MAL.saksi, [.7, .7, .7], [px, py + .35, pz]));
    g.add(parca(B.kure, MAL.yaprak, [1.3, 1.8, 1.3], [px, py + 1.5, pz]));
  }
  // arka duvarda kitaplık (kitaplar gölge düşürmez)
  const kx = W / 2 - 4;
  g.add(parca(B.kutu, MAL.raf, [4, 3.4, .6], [kx, hMax + 1.7, -D / 2 + .5]));
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++)
    g.add(parca(B.kutu, MAL.kitap[(r * 3 + i) % 5], [.3, .6, .4], [kx - 1.7 + i * .42, hMax + .45 + r * .8, -D / 2 + .7], false));
  return g;
}

// --- Sahne (bir kez kurulur, veri değişince yalnız ofis grubu yenilenir) ---
let S = null;
// Çizim isteği: döngü boşta durduysa yeniden başlatılır (sahne durağanken saniyede 60 uyanma olmasın).
const ciz = () => { if (!S) return; S.kirli = true; if (!S.dongu && S.kap.isConnected) { S.dongu = true; requestAnimationFrame(dongu); } };
function sahneKur() {
  const kap = document.createElement('div'); kap.className = 'sahne3b';
  kap.innerHTML = `<ul class="odalar3b" aria-label="Odalar (Enter: ayrıntı)"></ul><div class="sahne-tuval"></div>
    <div class="sahne-ipucu">Tut ve sürükle: kaydır · Sağ tık sürükle: döndür · Tekerlek: yaklaş · Odaya tıkla: ayrıntı · 0: başa dön · F: tam ekran · <span class="guncel-saat"></span></div>
    <button type="button" class="tam-ekran" aria-label="Tam ekran" aria-pressed="false" title="Tam ekran (F) · çıkmak için Esc">⛶</button>
    <form class="yonetici-cubugu">
      <select name="oda" aria-label="Notun gideceği oda"></select>
      <input name="metin" maxlength="1000" aria-label="Yönetici'ye not" placeholder="Yönetici'ye not bırak… (ör. 2. bölüme geçelim)" autocomplete="off">
      <button type="submit">Gönder</button>
      <span class="cubuk-sonuc" role="status" aria-live="polite"></span>
    </form>`;
  const tuval = kap.querySelector('.sahne-tuval');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // sahne durağan: gölge yalnız yeniden kurulumda hesaplanır
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  tuval.appendChild(renderer.domElement);
  const etiketler = new CSS2DRenderer(); etiketler.domElement.className = 'etiket-katmani'; tuval.appendChild(etiketler.domElement);

  const sahne = new THREE.Scene();
  sahne.background = new THREE.Color(0xcfe1ef);
  sahne.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a6, 1.15));
  const gunes = new THREE.DirectionalLight(0xfff4e2, 2.0);
  gunes.castShadow = true; gunes.shadow.mapSize.set(2048, 2048); gunes.shadow.bias = -0.0004; gunes.shadow.normalBias = .03;
  sahne.add(gunes, gunes.target);
  const kamera = new THREE.PerspectiveCamera(32, 1, .5, 800);
  const kontrol = new OrbitControls(kamera, etiketler.domElement);
  kontrol.enableDamping = true; kontrol.maxPolarAngle = Math.PI * .44; kontrol.minDistance = 12; kontrol.maxDistance = 260;
  kontrol.screenSpacePanning = false;
  // Harita gibi: sol tıkla tutup sürüklemek zemini kaydırır, sağ tıkla (ya da Ctrl/Shift + sol) sürüklemek döndürür.
  // Dokunmatikte tek parmak kaydırır, iki parmak yaklaştırır ve döndürür.
  kontrol.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  kontrol.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  kontrol.panSpeed = 1.2;
  kontrol.addEventListener('start', () => etiketler.domElement.classList.add('tutuyor'));
  kontrol.addEventListener('end', () => etiketler.domElement.classList.remove('tutuyor'));
  kontrol.addEventListener('start', () => { S.elle = true; }); // kullanıcı kamerayı oynattıysa boyut değişince sığdırma yapılmaz
  kontrol.addEventListener('change', ciz);

  // Klavye: sahneye Tab ile gelinir; ← → döndürür, ↑ ↓ eğer, + − yaklaştırır/uzaklaştırır, 0 başa döner.
  // Ctrl/Alt/Cmd'li tuşlara dokunulmaz (tarayıcı yakınlaştırması ve sayfada arama çalışsın).
  tuval.tabIndex = 0;
  tuval.setAttribute('role', 'application');
  tuval.setAttribute('aria-label', '3B ofis. Oklar: döndür ve eğ; artı/eksi: yaklaş/uzaklaş; 0: başa dön; F: tam ekran. Odalara Tab ile sahneden önceki oda listesinden ulaşılır; Enter ayrıntıyı açar.');
  tuval.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = S.kamera, h = S.kontrol.target;
    const kure = new THREE.Spherical().setFromVector3(k.position.clone().sub(h));
    const adim = Math.PI / 24;
    if (e.key === 'ArrowLeft') kure.theta -= adim;
    else if (e.key === 'ArrowRight') kure.theta += adim;
    else if (e.key === 'ArrowUp') kure.phi = Math.max(0.15, kure.phi - adim);
    else if (e.key === 'ArrowDown') kure.phi = Math.min(S.kontrol.maxPolarAngle, kure.phi + adim);
    else if (e.key === '+' || e.key === '=') kure.radius = Math.max(S.kontrol.minDistance, kure.radius * 0.85);
    else if (e.key === '-' || e.key === '_') kure.radius = Math.min(S.kontrol.maxDistance, kure.radius / 0.85);
    else if (e.key === '0' && S.olcu) { S.elle = false; kameraSigdir(); e.preventDefault(); return; }
    else return;
    e.preventDefault(); S.elle = true;
    k.position.copy(h).add(new THREE.Vector3().setFromSpherical(kure));
    S.kontrol.update(); ciz();
  });

  // Tıklama: odanın zemini ya da levhası çekmeceyi açar. "?" balonu kendi bağlantısını açar, arkasındaki odayı açmaz.
  const ray = new THREE.Raycaster(), fare = new THREE.Vector2();
  let basla = null;
  etiketler.domElement.addEventListener('pointerdown', e => { basla = e.target.closest?.('.soru3b') ? null : [e.clientX, e.clientY]; });
  etiketler.domElement.addEventListener('pointerup', e => {
    const b = basla; basla = null;
    if (!b || e.button !== 0 || Math.hypot(e.clientX - b[0], e.clientY - b[1]) > 5) return;
    const vur = isaretle(e); if (vur) (window.cekmeceAcKapa ?? cekmeceAc)(vur.object.userData.odaId); // aynı odaya yeniden tıklamak paneli kapatır
  });
  // Üzerine gelince el imleci: odanın tıklanabildiği belli olsun
  let sonHover = 0;
  // İmleç sahneden çıkınca vurgulu levha eski rengine döner.
  etiketler.domElement.addEventListener('pointerleave', () => {
    if (!S.uzerinde) return;
    S.levhalar[S.uzerinde]?.material.color.set(0xffffff); S.uzerinde = null; etiketler.domElement.title = ''; ciz();
  });
  etiketler.domElement.addEventListener('pointermove', e => {
    if (e.buttons || e.timeStamp - sonHover < 80) return; sonHover = e.timeStamp;
    const vur = isaretle(e), id = vur?.object.userData.odaId ?? null;
    etiketler.domElement.style.cursor = id ? 'pointer' : 'grab';
    if (id === S.uzerinde) return;
    if (S.uzerinde) S.levhalar[S.uzerinde]?.material.color.set(0xffffff);
    S.uzerinde = id;
    if (id) S.levhalar[id]?.material.color.set(0xffe2cf);
    const o = id && veri.odalar.find(x => x.id === id);
    etiketler.domElement.title = o ? [o.ad, o.durum?.alanlar?.['sıradaki'] && `Sırada: ${o.durum.alanlar['sıradaki']}`].filter(Boolean).join('\n') : '';
    ciz();
  });
  function isaretle(e) {
    const r = renderer.domElement.getBoundingClientRect();
    fare.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(fare, kamera);
    return ray.intersectObjects(S.tiklananlar, false)[0];
  }

  // Tam ekran: sahne (balonlar, alt çubuk ve çekmece dahil) bütün ekranı kaplar. Tarayıcı izin vermezse
  // (ör. gömülü tarayıcı) sayfa içi tam pencere kipine düşer. F aç/kapa, Esc çık. Açılıp kapanınca kamera yeniden sığar.
  const tamDugme = kap.querySelector('.tam-ekran');
  const tamMi = () => document.fullscreenElement === kap || kap.classList.contains('tam-pencere');
  const tamCiz = () => {
    if (!tamMi()) for (const s of ['#cekmece', '#tost']) { const e = document.querySelector(s); if (e && e.parentElement === kap) document.body.appendChild(e); } // çekmece ve bilgi kutusu asıl yerine döner
    const acik = tamMi();
    tamDugme.textContent = acik ? '✕' : '⛶';
    tamDugme.title = acik ? 'Tam ekrandan çık (F ya da Esc)' : 'Tam ekran (F) · çıkmak için Esc';
    tamDugme.setAttribute('aria-label', acik ? 'Tam ekrandan çık' : 'Tam ekran');
    tamDugme.setAttribute('aria-pressed', String(acik));
    S.elle = false; setTimeout(boyutla, 50);
    window.cekmeceDurumu?.(); // çekmece taşındıysa arka planın etkisizliği yeniden kurulur
  };
  async function tamEkran() {
    if (tamMi()) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      kap.classList.remove('tam-pencere'); document.body.classList.remove('tam-pencere-acik');
    } else {
      // Çekmece tam ekranda da görünsün diye sahnenin içine taşınır (kapanınca yerinde kalması zararsız).
      const c = document.querySelector('#cekmece'); if (c && c.parentElement !== kap) kap.appendChild(c);
      try { await kap.requestFullscreen(); }
      catch { kap.classList.add('tam-pencere'); document.body.classList.add('tam-pencere-acik'); }
    }
    tamCiz();
    // Çekmece açıksa odak onun kapat düğmesine döner (taşınırken odak düşer); kapalıysa sahneye.
    if (document.querySelector('#cekmece')?.hidden === false) document.querySelector('#kapat')?.focus(); else tuval.focus();
  }
  tamDugme.addEventListener('click', tamEkran);
  document.addEventListener('fullscreenchange', tamCiz);
  document.addEventListener('keydown', e => {
    if (!kap.isConnected || e.ctrlKey || e.altKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); tamEkran(); }
    // Esc önce çekmeceyi kapatır (ofis.js preventDefault der); ancak çekmece kapalıyken tam pencereden çıkar.
    else if (e.key === 'Escape' && !e.defaultPrevented && kap.classList.contains('tam-pencere') && document.querySelector('#cekmece')?.hidden !== false) tamEkran();
  });
  // Adreste ?tam=1 varsa sahne sayfa içi tam pencerede açılır (doğrudan bağlantı ve ekran görüntüsü için).
  if (new URLSearchParams(location.search).get('tam') === '1') {
    const c = document.querySelector('#cekmece'); if (c) kap.appendChild(c);
    kap.classList.add('tam-pencere'); document.body.classList.add('tam-pencere-acik');
    queueMicrotask(tamCiz); // düğme ✕ ve aria-pressed=true olsun (S kurulduktan sonra)
  }
  window.ofis3bUyandir = ciz; // odak modu bitince kişilerin kıpırtısı yeniden başlasın
  // 2B'ye geçmeden önce: tam ekrandan çık, çekmeceyi asıl yerine (body) geri koy. Yoksa sahneyle birlikte silinir.
  window.bina3bBirak = () => {
    if (document.fullscreenElement === kap) document.exitFullscreen().catch(() => {});
    kap.classList.remove('tam-pencere'); document.body.classList.remove('tam-pencere-acik');
    const c = document.querySelector('#cekmece'); if (c && c.parentElement === kap) document.body.appendChild(c);
    const t = document.querySelector('#tost'); if (t && t.parentElement === kap) document.body.appendChild(t); // bilgi kutusu da
    window.cekmeceDurumu?.();
  };

  kap.querySelector('.yonetici-cubugu').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, sonuc = f.querySelector('.cubuk-sonuc');
    const metin = f.metin.value.trim(); if (!metin) return;
    if (!f.oda.value) { sonuc.textContent = 'Önce notun gideceği odayı seç.'; f.oda.focus(); return; }
    f.querySelector('button').disabled = true;
    try {
      // İstek kimliği (yanıt kaybolup yeniden gönderilirse tek not; metin değişirse yeni kimlik) ve Mac'te 55 sn geri alma
      if (f.dataset.kimlikMetin !== metin) { f.dataset.kimlik = crypto.randomUUID(); f.dataset.kimlikMetin = metin; }
      const oda = f.oda.value, j = await postla('not', { oda, metin, kimlik: f.dataset.kimlik }); f.metin.value = ''; delete f.dataset.kimlik; delete f.dataset.kimlikMetin;
      sonuc.textContent = `Not düşüldü → ${j.dosya}`; yukle(true);
      bildirimGoster('Not düşüldü', 'Geri al', async () => {
        try { const g = await postla('not-geri', { oda, satir: j.satir }); sonuc.textContent = g?.iptal ? `Geri alma istendi (${j.tekKip ? 'ana bilgisayar' : "Windows Ofis'i"} uygulayacak).` : 'Not geri alındı.'; yukle(true); }
        catch (h) { sonuc.textContent = `Geri alınamadı: ${h.message}`; }
      }, (j.devir ?? macta()) ? 55000 : undefined);
    }
    catch (h) { sonuc.textContent = h.message; }
    f.querySelector('button').disabled = false;
  });

  const boyutla = () => {
    const w = tuval.clientWidth, h = tuval.clientHeight; if (!w || !h) return;
    if (w === S.boy?.[0] && h === S.boy?.[1]) return;
    S.boy = [w, h];
    renderer.setSize(w, h); etiketler.setSize(w, h); kamera.aspect = w / h; kamera.updateProjectionMatrix();
    if (S.olcu && !S.elle) kameraSigdir();
    ciz();
  };
  new ResizeObserver(boyutla).observe(tuval);

  S = { kap, tuval, renderer, etiketler, sahne, gunes, kamera, kontrol, boyutla, ofis: null, kisiler: [], tiklananlar: [],
    dongu: false, imza: '', kirli: true, elle: false, sonAnim: 0, olcu: null, boy: null };
}

// Yalnız gerektiğinde çiz: kamera oynarken (sönümleme dahil), veri/boyut değişince, çalışan biri varken ~12 kare/sn.
// Hareket azaltma tercihinde kişiler kıpırdamaz.
const AZ_HAREKET = matchMedia('(prefers-reduced-motion: reduce)');
function dongu(t) {
  if (!S.kap.isConnected) { S.dongu = false; return; }
  const hareketli = S.kontrol.update(); // sönümleme sürerken true
  if (hareketli) S.kirli = true;
  // Çalışan kişilerin kıpırtısı: hareket azaltma tercihinde ve odak modunda yok.
  const canli = S.kisiler.length && !AZ_HAREKET.matches && !document.body.classList.contains('odak-acik');
  if (!hareketli && !S.kirli && !canli) { S.dongu = false; return; } // boşta: döngü durur, ciz() yeniden başlatır
  requestAnimationFrame(dongu);
  if (canli && t - S.sonAnim > 80) {
    S.sonAnim = t; const sn = t / 1000;
    for (const k of S.kisiler) {
      k.kolSol.position.y = 1.0 + Math.sin(sn * 14 + k.faz) * .03;
      k.kolSag.position.y = 1.0 + Math.cos(sn * 13 + k.faz) * .03;
      k.bas.rotation.x = .12 + Math.sin(sn * 2 + k.faz) * .04;
    }
    S.kirli = true;
  }
  if (!S.kirli) return;
  S.kirli = false;
  S.renderer.render(S.sahne, S.kamera);
  S.etiketler.render(S.sahne, S.kamera);
}

// Kamerayı sığdır: katların kutusunun 8 köşesi ekrana girene kadar uzaklığı ikili aramayla bulur, sonra görüntüyü
// boş alana ortalar. Üstteki ipucu ve alttaki not çubuğunun kapladığı şerit dışarıda tutulur (01 katı çubuğun altında kalmaz).
function kameraSigdir() {
  const [W, D] = S.olcu, kamera = S.kamera;
  const hUst = (S.hMax ?? 0) + 2.6;
  const koseler = [];
  for (const x of [-W / 2, W / 2]) for (const y of [0, hUst]) for (const z of [-D / 2, D / 2 - 5]) koseler.push(new THREE.Vector3(x, y, z));
  const r = S.tuval.getBoundingClientRect();
  const ust = S.kap.querySelector('.sahne-ipucu')?.getBoundingClientRect();
  const alt = S.kap.querySelector('.yonetici-cubugu')?.getBoundingClientRect();
  const ustN = ust?.height ? (ust.bottom - r.top + 6) / r.height * 2 : .08;
  const altN = alt?.height ? (r.bottom - alt.top + 6) / r.height * 2 : .08;
  const hedef = { x0: -.96, x1: .96, y0: -1 + altN, y1: 1 - ustN };
  const yon = new THREE.Vector3(.25, .6, 1).normalize(); // sağ-ön-yukarıdan; kat basamaklarının ön yüzü görünür
  const merkez = new THREE.Vector3(0, hUst * .4, 0);
  const tanY = Math.tan(THREE.MathUtils.degToRad(kamera.fov) / 2);
  const olc = d => {
    kamera.position.copy(yon).multiplyScalar(d).add(merkez); kamera.lookAt(merkez); kamera.updateMatrixWorld();
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const k of koseler) {
      const v = k.clone().project(kamera);
      b.x0 = Math.min(b.x0, v.x); b.x1 = Math.max(b.x1, v.x); b.y0 = Math.min(b.y0, v.y); b.y1 = Math.max(b.y1, v.y);
    }
    return b;
  };
  let d = Math.hypot(W, D);
  for (let tur = 0; tur < 3; tur++) {
    let lo = 5, hi = 3000;
    for (let i = 0; i < 28; i++) {
      const m = (lo + hi) / 2, b = olc(m);
      if (b.x1 - b.x0 <= hedef.x1 - hedef.x0 && b.y1 - b.y0 <= hedef.y1 - hedef.y0) hi = m; else lo = m;
    }
    d = hi; const b = olc(d);
    const dx = (b.x0 + b.x1) / 2 - (hedef.x0 + hedef.x1) / 2, dy = (b.y0 + b.y1) / 2 - (hedef.y0 + hedef.y1) / 2;
    const sag = new THREE.Vector3().setFromMatrixColumn(kamera.matrixWorld, 0);
    const yuk = new THREE.Vector3().setFromMatrixColumn(kamera.matrixWorld, 1);
    merkez.addScaledVector(sag, dx * d * tanY * kamera.aspect).addScaledVector(yuk, dy * d * tanY);
  }
  olc(d);
  S.kontrol.target.copy(merkez);
  S.kontrol.maxDistance = Math.max(d * 1.8, 60);
  S.kontrol.update(); ciz();
}

const KAT_H = 3.4; // bir kat basamağının yüksekliği (ön yüzde kat adı okunacak kadar)
const katRengiOnbellek = new Map();
function katRengiMal(k) {
  const r = katRengi(k); if (!katRengiOnbellek.has(r)) katRengiOnbellek.set(r, M(r, { roughness: .6 }));
  return katRengiOnbellek.get(katRengi(k));
}
const acikMi = hex => { const c = new THREE.Color(hex); return .2126 * c.r + .7152 * c.g + .0722 * c.b > .35; }; // doğrusal parlaklık
// Kat adı: basamağın renkli ön yüzünde; açık renkli katta (03 sarı, 04 gri) koyu, öbürlerinde beyaz yazı.
function katAdiYazisi(metin, genislik, yukseklik, zeminRenk) {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = Math.round(2048 * yukseklik / genislik);
  const c = cv.getContext('2d');
  c.fillStyle = zeminRenk; c.fillRect(0, 0, cv.width, cv.height);
  let boy = Math.round(cv.height * .72); c.font = `600 ${boy}px "Segoe UI", sans-serif`;
  while (c.measureText(metin).width > cv.width - 80 && boy > 20) { boy -= 4; c.font = `600 ${boy}px "Segoe UI", sans-serif`; }
  c.fillStyle = acikMi(zeminRenk) ? '#2e2a24' : '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(metin, cv.width / 2, cv.height / 2 + 2);
  const doku = new THREE.CanvasTexture(cv); doku.anisotropy = 8; doku.colorSpace = THREE.SRGBColorSpace;
  // Basamak yüzüyle aynı ışık malzemesi: dolu doku yüzden ayrı bir şerit gibi parlamasın.
  return new THREE.Mesh(new THREE.PlaneGeometry(genislik, yukseklik), M(0xffffff, { map: doku, roughness: .6 }));
}
// Kat numarası: merdivenin başında, zemine büyük harfle boyanmış (kat renginde). Yere yatık, kameraya okunur.
function katNumarasi(no, renk, boyut) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const c = cv.getContext('2d');
  c.font = `800 360px "Segoe UI", sans-serif`; c.fillStyle = renk; c.globalAlpha = .9;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(no, 256, 276);
  const doku = new THREE.CanvasTexture(cv); doku.anisotropy = 8; doku.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(boyut, boyut), new THREE.MeshBasicMaterial({ map: doku, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

// Görünen her şeyin özeti: aynıysa dakikalık yenilemede sahne baştan kurulmaz.
function imzaCikar(odalar, simdi) {
  return JSON.stringify([veri.katlar, veri.katRenkleri, odalar.map(o => [o.id, o.kat, kisaAd(o), o.alarm, !!o.tac, !!o.calisan, !!o.durumDosyasi, odakOdalar.has(o.id), sonTarihGunu(o),
    (o.gelen ?? []).filter(n => !n.okundu).length,
    o.oturumlar.map(s => [s.id, durumu(s, simdi), !!s.tac, !!s.alarm, siraSende(s) && [s.bekliyor.tur, s.bekliyor.metin, s.baslik]])])]);
}

function ofisKur(odalar) {
  const simdi = Date.now();
  const imza = imzaCikar(odalar, simdi);
  if (imza === S.imza && S.ofis) return;
  S.imza = imza;
  if (S.ofis) {
    S.sahne.remove(S.ofis);
    S.ofis.traverse(n => { if (n.isCSS2DObject) n.element.remove(); if (n.material?.map) { n.material.map.dispose(); n.material.dispose(); n.geometry?.dispose(); } }); // levha ve yazıların kendi doku/malzeme/biçimi (paylaşılanlara dokunulmaz)
  }
  S.kisiler = []; S.tiklananlar = []; S.levhalar = {}; S.uzerinde = null;
  // Basamaklı katlar: her kat ayrı bir yükselti. 01 en önde ve en alçakta, en büyük numara en arkada ve en yüksekte
  // (kamera önden-yukarıdan baktığı için hepsi görünür). Kat içinde odalar alfabetik ve hep aynı yerde; tek sıralık
  // katlarda odalar ortalanır. Katların ön yüzü kat renginde ve katın adını taşır; katlar arasında sağ uçta merdiven var.
  const gruplar = [];
  for (const o of odalar) { const son = gruplar.at(-1); if (son?.kat === o.kat) son.odalar.push(o); else gruplar.push({ kat: o.kat, odalar: [o] }); }
  const enCok = Math.max(...gruplar.map(g => g.odalar.length), 1);
  const sutun = Math.max(3, Math.min(enCok, Math.round(Math.sqrt(odalar.length * YERLESIM_ORANI * 1.1))));
  const ARKA = 4, ON = 4.5; // platform içinde arka (üst kattan inen merdiven) ve ön (kat numarası) payı
  for (const g of gruplar) g.derinlik = ARKA + Math.ceil(g.odalar.length / sutun) * (ODA_D + KORIDOR_Z) - KORIDOR_Z + ON;
  const K = gruplar.length;
  const W = sutun * (ODA_W + KORIDOR_X) + 16;
  const D = gruplar.reduce((t, g) => t + g.derinlik, 0) + 10; // önde zemin katı: salon köşesi
  const hMax = K * KAT_H;
  const ofis = new THREE.Group();
  ofis.add(kabukKur(W, D, hMax));
  let z0 = -D / 2;
  gruplar.forEach((g, i) => {
    const h = (K - i) * KAT_H;
    const renk = katRengi(g.kat);
    // platform gövdesi, ön yüz (kat rengi), üst kenar
    ofis.add(parca(B.kutu, MAL.platform, [W - .6, h, g.derinlik], [0, h / 2, z0 + g.derinlik / 2]));
    ofis.add(parca(B.kutu, katRengiMal(g.kat), [W - .6, h, .12], [0, h / 2, z0 + g.derinlik + .02], false));
    ofis.add(parca(B.kutu, MAL.cerceve, [W - .6, .08, .2], [0, h, z0 + g.derinlik]));
    // Kat adı: basamağın görünen ön yüzünde (öndeki katın üstü ile bu katın üstü arası), ortada
    const katAdi = katAdiYazisi(veri.katlar[g.kat] ?? '', Math.min(W * .5, 32), KAT_H * .6, renk);
    // Kat adı şeridin sol yarısında: arka kattaki odaların "?" balonları ortada bu yazının üstüne binmesin.
    katAdi.position.set(-W / 2 + 6 + Math.min(W * .5, 32) / 2, h - KAT_H / 2, z0 + g.derinlik + .1); ofis.add(katAdi);
    // Kat numarası: merdivenin başında (sağ ön), zeminde büyükçe
    const no = katNumarasi(g.kat, renk, 7);
    no.position.set(W / 2 - 10.5, h + .03, z0 + g.derinlik - 3.2); ofis.add(no);
    // merdiven: bu katın önünden bir alttaki kata (son kat için zemine) iner; kat kenarının önünden başlar
    const alt = (K - i - 1) * KAT_H, basamak = 10, rise = (h - alt) / basamak, run = .55, bas0 = z0 + g.derinlik + .1;
    for (let b = 0; b < basamak; b++)
      ofis.add(parca(B.kutu, MAL.basamak, [3.6, alt + rise * (basamak - b), run], [W / 2 - 4, (alt + rise * (basamak - b)) / 2, bas0 + run * (b + .5)]));
    // odalar (tek sıralık katta ortalı)
    const kaydir = g.odalar.length < sutun ? (sutun - g.odalar.length) * (ODA_W + KORIDOR_X) / 2 : 0;
    g.odalar.forEach((o, j) => {
      const x = -W / 2 + 6 + ODA_W / 2 + (j % sutun) * (ODA_W + KORIDOR_X) + kaydir;
      const z = z0 + ARKA + ODA_D / 2 + Math.floor(j / sutun) * (ODA_D + KORIDOR_Z);
      const oda = odaKur(o, x, z, simdi, S.kisiler, S.tiklananlar);
      oda.position.y = h;
      ofis.add(oda);
    });
    z0 += g.derinlik;
  });
  S.sahne.add(ofis); S.ofis = ofis; S.hMax = hMax;
  // güneş gölgesi bütün katı kaplasın; gölge haritası bir kez hesaplanır
  const R = Math.max(W, D) * .62;
  Object.assign(S.gunes.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 4 });
  S.gunes.shadow.camera.updateProjectionMatrix();
  S.gunes.position.set(R * .5, R * 1.3, R * .8); S.gunes.target.position.set(0, 0, 0);
  S.renderer.shadowMap.needsUpdate = true;
  // ilk açılışta ya da süzgeç kat ölçüsünü değiştirince kamerayı yeniden sığdır (dakikalık yenileme dokunmaz)
  const yeniOlcu = S.olcu?.[0] !== W || S.olcu?.[1] !== D;
  S.olcu = [W, D];
  if (yeniOlcu) { S.elle = false; kameraSigdir(); }
  // alt çubuktaki oda seçimi
  const sec = S.kap.querySelector('select[name=oda]'); const onceki = sec.value;
  // İlk seçenek boş "Oda seç…": not yanlışlıkla listenin ilk odasına düşmesin. Çekmecesi açılan oda kendiliğinden seçilir.
  sec.innerHTML = '<option value="">Oda seç…</option>' + odalar.filter(o => o.durumDosyasi).sort((a, b) => a.ad.localeCompare(b.ad, 'tr'))
    .map(o => `<option value="${kacis(o.id)}">${kacis(o.ad)}</option>`).join('');
  if (onceki && [...sec.options].some(x => x.value === onceki)) sec.value = onceki;
  // Klavye ve ekran okuyucu için oda listesi: görünmez, Tab ile gelinince sol üstte açılır; Enter çekmeceyi açar.
  const liste = S.kap.querySelector('.odalar3b');
  const yeniListe = odalar.map(o => {
    const sq = o.oturumlar.filter(s => typeof siraSende === 'function' && siraSende(s)).length;
    return `<li><button type="button" class="oda3b" data-id="${kacis(o.id)}">${kacis(o.ad)}${sq ? ` · ${sq} soru` : ''}</button></li>`;
  }).join('');
  if (liste.dataset.imza !== yeniListe) {
    const odakId = liste.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    liste.innerHTML = yeniListe; liste.dataset.imza = yeniListe;
    if (odakId) liste.querySelector(`[data-id="${CSS.escape(odakId)}"]`)?.focus();
  }
  ciz();
}

window.bina3bCiz = katlar => {
  if (!S) sahneKur();
  // Sabit yer: kat sırası, kat içinde alfabetik (son çalışılana göre yer değiştirmez).
  // Kat sırası tersten: en büyük numara en arkada ve en yüksekte, 01 en önde ve en aşağıda (zemin kat).
  const kat = k => Number.parseInt(k, 10) || 0;
  const odalar = [...katlar.keys()].sort((a, b) => kat(b) - kat(a)).flatMap(k => katlar.get(k).slice().sort((a, b) => a.ad.localeCompare(b.ad, 'tr')));
  const bina = document.querySelector('#bina');
  if (!S.kap.isConnected) { bina.innerHTML = ''; bina.appendChild(S.kap); S.boy = null; }
  S.boyutla();
  ofisKur(odalar);
  if (!S.dongu) { S.dongu = true; S.kirli = true; requestAnimationFrame(dongu); }
};

// Modül ofis.js'den sonra yüklenir: 3B seçiliyse ve veri geldiyse şimdi çiz.
if (typeof gorunum !== 'undefined' && gorunum === '3b' && veri) binaCiz();
