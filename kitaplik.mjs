// Kitaplık: yayımlanmış eserler, türe göre raflarda (ağaç görünümünde ağacın altında).
// Künye tek kaynaktan gelir: web sitesinin yayın listesi (kisi.json → yollar.site/yayinlar.bib).
// kitaplik.json raf, bölüm, tez bağı, kısa ad, rol, ÜAK karşılığı ve toplam puan kurallarını tutar (anahtar = bib kayıt anahtarı).
// Kapaklar: <yollar.site>/images/kapak/<anahtar>.jpg (yalnız bib'de ve kitaplik.json'da olan anahtarlar sunulur).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KISI, kisiYolu } from './kisi.mjs';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const SITE = process.env.OFIS_SITE ?? kisiYolu('site');
export const BIB = path.join(SITE, 'yayinlar.bib');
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

function uakToplami(yayinlar, esleme) {
  const kurallar = esleme.uakKurallari ?? {};
  const { sinirlar = [], kosullu = {}, maddeAdlari = {} } = kurallar;
  if (!nesne(kurallar) || !Array.isArray(sinirlar) || !nesne(kosullu) || !nesne(maddeAdlari)) throw new Error('ÜAK kuralları geçersiz.');
  const ortaklar = new Map(), gruplar = new Map(), notlar = [];
  for (const y of yayinlar) {
    if (!y.uak) continue;
    const { madde, puan } = y.uak;
    if (!Number.isFinite(puan) || puan < 0) throw new Error(`ÜAK puanı geçersiz: ${y.anahtar}`);
    const ortak = esleme.yayinlar[y.anahtar].uak;
    const ortakKalem = typeof ortak === 'string' ? ortaklar.get(ortak) : null;
    if (ortakKalem) {
      ortakKalem.anahtarlar.push(y.anahtar);
      ortakKalem.kisaAd += ` · ${y.kisaAd}`;
      continue;
    }
    const no = madde?.split('-')[0] || null;
    const kosul = madde && Object.hasOwn(kosullu, madde) ? String(kosullu[madde]) : null;
    const kalem = { anahtarlar: [y.anahtar], kisaAd: y.kisaAd, madde, puan, kosul };
    if (typeof ortak === 'string') ortaklar.set(ortak, kalem);
    if (!gruplar.has(no)) {
      const ad = no === null ? 'ÜAK maddesi yok' : Object.hasOwn(maddeAdlari, no) ? String(maddeAdlari[no]) : '';
      gruplar.set(no, { madde: no, ad, ham: 0, sayilan: 0, sinir: null, kalemler: [] });
    }
    const grup = gruplar.get(no);
    grup.ham += puan;
    grup.kalemler.push(kalem);
  }

  // Koşulsuz kalemler önce sayılır; koşullu puan sınırlar uygulandıktan sonra kalan tutardır.
  const maddeler = [...gruplar.values()].sort((a, b) => a.madde === null ? 1 : b.madde === null ? -1 : Number(a.madde) - Number(b.madde));
  const kalemler = maddeler.filter(g => g.madde !== null).flatMap(g => g.kalemler).sort((a, b) => Boolean(a.kosul) - Boolean(b.kosul));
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

  for (const grup of maddeler) grup.sayilan = grup.kalemler.reduce((t, k) => t + (sayilan.get(k) ?? 0), 0);
  const toplam = maddeler.reduce((t, g) => t + g.sayilan, 0);
  const kosulluPuan = kalemler.reduce((t, k) => t + (k.kosul ? sayilan.get(k) : 0), 0);
  return { toplam, maddeler, kosulluPuan, notlar };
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
    yayinlar.push({
      anahtar, raf: e.raf, bolum: metin(e.bolum), tez: metin(e.tez), kisaAd: metin(e.kisaAd) ?? b.title ?? anahtar, tur: metin(e.tur), rol: metin(e.rol),
      oda: metin(e.oda), eklendi: metin(e.eklendi),
      baslik: b.title ?? anahtar, yil: Number(b.year) || null, tarih: b.date ?? null, yazarlar, editorler,
      kunye: kunye(b), isbn: b.isbn ?? null, doi: b.doi ?? null, bag: guvenliBag(b.url) ?? (b.doi ? `https://doi.org/${encodeURI(b.doi)}` : null), not: b.note ?? null,
      kapak: surum > 0, kapakSurum: surum,
      uak: uak && { madde: metin(uak.madde), ad: String(uak.ad ?? ''), puan: Number(uak.puan) || 0, not: String(uak.not ?? '') },
    });
  }
  // Raf içinde eskiden yeniye (yeni yayın sağa); aynı yılda tarihe, sonra ada göre
  yayinlar.sort((a, b) => (a.yil ?? 0) - (b.yil ?? 0) || String(a.tarih ?? '').localeCompare(String(b.tarih ?? '')) || a.kisaAd.localeCompare(b.kisaAd, 'tr'));
  let uakToplam = null;
  try { uakToplam = uakToplami(yayinlar, esleme); } catch (h) { console.error('kitaplık ÜAK toplamı:', h.message); }
  onbellek = { raflar, yayinlar, eksik, bibVar: !!st1, puanlama: { baslik: String(KISI.puanlama?.baslik ?? ''), aciklama: String(KISI.puanlama?.aciklama ?? '') }, uakToplam };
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
