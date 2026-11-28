// Oda eşlemesini (odalar.json) üretir / günceller.
// Girdi: Claude'un list_sessions aracının JSON çıktısı (dosya yolu argüman olarak).
// Kullanım: node araclar/eslemeyi-uret.mjs <list_sessions.json>
//
// Sidebar grupları uygulamanın içinde tutulur, diskte okunabilir bir yerde değildir.
// Bu yüzden eşleme ara sıra Claude'a "ofis eşlemesini güncelle" denerek yenilenir.
// Elle yazılan alanlar (ad, kisaAd, kat, renk, durumDosyasi, gizli) korunur.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KISI } from '../kisi.mjs';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hedef = path.join(kok, 'odalar.json');
const girdi = process.argv[2];
if (!girdi) { console.error('Kullanım: node araclar/eslemeyi-uret.mjs <list_sessions.json>'); process.exit(1); }

const oturumlar = JSON.parse(fs.readFileSync(girdi, 'utf8'));
const eski = fs.existsSync(hedef) ? JSON.parse(fs.readFileSync(hedef, 'utf8')) : { katlar: {}, odalar: [] };
const eskiOda = new Map(eski.odalar.map(o => [o.id, o]));

const KATLAR = KISI.katAdlari ?? { '00': 'Diğer' }; // kisi.json → katAdlari

const gruplar = new Map();
for (const s of oturumlar) {
  if (!s.group) continue;
  const g = gruplar.get(s.group.id) ?? { id: s.group.id, grupAdi: s.group.name, oturumlar: [], klasorler: new Map() };
  g.oturumlar.push(s.sessionId);
  if (s.cwd && !s.cwd.includes('scratch-workspaces')) g.klasorler.set(s.cwd, (g.klasorler.get(s.cwd) ?? 0) + 1);
  gruplar.set(s.group.id, g);
}

const odalar = [];
for (const g of gruplar.values()) {
  const m = g.grupAdi.match(/^(\d\d)\s+(.*)$/);
  const kat = m ? m[1] : '00';
  const ad = m ? m[2] : g.grupAdi;
  const klasorler = [...g.klasorler.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const onceki = eskiOda.get(g.id) ?? {};
  odalar.push({
    id: g.id,
    grupAdi: g.grupAdi,
    ad: onceki.ad ?? ad,
    ...(onceki.kisaAd ? { kisaAd: onceki.kisaAd } : {}), // 3B etiketindeki kısa ad (elle)
    kat: onceki.kat ?? kat,
    klasorler,
    // Durum dosyaları merkezde: birkaç oda aynı proje klasörünü paylaşıyor (ör. bir makale klasörü).
    durumDosyasi: onceki.durumDosyasi ?? `durum/${kat} ${ad.replace(/[\\/:*?"<>|]/g, '-')}.md`,
    oturumlar: g.oturumlar,
    gizli: onceki.gizli ?? false,
  });
}
odalar.sort((a, b) => a.kat.localeCompare(b.kat) || a.ad.localeCompare(b.ad, 'tr'));

fs.writeFileSync(hedef, JSON.stringify({ guncellendi: new Date().toISOString(), katlar: { ...KATLAR, ...eski.katlar }, odalar }, null, 2), 'utf8');
console.log(`${odalar.length} oda yazıldı → ${hedef}`);
