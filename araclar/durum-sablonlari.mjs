// odalar.json'daki her oda için, henüz yoksa, boş bir durum dosyası açar. Var olana dokunmaz.
// durum/ ortak dosyadır: yalnız ortak dosyaları yazabilen bilgisayarda çalışır (iki kipte Windows, tek kipte seçilen yazıcı;
// makine.mjs → ortakYazabilir). Yalnız durum/ klasörünün içine yazar (topla.mjs → durumYoluGuvenli: "..", mutlak yol ve
// dışarıyı gösteren sembolik bağ, durum/ kökünün kendisi de dahil, reddedilir); var olan yola (bağ dahil) yazmaz.
import fs from 'node:fs';
import path from 'node:path';
import { KOK, ANA_BILGISAYAR, ortakYazabilir, yazmaEngeli } from '../makine.mjs';
import { durumYoluGuvenli } from '../topla.mjs';

if (!ortakYazabilir()) {
  console.error(`Durum dosyaları bu bilgisayarda açılmaz: ${ANA_BILGISAYAR ? yazmaEngeli() ?? 'ortak dosyalara şu an yazılmıyor.' : "iki bilgisayar kipinde Mac durum/ klasörüne yazmaz; şablonları Windows'taki Ofis açar."}`);
  process.exit(1);
}
const { odalar } = JSON.parse(fs.readFileSync(path.join(KOK, 'odalar.json'), 'utf8'));
let yeni = 0;
const reddedilen = [];
for (const o of odalar) {
  if (!o.durumDosyasi) continue;
  if (!durumYoluGuvenli(o.durumDosyasi)) { reddedilen.push(o.ad ?? o.id); continue; }
  // Araç çalışırken rol değişebilir (sunucu askıya geçebilir): izin her dosyadan önce yeniden denetlenir.
  if (!ortakYazabilir()) { console.error('Ortak dosyalara yazma izni kalktı; kalan durum dosyaları açılmadı.'); process.exitCode = 1; break; }
  const dosya = path.join(KOK, o.durumDosyasi);
  if (fs.existsSync(dosya)) continue;
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  // Klasör açıldıktan sonra yeniden denetlenir (araya bağ girmiş olabilir); "wx": var olan yola, bağ olsa da, yazılmaz.
  if (!durumYoluGuvenli(o.durumDosyasi)) { reddedilen.push(o.ad ?? o.id); continue; }
  try {
    fs.writeFileSync(dosya, `# ${o.kat} ${o.ad}
<!-- Ofis bu dosyayı okur. "anahtar: değer" satırları ve "- [ ] iş" listesi tanınır. -->
<!-- Odanın 👑 yöneticisi devirde ve iş bitiminde günceller. Boş alanlar gösterilmez. -->

sıradaki:
bekleyen:
son tarih:
ilerleme:

- [ ]
`, { encoding: 'utf8', flag: 'wx' });
    yeni++;
  } catch (h) { if (h.code !== 'EEXIST') throw h; }
}
console.log(`${yeni} yeni durum dosyası açıldı.`);
if (reddedilen.length) {
  console.error(`Durum dosyası yolu durum/ klasörü dışını gösteriyor, açılmadı: ${reddedilen.join(', ')} (odalar.json → durumDosyasi).`);
  process.exitCode = 1;
}
