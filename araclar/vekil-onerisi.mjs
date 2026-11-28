// Ofis · Mac vekil önerisi betiği (yalnız okur; hiçbir şey açmaz, kapatmaz). Haftalık "vekil bakımı" görevi çalıştırır.
// Kural ve hesap: vekil.mjs. Çıktı (JSON): { ac: [{ odaId, grup, baslik, cwd, durumDosyasi, dk, gun }], cikar: [...], mevcut: [...] }
// Kullanım (Mac'te): node araclar/vekil-onerisi.mjs
import { MAC } from '../makine.mjs';
import { topla } from '../topla.mjs';
import { vekilOnerisi } from '../vekil.mjs';

if (!MAC) { console.error("Bu betik Mac'te çalışır (vekiller Mac'tedir)."); process.exit(1); }
console.log(JSON.stringify(vekilOnerisi(topla()), null, 2));
