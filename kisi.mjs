// Kişiye özel ayarlar tek dosyada: kisi.json (Ofis klasöründe; depoya girmez).
// Yoksa kisi.ornek.json (depodaki uydurma örnek), o da yoksa aşağıdaki varsayılanlar kullanılır.
// Göreli yollar Ofis klasörüne göredir. Denemek için: OFIS_KISI=<dosya>.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.dirname(fileURLToPath(import.meta.url));

const VARSAYILAN = {
  ad: '',                 // selamda görünür: "Günaydın, <ad>"
  bilgisayarlar: 'iki',   // 'tek': tek yazıcı (tekYazici) ile çalışır; 'iki': Windows ana, Mac acil durum
  tekYazici: null,        // tek kipte ZORUNLU: 'windows' | 'mac' → ortak dosyaları YALNIZ bu bilgisayar yazar; öbürü devir
                          // notu bırakır. null: hiçbir bilgisayar yazmaz, pano uyarır (makine.mjs → tekKipAskida)
  tekDevral: null,        // tek kip, elle devralma (ISO zaman): öbürünün bu zamandan önceki nabzı yazıcıyı bekletmez
  paylasimMetni: 'kisa',  // telefon özeti, nabız (paylasim/<makine>.json) ve yönetici özetindeki serbest metin:
                          // 'tam' olduğu gibi · 'kisa' en çok 40 karakter · 'yok' yalnız sayılar ve oda adları
  yollar: {
    masaustu: '',         // "NN …" kat klasörlerinin bulunduğu klasör (boşsa taranmaz)
    site: 'ornek/site',   // yayinlar.bib ve images/kapak/ bu klasörde
  },
  puanlama: { baslik: 'Puan karşılığı', aciklama: '' }, // kitaplıkta her yayının puanlama kutusu
  katAdlari: { '00': 'Diğer' },                        // araclar/eslemeyi-uret.mjs: yeni katların adı
  genelOnAdlar: [],       // "Akademik · X" gibi birçok odada geçen, ayırt edici sayılmayan ön adlar
  vekil: { kalici: [], vekilsiz: [] },                 // vekil.mjs: oda kimlikleri
};

const nesne = x => x && typeof x === 'object' && !Array.isArray(x);
function oku(dosya) {
  try { return JSON.parse(fs.readFileSync(dosya, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}
function birlestir(a, b) {
  const s = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) s[k] = nesne(v) && nesne(a[k]) ? birlestir(a[k], v) : v;
  return s;
}

const KISI_DOSYASI = process.env.OFIS_KISI ?? path.join(KOK, 'kisi.json');
const ham = oku(KISI_DOSYASI) ?? oku(path.join(KOK, 'kisi.ornek.json'));
export const KISI = birlestir(VARSAYILAN, nesne(ham) ? ham : {});
// Canlı ayarlar: her çağrıda diskten okunur (dosya değişmedikçe, değişme zamanı ve boyut, yeniden ayrıştırılmaz); çalışan
// sunucu kisi.json değişince yeniden başlatılmadan görür.
//   tekYazici    : tek kipte yazıcı (makine.mjs → tekKipAskida). Okunamazsa, tanınmazsa ya da dosyada artık
//                  "bilgisayarlar": "tek" yazmıyorsa (iki kipe dönüldü) null: bu bilgisayar yazmaz (güvenli taraf).
//   tekDevral    : elle devralma zamanı (ISO, saat dilimiyle; ör. "2026-11-29T15:30:00+03:00"). Öbür bilgisayarın bu zamandan
//                  ÖNCE yazılmış "yazıyorum" nabzı yok sayılır (öbürü bozuk ya da kapalı); sonra yazılmış nabız yine bekletir.
//   paylasimMetni: paylaşılan serbest metin kipi (aşağıda).
// kisi.json var ama okunamıyorsa (yarım eşitlenmiş, bozuk) güvenli taraf: yazıcı yok, paylaşılan metin 'yok'.
let canli = { anahtar: null, tekYazici: null, devral: null, paylasimMetni: null, bilgisayarlar: null };
function canliOku() {
  let anahtar = null, dosya = KISI_DOSYASI;
  // Örnek ayara yalnız kisi.json gerçekten yoksa (ENOENT) düşülür; erişim hatası (izin, kilit, yol bozuk) okunamadı sayılır.
  // Başarısız okuma önbelleğe alınmaz (anahtar null): kilit kalkınca dosya değişme zamanı ve boyutu aynı kalsa da yeniden okunur.
  const okunamadi = { anahtar: null, tekYazici: null, devral: null, paylasimMetni: 'yok', bilgisayarlar: null, okunamadi: true };
  try { const st = fs.statSync(dosya); anahtar = `${st.mtimeMs}:${st.size}`; }
  catch (h) {
    if (h.code !== 'ENOENT') return (canli = okunamadi);
    dosya = path.join(KOK, 'kisi.ornek.json'); try { const st = fs.statSync(dosya); anahtar = `ornek:${st.mtimeMs}:${st.size}`; } catch { anahtar = 'yok'; }
  }
  if (anahtar !== canli.anahtar) {
    const j = anahtar === 'yok' ? null : oku(dosya);
    if (anahtar !== 'yok' && !nesne(j)) return (canli = okunamadi);
    const n = nesne(j) ? j : {};
    // tekDevral saat dilimiyle yazılmalı ("…Z" ya da "…+03:00"): iki bilgisayar aynı anı okusun
    const devral = typeof n.tekDevral === 'string' && /(?:Z|[+-]\d\d:?\d\d)$/.test(n.tekDevral.trim()) ? Date.parse(n.tekDevral) : NaN;
    canli = { anahtar, tekYazici: n.bilgisayarlar === 'tek' && ['windows', 'mac'].includes(n.tekYazici) ? n.tekYazici : null,
      devral: Number.isFinite(devral) ? devral : null, paylasimMetni: ['tam', 'kisa', 'yok'].includes(n.paylasimMetni) ? n.paylasimMetni : 'kisa',
      bilgisayarlar: typeof n.bilgisayarlar === 'string' ? n.bilgisayarlar : 'iki' };
  }
  return canli;
}
export const tekYaziciOku = () => canliOku().tekYazici;
export const tekDevralOku = () => canliOku().devral;
export const paylasimMetniOku = () => canliOku().paylasimMetni;
export const canliAyar = () => canliOku();
// Ofis klasörüne göre çözülmüş yol
export const kisiYolu = ad => {
  const yol = KISI.yollar?.[ad] ?? VARSAYILAN.yollar[ad];
  return ad === 'masaustu' && !yol ? null : path.resolve(KOK, String(yol));
};
// Paylaşılan serbest metin (oturum başlığı, soru, bağlam, hedef …): telefon/veri.json, paylasim/<makine>.json ve
// paylasim/yonetici/ dosyaları OneDrive'da ya da claude.ai'de durur. Bilinmeyen değer güvenli tarafa ("kisa") düşer.
// Devir notları iş devri için gereklidir; onlara bu ayar uygulanmaz (devir.mjs).
export const PAYLASIM_METNI = ['tam', 'kisa', 'yok'].includes(KISI.paylasimMetni) ? KISI.paylasimMetni : 'kisa';
export const KISA_SINIR = 40;
// kisalt: çağıranın kısaltma işlevi, n: 'tam' kipteki sınır. 'yok' → null.
// kip verilmezse kisi.json'dan o anki değer okunur (paylasimMetniOku).
export const paylasilanMetin = (s, kisalt, n, kip = paylasimMetniOku()) =>
  kip === 'yok' ? null : kisalt(s, kip === 'kisa' ? Math.min(n, KISA_SINIR) : n);
