// Ofis · Mac vekil önerisi (yalnız okur). Hem Mac panosu (sunucu.mjs) hem haftalık "vekil bakımı" (araclar/vekil-onerisi.mjs) kullanır.
// Kural:
//   AÇ      : son 14 günde Windows'ta (ve Mac'te) en az ESIK_DK dakika ve en az 2 ayrı gün çalışılmış, OneDrive'da klasörü olan,
//             Mac'te açık 🛟 vekili ya da son 7 günde etkin bir yöneticisi olmayan oda.
//   SABİTTEN ÇIKAR: vekili olan ama son 21 günde iki bilgisayarda da hiç çalışılmamış oda (vekil 21 gündür boşta).
//             ("her zaman hazır" tutulan vekiller hariç, ör. her gün kullanılan bir oda: KALICI)
import fs from 'node:fs';
import path from 'node:path';
import { KOK, YEREL, yerelYol } from './makine.mjs';
import { KISI } from './kisi.mjs';

const GUN = 864e5;
const ESIK_DK = 60;
// Oda kimlikleri kisi.json'dan: vekil.kalici = her zaman hazır vekiller (haftalık bakım sabitlemesini kaldırmaz),
// vekil.vekilsiz = Mac'te vekili olmayan odalar (ör. yalnız Windows'un bakımıyla ilgili oda).
const dizi = x => new Set(Array.isArray(x) ? x.map(String) : []);
const KALICI = dizi(KISI.vekil?.kalici);
const VEKILSIZ = dizi(KISI.vekil?.vekilsiz);
const kacisRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const onAdlar = (Array.isArray(KISI.genelOnAdlar) ? KISI.genelOnAdlar : []).map(x => kacisRe(String(x))).filter(Boolean);
const GENEL = onAdlar.length ? new RegExp(`^(${onAdlar.join('|')})\\s*·\\s*`) : /^$^/;
const kisaAd = o => o.ad.replace(GENEL, '').split(/\s*[,(]/)[0].trim(); // "Tez Kitabı (Basım…)" → "Tez Kitabı"

// v: topla() çıktısı (Mac'te). Dönen: { ac: [...], cikar: [...], mevcut: [...] }
export function vekilOnerisi(v, simdi = Date.now()) {
  const odalar = (JSON.parse(fs.readFileSync(path.join(KOK, 'odalar.json'), 'utf8')).odalar ?? [])
    .filter(o => o && typeof o.id === 'string' && typeof o.ad === 'string' && !o.gizli && o.durumDosyasi);
  // Çalışma dakikaları: Windows'un geçmişi (Ofis/veri/gecmis.jsonl, OneDrive) + Mac'in geçmişi (YEREL)
  const sinir14 = simdi - 14 * GUN, sinir21 = simdi - 21 * GUN;
  const dk = {}, gunler = {}, son = {};
  for (const dosya of new Set([path.join(KOK, 'veri', 'gecmis.jsonl'), path.join(YEREL, 'veri', 'gecmis.jsonl')])) {
    let ham = ''; try { ham = fs.readFileSync(dosya, 'utf8'); } catch { continue; }
    for (const satir of ham.split('\n')) {
      let j; try { j = JSON.parse(satir); } catch { continue; }
      if (!Array.isArray(j?.aktif)) continue;
      for (const id of j.aktif) {
        son[id] = Math.max(son[id] ?? 0, j.t);
        if (j.t < sinir14) continue;
        dk[id] = (dk[id] ?? 0) + 5;
        (gunler[id] ??= new Set()).add(new Date(j.t).toISOString().slice(0, 10));
      }
    }
  }
  const vekiller = v.odalar.flatMap(o => o.oturumlar.filter(s => s.vekil).map(s => ({ odaId: o.id, oturum: s.id, baslik: s.baslik, sonEtkinlik: s.sonEtkinlik })));
  const vekilliOda = new Set(vekiller.map(x => x.odaId));
  // Mac'te etkin bir yöneticisi olan oda (başlığında "yönetici" geçen, son 7 günde çalışılmış oturum) vekil istemez
  for (const o of v.odalar) if (o.oturumlar.some(s => /yönetici/i.test(s.baslik) && simdi - s.sonEtkinlik < 7 * GUN)) vekilliOda.add(o.id);
  const ac = [];
  for (const o of odalar) {
    if (VEKILSIZ.has(o.id) || vekilliOda.has(o.id) || (dk[o.id] ?? 0) < ESIK_DK || (gunler[o.id]?.size ?? 0) < 2) continue;
    // OneDrive'da olan ilk klasör (worktree klasörleri atlanır)
    const cwd = (o.klasorler ?? []).map(yerelYol).find(y => !/[\\/]\.claude[\\/]worktrees[\\/]/.test(y) && y.startsWith('/') && fs.existsSync(y));
    if (!cwd) continue;
    ac.push({ odaId: o.id, grup: o.grupAdi, baslik: `🛟 ${o.kat} ${kisaAd(o)} · Vekil`, cwd, durumDosyasi: o.durumDosyasi, dk: dk[o.id], gun: gunler[o.id].size });
  }
  const cikar = vekiller.filter(x => !KALICI.has(x.odaId) && (son[x.odaId] ?? 0) < sinir21 && x.sonEtkinlik < sinir21)
    .map(x => ({ oturum: x.oturum, odaId: x.odaId, baslik: x.baslik, sonEtkinlik: new Date(x.sonEtkinlik).toISOString().slice(0, 10) }));
  ac.sort((a, b) => b.dk - a.dk);
  return { ac, cikar, mevcut: vekiller.map(x => x.baslik) };
}
