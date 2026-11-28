// Kişiye özel ayarlar tek dosyada: kisi.json (Ofis klasöründe; depoya girmez).
// Yoksa kisi.ornek.json (depodaki uydurma örnek), o da yoksa aşağıdaki varsayılanlar kullanılır.
// Göreli yollar Ofis klasörüne göredir. Denemek için: OFIS_KISI=<dosya>.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.dirname(fileURLToPath(import.meta.url));

const VARSAYILAN = {
  ad: '',                 // selamda görünür: "Günaydın, <ad>"
  bilgisayarlar: 'iki',   // 'tek': öbür bilgisayarın nabzı eskiyse Ofis burada ana rolü üstlenir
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

const ham = oku(process.env.OFIS_KISI ?? path.join(KOK, 'kisi.json')) ?? oku(path.join(KOK, 'kisi.ornek.json'));
export const KISI = birlestir(VARSAYILAN, nesne(ham) ? ham : {});
// Ofis klasörüne göre çözülmüş yol
export const kisiYolu = ad => {
  const yol = KISI.yollar?.[ad] ?? VARSAYILAN.yollar[ad];
  return ad === 'masaustu' && !yol ? null : path.resolve(KOK, String(yol));
};
