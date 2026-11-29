// Kitaplık: yayımlanmış eserler, türe göre raflarda (ağaç görünümünde ağacın altında).
// Künye tek kaynaktan gelir: web sitesinin yayın listesi (kisi.json → yollar.site/yayinlar.bib).
// kitaplik.json raf, bölüm, tez bağı, kısa ad, rol, ÜAK karşılığı ve toplam puan kurallarını tutar (anahtar = bib kayıt anahtarı).
// Kapaklar: <yollar.site>/images/kapak/<anahtar>.jpg (yalnız bib'de ve kitaplik.json'da olan anahtarlar sunulur).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KISI, kisiYolu } from './kisi.mjs';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const SITE = process.env.OFIS_SITE || kisiYolu('site'); // boş değer verilmemiş sayılır (BIB ile aynı karar)
// Yayın listesi: kisi.json → yollar.bib verilmişse o (ör. sitenin tam listesi; sitede gizlenen kayıtlar da içinde),
// yoksa site klasöründeki yayinlar.bib. Kapaklar her durumda site klasöründen.
export const BIB = process.env.OFIS_SITE || !KISI.yollar?.bib ? path.join(SITE, 'yayinlar.bib') : kisiYolu('bib');
const KAPAKLAR = path.join(SITE, 'images', 'kapak');
const ESLEME = process.env.OFIS_KITAPLIK ?? path.join(KOK, 'kitaplik.json');
const ANAHTAR = /^[A-Za-z0-9_-]{1,80}$/;
const KAYIT_BASI = /\n[ \t]*@\w+\s*\{/; // bir sonraki kaydın başı (girintili de olabilir)

// --- BibTeX ayrıştırıcı (yalnız bu dosyanın kullandığı biçim: @tür{anahtar, alan = {…} ya da "…" ya da sayı}) ---
export function bibAyristir(metin) {
  const kayitlar = Object.create(null); // 'constructor' gibi adlar prototipten gelmesin
  const s = String(metin ?? '');
  let i = 0;
  while ((i = s.indexOf('@', i)) >= 0) {
    // satır başındaki % yorumlarının içindeki @ sayılmaz
    const satirBasi = s.lastIndexOf('\n', i) + 1;
    if (s.slice(satirBasi, i).includes('%')) { i++; continue; }
    const m = /^@(\w+)\s*\{\s*([^,\s]+)\s*,/.exec(s.slice(i));
    if (!m) { i++; continue; }
    const tur = m[1].toLowerCase(), anahtar = m[2];
    let j = i + m[0].length;
    const alanlar = {};
    for (;;) {
      while (j < s.length && /[\s,]/.test(s[j])) j++;
      if (j >= s.length || s[j] === '}') { j++; break; }
      if (s[j] === '@') break; // kapanış ayracı unutulmuş: sonraki kayıt yutulmasın (girintili olsa da)
      const a = /^([A-Za-z][\w-]*)\s*=\s*/.exec(s.slice(j));
      if (!a) { // bozuk alan: kaydın sonuna kadar atla
        const m = KAYIT_BASI.exec(s.slice(j)); j = m ? j + m.index : s.length; break;
      }
      j += a[0].length;
      // Değer: {…} (iç içe ayraç), "…" (içinde {"} olabilir) ya da düz sayı/ad; # ile birleştirilmiş parçalar eklenir.
      // Kapanmamış ayraç ya da tırnak bir sonraki kaydı yutmasın: tarama satır başındaki @ (kayıt sınırı) görünce durur.
      const sinir = (() => { const m = KAYIT_BASI.exec(s.slice(j)); return m ? j + m.index : s.length; })();
      let deger = '', bozuk = false;
      for (;;) {
        if (j >= sinir || s[j] === '@') { bozuk = true; j = Math.min(j, sinir); break; } // yeni kaydın @'sinde dur // değer yok: "title =" ardından yeni kayıt
        if (s[j] === '{' || s[j] === '"') {
          const tirnak = s[j] === '"';
          let derinlik = tirnak ? 0 : 1, k = j + 1;
          for (; k < sinir; k++) {
            if (s[k] === '{') derinlik++;
            else if (s[k] === '}') { if (--derinlik === 0 && !tirnak) break; if (derinlik < 0) { bozuk = true; break; } }
            else if (tirnak && s[k] === '"' && derinlik === 0) break;
          }
          if (k >= sinir || bozuk) { bozuk = true; j = sinir; break; }
          deger += s.slice(j + 1, k); j = k + 1;
        } else {
          const b = /^[^,}#\s]*/.exec(s.slice(j))[0]; deger += b; j += b.length;
        }
        const ara = /^[ \t]*#\s*/.exec(s.slice(j));
        if (!ara) break;
        j += ara[0].length;
      }
      if (bozuk) { alanlar.__bozuk = '1'; break; }
      alanlar[a[1].toLowerCase()] = deger.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    }
    if (alanlar.__bozuk) console.error(`yayinlar.bib: ${anahtar} kaydı bozuk (kapanmamış ayraç/tırnak); atlandı`);
    else if (ANAHTAR.test(anahtar)) kayitlar[anahtar] = { tur, anahtar, ...alanlar };
    i = j;
  }
  return kayitlar;
}

// "Soyad, Ad and Soyad, Ad" → ["Ad Soyad", …]
const kisiler = t => !t ? [] : t.split(/\s+and\s+/).map(k => { const [soy, ad] = k.split(',').map(x => x.trim()); return ad ? `${ad} ${soy}` : soy; }).filter(Boolean);
const guvenliBag = u => /^https?:\/\//i.test(u ?? '') ? u : null;

function kunye(b) {
  const parca = [];
  if (b.journal) parca.push(`${b.journal}${b.volume ? `, ${b.volume}` : ''}${b.number && b.number !== b.volume ? `(${b.number})` : ''}${b.issuetitle ? `, ${b.issuetitle}` : ''}${b.pages ? `, s. ${b.pages.replace('--', '–')}` : ''}`);
  if (b.booktitle) parca.push(b.booktitle);
  if (b.publisher) parca.push(`${b.address ? `${b.address}: ` : ''}${b.publisher}`);
  if (b.year) parca.push(b.year);
  return parca.join(' · ');
}

let onbellek = null, imza = '';
// Kapağın gerçek yolu: sembolik bağ kapak klasörünün dışını göstermesin; düz dosya olmalı. Yoksa null.
function kapakGercekYolu(anahtar) {
  try {
    const kok = fs.realpathSync(KAPAKLAR) + path.sep, gercek = fs.realpathSync(path.join(KAPAKLAR, `${anahtar}.jpg`));
    return gercek.startsWith(kok) && fs.statSync(gercek).isFile() ? gercek : null;
  } catch { return null; }
}
const kapakSurumu = anahtar => { const y = kapakGercekYolu(anahtar); try { return y ? Math.round(fs.statSync(y).mtimeMs) || 1 : 0; } catch { return 0; } };
const bomsuz = t => t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t; // Windows'ta "UTF-8 (BOM)" ile kaydedilmiş dosya
const nesne = x => x && typeof x === 'object' && !Array.isArray(x);

// Alana özgü değerler kurallar dosyasından (uakKurallari) okunur; alan yoksa örnek temel alan tablosunun (28.02.2025) değerleri varsayılandır.
const VARSAYILAN_KURAL = { toplantiMaddeleri: ['8-a', '8-b', '3-ı', '3-i'], doktoraSonrasiEsik: 90, doktoraSonrasiHaricMadde: '3' };
function kuralBilgisi(kurallar) {
  const { toplantiMaddeleri = VARSAYILAN_KURAL.toplantiMaddeleri, doktoraSonrasiEsik = VARSAYILAN_KURAL.doktoraSonrasiEsik,
    doktoraSonrasiHaricMadde = VARSAYILAN_KURAL.doktoraSonrasiHaricMadde } = kurallar;
  if (!Array.isArray(toplantiMaddeleri) || !toplantiMaddeleri.every(m => typeof m === 'string') ||
      !Number.isFinite(doktoraSonrasiEsik) || doktoraSonrasiEsik < 0 || !(doktoraSonrasiHaricMadde === null || /^\d+$/.test(String(doktoraSonrasiHaricMadde)))) {
    throw new Error('ÜAK kuralları geçersiz.');
  }
  const yazi = x => typeof x === 'string' && x.trim() ? x.trim() : null;
  return { kaynak: yazi(kurallar.kaynak), yururluk: yazi(kurallar.yururluk), sonDenetim: yazi(kurallar.sonDenetim),
    toplantiMaddeleri, doktoraSonrasiEsik, doktoraSonrasiHaricMadde: doktoraSonrasiHaricMadde === null ? null : String(doktoraSonrasiHaricMadde) };
}

function uakToplami(yayinlar, esleme) {
  const kurallar = esleme.uakKurallari ?? {};
  const { sinirlar = [], kosullu = {}, maddeAdlari = {} } = kurallar;
  if (!nesne(kurallar) || !Array.isArray(sinirlar) || !nesne(kosullu) || !nesne(maddeAdlari)) throw new Error('ÜAK kuralları geçersiz.');
  const kural = kuralBilgisi(kurallar);
  const ortaklar = new Map(), gruplar = new Map(), notlar = [];
  for (const y of yayinlar) {
    if (!y.uak) continue;
    const { madde, puan } = y.uak;
    if (!Number.isFinite(puan) || puan < 0) throw new Error(`ÜAK puanı geçersiz: ${y.anahtar}`);
    const ortak = esleme.yayinlar[y.anahtar].uak;
    const ortakKalem = typeof ortak === 'string' ? ortaklar.get(ortak) : null;
    if (ortakKalem) {
      ortakKalem.anahtarlar.push(y.anahtar);
      if (y.dogrulanmadi) ortakKalem.dogrulanmayan.push(y.anahtar);
      ortakKalem.kisaAd += ` · ${y.kisaAd}`;
      if (ortakKalem.donem !== (y.donem ?? null)) ortakKalem.donem = 'karisik'; // grubun dönemi ancak hepsi aynıysa belli
      continue;
    }
    const no = madde?.split('-')[0] || null;
    const kosul = madde && Object.hasOwn(kosullu, madde) ? String(kosullu[madde]) : null;
    const kalem = { anahtarlar: [y.anahtar], kisaAd: y.kisaAd, madde, puan, kosul, donem: y.donem ?? null };
    if (y.uak.yazarSayisi) kalem.yazarSayisi = y.uak.yazarSayisi;
    // Kanıtı henüz görülmemiş kalem (ör. özet kitabı bulunmamış bildiri) toplamlara girmez; olası puanı ayrıca gösterilir.
    // Ortak grupta doğrulama üye üye tutulur; eşik aşağıda yalnız doğrulanmış üyelerle denetlenir.
    if (typeof ortak === 'string') { kalem.dogrulanmayan = y.dogrulanmadi ? [y.anahtar] : []; ortaklar.set(ortak, kalem); }
    else if (y.dogrulanmadi && puan > 0) { kalem.bekleyen = puan; kalem.puan = 0; kalem.not = `Kanıtı doğrulanınca ${puan} puan (şimdilik toplama katılmadı).`; }
    // Temkinli tek kayıt (ör. sayılıp sayılmadığı belirsiz editörlük): ortak gruptaki gibi puanı "bekliyor"a geçer
    if (typeof ortak !== 'string' && y.temkinli) {
      kalem.temkinli = y.temkinli;
      if (kalem.puan > 0) { kalem.bekleyen = kalem.puan; kalem.puan = 0; kalem.not = `${y.temkinli} Kabul edilirse ${kalem.bekleyen} puan (şimdilik toplama katılmadı).`; }
    }
    if (!gruplar.has(no)) {
      const ad = no === null ? 'ÜAK maddesi yok' : Object.hasOwn(maddeAdlari, no) ? String(maddeAdlari[no]) : '';
      gruplar.set(no, { madde: no, ad, ham: 0, sayilan: 0, sinir: null, kalemler: [] });
    }
    const grup = gruplar.get(no);
    grup.ham += kalem.puan;
    grup.kalemler.push(kalem);
  }

  // Ortak grupta yalnız künyesi ve rafı geçerli, kanıtı doğrulanmış yayınlar eşiğe sayılır. Doğrulanmamış üyelerle eşiğe
  // ulaşan grup "bekliyor" olur; onlarla da ulaşamayan grup 0 puandır (bekleyen puanı da yoktur).
  for (const [anahtar, kalem] of ortaklar) {
    const enAz = esleme.ortakUak[anahtar].enAzKayit ?? 1;
    if (!Number.isInteger(enAz) || enAz < 1) throw new Error(`ÜAK kayıt eşiği geçersiz: ${anahtar}`);
    const tum = kalem.anahtarlar.length, dogrulanan = tum - kalem.dogrulanmayan.length;
    const eksikNot = kalem.dogrulanmayan.length ? `; ${kalem.dogrulanmayan.length} kaydın kanıtı doğrulanmadı` : '';
    if (dogrulanan >= enAz) {
      if (eksikNot) kalem.uyari = `Doğrulanmamış ${kalem.dogrulanmayan.length} kayıt eşiğe sayılmadı (${dogrulanan} doğrulanmış kayıt eşiği karşılıyor).`;
      continue;
    }
    if (tum >= enAz && kalem.puan > 0) {
      kalem.bekleyen = kalem.puan; kalem.puan = 0;
      kalem.not = `En az ${enAz} doğrulanmış kayıt gerekli (${dogrulanan} doğrulanmış${eksikNot}). Kanıtlar doğrulanınca ${kalem.bekleyen} puan (şimdilik toplama katılmadı).`;
      continue;
    }
    kalem.puan = 0; delete kalem.bekleyen;
    kalem.not = `En az ${enAz} geçerli kayıt gerekli (${tum} kayıt var${eksikNot}).`;
  }
  // Temkinli ortak grup (ör. tezle örtüşme riski): puanı toplama girmez, "bekliyor" olarak ayrıca gösterilir
  for (const [anahtar, kalem] of ortaklar) {
    const temkin = esleme.ortakUak[anahtar].temkinli;
    if (!temkin) continue;
    kalem.temkinli = String(temkin); // ayrıntı kutusu nedenini gösterir (puanı zaten bekliyor ya da sıfır olsa da)
    if (kalem.puan <= 0) continue;
    kalem.bekleyen = kalem.puan; kalem.puan = 0;
    kalem.not = `${String(temkin)} Kabul edilirse ${kalem.bekleyen} puan (şimdilik toplama katılmadı).`;
  }

  // Koşulsuz kalemler önce sayılır; koşullu puan sınırlar uygulandıktan sonra kalan tutardır.
  const maddeler = [...gruplar.values()].sort((a, b) => a.madde === null ? 1 : b.madde === null ? -1 : Number(a.madde) - Number(b.madde));
  const kalemler = maddeler.filter(g => g.madde !== null).flatMap(g => g.kalemler).sort((a, b) => Boolean(a.kosul) - Boolean(b.kosul));

  // Toplantı kimliği verilmiş bildirilerde madde 3 ve 8 için ayrı ayrı en yüksek puanlı çalışma alınır.
  const toplantilar = new Map(yayinlar.filter(y => y.toplanti).map(y => [y.anahtar, y.toplanti]));
  const secilenler = new Map();
  for (const kalem of kalemler) {
    if (kalem.not || !kural.toplantiMaddeleri.includes(kalem.madde)) continue;
    const toplanti = toplantilar.get(kalem.anahtarlar[0]);
    if (!toplanti) continue;
    const anahtar = JSON.stringify([kalem.madde.split('-')[0], toplanti]);
    const onceki = secilenler.get(anahtar);
    if (!onceki || kalem.puan > onceki.puan || (kalem.puan === onceki.puan && kalem.donem === 'sonra' && onceki.donem !== 'sonra')) secilenler.set(anahtar, kalem); // eşitte doktora sonrası seçilir
    if (!onceki) continue;
    const sayilmayan = secilenler.get(anahtar) === kalem ? onceki : kalem;
    sayilmayan.puan = 0;
    sayilmayan.not = `Aynı toplantıdan (${toplanti}) yalnız bir çalışma puanlanır.`;
  }

  const sayilan = new Map(kalemler.map(k => [k, k.puan]));
  const kirp = (sinir, secilen) => {
    let kalan = sinir.enCok, kirpilan = 0;
    for (const kalem of secilen) {
      const onceki = sayilan.get(kalem), yeni = Math.min(onceki, kalan);
      sayilan.set(kalem, yeni);
      kalan -= yeni;
      kirpilan += onceki - yeni;
    }
    if (kirpilan > 0) notlar.push(`${sinir.ad}: ${sinir.enCok} puan sınırı nedeniyle ${kirpilan} puan toplam dışında kaldı.`);
  };
  for (const s of sinirlar) {
    if (!nesne(s) || typeof s.ad !== 'string' || !Number.isFinite(s.enCok) || s.enCok < 0 ||
        !(Array.isArray(s.maddeler) ? s.maddeler.every(m => typeof m === 'string') : typeof s.onEk === 'string' && /^\d+$/.test(s.onEk))) {
      throw new Error('ÜAK puan sınırı geçersiz.');
    }
    if (Array.isArray(s.maddeler)) kirp(s, kalemler.filter(k => s.maddeler.includes(k.madde)));
  }
  for (const s of sinirlar) {
    if (Array.isArray(s.maddeler)) continue;
    const grup = gruplar.get(s.onEk);
    if (!grup) continue;
    grup.sinir = Math.min(grup.sinir ?? s.enCok, s.enCok);
    kirp(s, kalemler.filter(k => k.madde.split('-')[0] === s.onEk));
  }

  for (const grup of maddeler) { grup.ham = grup.kalemler.reduce((t, k) => t + k.puan, 0); grup.sayilan = grup.kalemler.reduce((t, k) => t + (sayilan.get(k) ?? 0), 0); }
  const toplam = maddeler.reduce((t, g) => t + g.sayilan, 0);
  const kosulluPuan = kalemler.reduce((t, k) => t + (k.kosul ? sayilan.get(k) : 0), 0);

  // Doktora sonrası (örnek tablo: 100 puanın en az 90'ı doktora unvanından sonra; madde 3 bu hesaba hiç girmez).
  // Eşik ve hariç madde kurallardan (doktoraSonrasiEsik, doktoraSonrasiHaricMadde).
  // Yalnız donem='sonra' kalemler; aynı alt grup ve madde sınırları bu alt kümeye ayrıca uygulanır.
  const madde3Disi = k => kural.doktoraSonrasiHaricMadde === null || k.madde.split('-')[0] !== kural.doktoraSonrasiHaricMadde;
  const sonraKalemleri = kalemler.filter(k => madde3Disi(k) && k.donem === 'sonra');
  const sonraPuan = new Map(sonraKalemleri.map(k => [k, k.puan]));
  const sonraKirp = (enCok, secilen) => { let kalan = enCok; for (const k of secilen) { const y = Math.min(sonraPuan.get(k), kalan); sonraPuan.set(k, y); kalan -= y; } };
  for (const s2 of sinirlar) if (Array.isArray(s2.maddeler)) sonraKirp(s2.enCok, sonraKalemleri.filter(k => s2.maddeler.includes(k.madde)));
  for (const s2 of sinirlar) if (!Array.isArray(s2.maddeler)) sonraKirp(s2.enCok, sonraKalemleri.filter(k => k.madde.split('-')[0] === s2.onEk));
  const sonrasi = [...sonraPuan.values()].reduce((t, p) => t + p, 0);
  const donemsiz = kalemler.filter(k => madde3Disi(k) && k.puan > 0 && k.donem === null).length;
  const karisik = kalemler.filter(k => madde3Disi(k) && k.puan > 0 && k.donem === 'karisik').length;
  const bekleyenPuan = [...gruplar.values()].flatMap(g => g.kalemler).reduce((t, k) => t + (k.bekleyen ?? 0), 0);
  if (kalemler.some(k => k.donem === 'karisik')) notlar.push('Dönemi karışık bir grup (öncesi ve sonrası birlikte) doktora sonrası hesabına katılmadı.');
  // kesin: koşullu puan dışındaki toplam (arayüz başlığı); toplam koşullular dahildir.
  // Bölünmüş (ortak yazarlı) puanlarda kayan nokta artığı görünmesin: iki basamağa yuvarlanır
  const y2 = x => Math.round(x * 100) / 100;
  for (const g of maddeler) { g.ham = y2(g.ham); g.sayilan = y2(g.sayilan); }
  return { toplam: y2(toplam), kesin: y2(toplam - kosulluPuan), maddeler, kosulluPuan: y2(kosulluPuan), sonrasi: y2(sonrasi), donemsiz, karisik, bekleyenPuan: y2(bekleyenPuan), notlar, kural };
}

// Hata olursa son sağlam veri korunur (hata alanıyla); hiç yoksa boş raflar.
const hataylaDon = hata => ({ ...(onbellek ?? { raflar: [], yayinlar: [], eksik: [] }), uakToplam: null, hata });
// Kitaplık verisi: raflar ve her yayının birleşik kaydı. bib, eşleme ve kapak klasörü değişmedikçe yeniden okunmaz.
export function kitaplikVerisi() {
  let st1 = null, st2, st3 = null;
  try { st1 = fs.statSync(BIB); } catch { if (onbellek) return hataylaDon('yayinlar.bib şu an okunamıyor (son sağlam liste gösteriliyor).'); }
  try { st2 = fs.statSync(ESLEME); } catch { return hataylaDon('kitaplik.json okunamadı.'); }
  try { st3 = fs.statSync(KAPAKLAR); } catch {}
  // Kapak klasörünün zamanı dosya eklenip silinince değişir; aynı adla değiştirilen kapak için dosya zamanları da imzada
  let kapakImza = String(st3?.mtimeMs ?? 0);
  try { for (const f of fs.readdirSync(KAPAKLAR).filter(f => f.endsWith('.jpg')).sort()) kapakImza += `,${f}:${fs.statSync(path.join(KAPAKLAR, f)).mtimeMs}`; } catch {}
  const yeniImza = `${st1?.mtimeMs ?? 0}|${st2.mtimeMs}|${kapakImza}`;
  if (onbellek && imza === yeniImza) return onbellek;
  let esleme;
  try { esleme = JSON.parse(bomsuz(fs.readFileSync(ESLEME, 'utf8'))); } catch (h) { return hataylaDon(`kitaplik.json bozuk: ${h.message}`); }
  if (!esleme || typeof esleme !== 'object' || Array.isArray(esleme)) return hataylaDon('kitaplik.json biçimi geçersiz.');
  let bib = Object.create(null);
  if (st1) {
    // OneDrive dosyası o an açılamıyorsa imza güncellenmez: bir sonraki istekte yeniden denenir
    try { bib = bibAyristir(bomsuz(fs.readFileSync(BIB, 'utf8'))); } catch (h) { return hataylaDon(`yayinlar.bib okunamadı: ${h.message}`); }
  }
  const ortak = nesne(esleme.ortakUak) ? esleme.ortakUak : {};
  // Raf ve bölüm kimlikleri tekilleştirilir (aynı kimlik iki kez yazılırsa yayın iki kez çizilmesin)
  const gorulenRaf = new Set();
  const raflar = (Array.isArray(esleme.raflar) ? esleme.raflar : []).filter(r => nesne(r) && r.id != null && !gorulenRaf.has(String(r.id)) && gorulenRaf.add(String(r.id)))
    .map(r => { const gb = new Set();
      return { id: String(r.id), ad: String(r.ad ?? r.id), bolumler: (Array.isArray(r.bolumler) ? r.bolumler : []).filter(b => nesne(b) && b.id != null && !gb.has(String(b.id)) && gb.add(String(b.id))).map(b => ({ id: String(b.id), ad: String(b.ad ?? b.id) })) }; });
  const rafIdler = new Set(raflar.map(r => r.id));
  const yayinlar = [], eksik = [];
  for (const [anahtar, e] of Object.entries(nesne(esleme.yayinlar) ? esleme.yayinlar : {})) {
    if (!nesne(e)) continue;
    const b = Object.hasOwn(bib, anahtar) ? bib[anahtar] : null;
    if (!b) { eksik.push(anahtar); continue; } // künyesi olmayan yayın rafa konmaz (tek kaynak bib)
    if (!rafIdler.has(e.raf)) continue;
    const uakHam = typeof e.uak === 'string' ? (Object.hasOwn(ortak, e.uak) ? ortak[e.uak] : null) : e.uak;
    const uak = nesne(uakHam) ? uakHam : null;
    const yazarlar = kisiler(b.author), editorler = kisiler(b.editor);
    const surum = e.kapaksiz ? 0 : kapakSurumu(anahtar);
    const metin = x => x == null ? null : String(x);
    // Ortak yazarlık (ÜAK tablosu: çok yazarlı yayında puan yazarlar arasında eşit bölünür). Yalnız yazarSayisi verilen
    // tek kayıtta bölünür; eski kayıtlarda puan zaten bölünmüş girilmiş olabilir (çift bölme olmasın). Ortak grupta bölünmez.
    const yazarSayisi = typeof e.uak !== 'string' && Number.isInteger(e.yazarSayisi) && e.yazarSayisi > 1 ? e.yazarSayisi : null;
    const hamPuan = uak ? Number(uak.puan) || 0 : 0;
    const puan = yazarSayisi ? Math.round(hamPuan / yazarSayisi * 100) / 100 : hamPuan;
    const bolmeNotu = yazarSayisi && hamPuan ? `${hamPuan} puan ${yazarSayisi} yazar arasında bölündü: ${String(puan).replace('.', ',')} puan.` : '';
    yayinlar.push({
      anahtar, raf: e.raf, bolum: metin(e.bolum), tez: metin(e.tez), kisaAd: metin(e.kisaAd) ?? b.title ?? anahtar, tur: metin(e.tur), rol: metin(e.rol),
      oda: metin(e.oda), eklendi: metin(e.eklendi), toplanti: metin(e.toplanti), temkinli: typeof e.temkinli === 'string' && e.temkinli.trim() ? e.temkinli.trim() : null, donem: ['once', 'sonra'].includes(e.donem) ? e.donem : null, dogrulanmadi: e.dogrulanmadi === true,
      baslik: b.title ?? anahtar, yil: Number(b.year) || null, tarih: b.date ?? null, yazarlar, editorler,
      kunye: kunye(b), isbn: b.isbn ?? null, doi: b.doi ?? null, bag: guvenliBag(b.url) ?? (b.doi ? `https://doi.org/${encodeURI(b.doi)}` : null), not: b.note ?? null,
      kapak: surum > 0, kapakSurum: surum,
      uak: uak && { madde: metin(uak.madde), ad: String(uak.ad ?? ''), puan, ...(yazarSayisi ? { hamPuan, yazarSayisi } : {}),
        not: [bolmeNotu, String(uak.not ?? '')].filter(Boolean).join(' ') },
    });
  }
  // Raf içinde eskiden yeniye (yeni yayın sağa); aynı yılda tarihe, sonra ada göre
  yayinlar.sort((a, b) => (a.yil ?? 0) - (b.yil ?? 0) || String(a.tarih ?? '').localeCompare(String(b.tarih ?? '')) || a.kisaAd.localeCompare(b.kisaAd, 'tr'));
  let uakToplam = null;
  try { uakToplam = uakToplami(yayinlar, esleme); } catch (h) { console.error('kitaplık ÜAK toplamı:', h.message); }
  onbellek = { raflar, yayinlar, eksik, bibVar: !!st1, puanlama: { baslik: String(KISI.puanlama?.baslik ?? ''), aciklama: String(KISI.puanlama?.aciklama ?? ''), toplamBaslik: String(KISI.puanlama?.toplamBaslik ?? '') }, uakToplam };
  imza = yeniImza;
  return onbellek;
}

// Kapak dosyasının yolu; yalnız kitaplıkta kapaklı görünen anahtarlar (başka dosya sunulmaz).
export function kapakYolu(anahtar) {
  if (!ANAHTAR.test(String(anahtar ?? ''))) return null;
  const y = kitaplikVerisi().yayinlar.find(x => x.anahtar === anahtar && x.kapak);
  if (!y) return null;
  return kapakGercekYolu(anahtar);
}
