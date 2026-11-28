// odalar.json'daki her oda için, henüz yoksa, boş bir durum dosyası açar. Var olana dokunmaz.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { odalar } = JSON.parse(fs.readFileSync(path.join(kok, 'odalar.json'), 'utf8'));
let yeni = 0;
for (const o of odalar) {
  if (!o.durumDosyasi) continue;
  const dosya = path.join(kok, o.durumDosyasi);
  if (fs.existsSync(dosya)) continue;
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  fs.writeFileSync(dosya, `# ${o.kat} ${o.ad}
<!-- Ofis bu dosyayı okur. "anahtar: değer" satırları ve "- [ ] iş" listesi tanınır. -->
<!-- Odanın 👑 yöneticisi devirde ve iş bitiminde günceller. Boş alanlar gösterilmez. -->

sıradaki:
bekleyen:
son tarih:
ilerleme:

- [ ]
`, 'utf8');
  yeni++;
}
console.log(`${yeni} yeni durum dosyası açıldı.`);
