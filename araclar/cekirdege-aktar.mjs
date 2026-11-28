// Ofis → açık depo (ofis-cekirdek) aktarımı ve kişisel bilgi taraması.
//
// Ofis klasörü (OneDrive'da) kişisel verilerle birlikte çalışır. Açık depo OneDrive DIŞINDADIR
// (Mac: ~/Projeler/ofis-cekirdek, Windows: C:\Projeler\ofis-cekirdek); .git OneDrive'a hiç girmez.
// Önce hedefteki kaydedilmemiş değişiklikleri denetler. --zorla bu denetimi atlar.
// İzin listesindeki dosyaları geçici klasöre kopyalar ve orada tarar. Bulgu varsa hedefe dokunmadan 1 ile çıkar.
// Tarama temizse hedefte .git dışındaki içerik yenilenir. cekirdek/ altındakiler depo köküne gider.
//
// Kullanım (Ofis klasöründe):
//   node araclar/cekirdege-aktar.mjs                     → denetle + hazırla + tara + aktar
//   node araclar/cekirdege-aktar.mjs --hedef <klasör>    → başka hedef
//   node araclar/cekirdege-aktar.mjs --zorla             → hedefteki değişikliklerin denetimini atla
//   node araclar/cekirdege-aktar.mjs --commit "mesaj"    → aktarım başarılıysa commit
//   node araclar/cekirdege-aktar.mjs --tara <klasör>     → yalnız tara (depodaki pre-commit kancası bunu çağırır)
//
// Yasak sözcükler depoya YAZILMAZ: her çalışmada Ofis'teki kisi.json (ad, hitap, tarama.yasak) ve odalar.json
// (oda ve kat adları) ile bu bilgisayarın kullanıcı adından üretilir. Depoda bunlar yoksa yalnız genel kalıplar aranır.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BURASI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = ad => { const i = process.argv.indexOf(ad); return i > 0 ? process.argv[i + 1] : undefined; };

// --- İzin listesi (Ofis'e göre; klasör sonu "/" ise içi bütünüyle) ---------------------------------------
const IZIN = [
  'sunucu.mjs', 'topla.mjs', 'devir.mjs', 'bellek.mjs', 'kitaplik.mjs', 'makine.mjs', 'vekil.mjs', 'kisi.mjs',
  'Ofis.cmd', '.claude/launch.json',
  'arayuz/index.html', 'arayuz/ofis.js', 'arayuz/ofis3b.js', 'arayuz/agac.js', 'arayuz/kitaplik.js', 'arayuz/ofis.css', 'arayuz/ofis.ico',
  'arayuz/vendor/',
  'telefon/index.html',
  'araclar/cekirdege-aktar.mjs', 'araclar/devir-testi.mjs', 'araclar/eslemeyi-uret.mjs', 'araclar/durum-sablonlari.mjs',
  'araclar/telefon-verisi.mjs', 'araclar/telefon-sina.mjs', 'araclar/proje-agaci-svg.mjs', 'araclar/vekil-onerisi.mjs',
  'araclar/vekil-talimati.md', 'araclar/bildirim.ps1', 'araclar/claude-one-getir.ps1', 'araclar/arka-planda-baslat.vbs',
  'araclar/mac-dock-ofis.sh', 'araclar/ofis.icns',
];
const CEKIRDEK = 'cekirdek/'; // yalnız depoya giden dosyalar (README, KURULUM, örnekler…); depo köküne kopyalanır
// İçeriği taranmayan dosyalar: ikili dosyalar ve değiştirilmemiş üçüncü taraf kodu (adları yine taranır)
const ICERIK_TARANMAZ = p => /\.(ico|icns|png|jpe?g|gif|webp)$/i.test(p) || p.startsWith('arayuz/vendor/');

// --- Yasak sözcükler ve kalıplar ------------------------------------------------------------------------
const norm = s => String(s).normalize('NFC').toLocaleLowerCase('tr');
const jsonOku = d => { try { return JSON.parse(fs.readFileSync(d, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

function yasakListesi(kaynak) {
  const kisi = kaynak ? jsonOku(path.join(kaynak, 'kisi.json')) : null;
  const odalar = kaynak ? jsonOku(path.join(kaynak, 'odalar.json')) : null;
  const serbest = new Set((kisi?.tarama?.serbest ?? []).map(norm));
  const s = new Set();
  const ekle = x => { const n = norm(x).trim(); if (n.length >= 3 && !serbest.has(n)) s.add(n); };
  for (const x of [kisi?.ad, kisi?.hitap, ...(kisi?.tarama?.yasak ?? [])]) if (x) ekle(x);
  const kullanici = os.userInfo().username; if (kullanici) ekle(kullanici);
  for (const o of odalar?.odalar ?? []) {
    for (const ad of [o.ad, o.kisaAd]) {
      if (!ad) continue;
      ekle(ad);
      for (const p of String(ad).split(/\s*[·,()]\s*/)) ekle(p);
    }
  }
  for (const k of Object.values(odalar?.katlar ?? {})) ekle(k);
  return { sozcukler: [...s].sort((a, b) => b.length - a.length), kisiVar: !!kisi, odalarVar: !!odalar };
}

// MIT lisansının telif satırında sahibin adı bilerek yazılıdır. Ad başka hiçbir dosyada geçmemeli.
const TELIF_ISTISNASI = { yol: 'LICENSE', kalip: /^Copyright \(c\) \d{4} \S.*$/ };

// Herkeste aynı olan Windows kimlikleri (kişisel değil): FOLDERID_System (PowerShell bildirimi bununla gösterilir)
const GENEL_GUID = new Set(["1ac14e77-02e7-4e5d-b744-2eb1ae5198b7"]);
const KALIPLAR = [
  ['e-posta', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, m => /@(example\.(com|org)|ornek\.(com|org)|users\.noreply\.github\.com)$/i.test(m) || /^noreply@anthropic\.com$/i.test(m)],
  ['kullanıcı yolu', /\/Users\/[^/\s'"`]+|[A-Za-z]:\\Users\\[^\\\s'"`]+/g, m => /\/Users\/(kisi|kullanici|<[^>]*>)$|\\Users\\(kisi|kullanici)$/i.test(m)],
  ['OneDrive hesabı', /OneDrive( - |-)[^\\/\s'"`…<]{2,}/g, m => /OneDrive( - |-)(Kurum|KurumAd|Personal|<)/i.test(m) || /OneDrive-…/.test(m)],
  ['oturum/oda kimliği', /\b(local_|cg-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, m => /^(local_|cg-)?0{8}-0{4}-0{4}-0{4}-/i.test(m) || GENEL_GUID.has(m.toLowerCase())],
];

function dosyalar(kok) {
  const sonuc = [];
  (function gez(d) {
    for (const g of fs.readdirSync(d, { withFileTypes: true })) {
      if (g.name === '.git' || g.name === 'node_modules') continue;
      const tam = path.join(d, g.name);
      if (g.isDirectory()) gez(tam); else sonuc.push(path.relative(kok, tam).split(path.sep).join('/'));
    }
  })(kok);
  return sonuc.sort();
}

export function tara(kok, kaynak) {
  const { sozcukler, kisiVar, odalarVar } = yasakListesi(kaynak);
  const bulgular = [];
  const harf = /[\p{L}\p{N}_]/u;
  const sozcukAra = (metin, yer) => {
    const n = norm(metin);
    for (const w of sozcukler) {
      let i = n.indexOf(w);
      while (i >= 0) {
        // Kısa sözcükler (≤4) yalnız tek başına geçince sayılır (kısa bir ad başka bir kelimenin içinde geçince sayılmaz)
        const once = n[i - 1], sonra = n[i + w.length];
        if (w.length > 4 || (!(once && harf.test(once)) && !(sonra && harf.test(sonra)))) { bulgular.push({ yer, tur: 'yasak sözcük', eslesen: metin.normalize('NFC').slice(i, i + w.length) }); break; }
        i = n.indexOf(w, i + 1);
      }
    }
  };
  for (const p of dosyalar(kok)) {
    sozcukAra(p, `${p} (dosya adı)`);
    if (ICERIK_TARANMAZ(p)) continue;
    const satirlar = fs.readFileSync(path.join(kok, p), 'utf8').split(/\r?\n/);
    const muafSatir = p === TELIF_ISTISNASI.yol
      ? satirlar.findIndex(satir => TELIF_ISTISNASI.kalip.test(satir))
      : -1;
    satirlar.forEach((satir, i) => {
      const yer = `${p}:${i + 1}`;
      if (i !== muafSatir) sozcukAra(satir, yer);
      for (const [tur, re, serbest] of KALIPLAR) for (const m of satir.normalize('NFC').matchAll(re)) if (!serbest(m[0])) bulgular.push({ yer, tur, eslesen: m[0] });
    });
  }
  return { bulgular, sozcukSayisi: sozcukler.length, kisiVar, odalarVar };
}

function raporla(r) {
  console.log(`Tarama: ${r.sozcukSayisi} yasak sözcük${r.kisiVar ? '' : ' (kisi.json bulunamadı!)'}${r.odalarVar ? '' : ' (odalar.json bulunamadı!)'} + ${KALIPLAR.length} kalıp.`);
  if (!r.bulgular.length) { console.log('Tarama temiz: kişisel bilgi bulunmadı.'); return true; }
  // Eşleşen metnin kendisi de gizli olabilir: yalnız ilk iki harfi gösterilir
  for (const b of r.bulgular) console.log(`  KİŞİSEL? ${b.yer} · ${b.tur} · "${b.eslesen.slice(0, 2)}…" (${b.eslesen.length} harf)`);
  console.log(`${r.bulgular.length} bulgu. Depoya gönderilmemeli; önce Ofis'te düzeltin (ya da gerçekten genelse kisi.json → tarama.serbest).`);
  return false;
}

// --- Kopyalama ---------------------------------------------------------------------------------------
function varsayilanHedef() {
  return process.platform === 'win32' ? 'C:\\Projeler\\ofis-cekirdek' : path.join(os.homedir(), 'Projeler', 'ofis-cekirdek');
}
function onedriveIcinde(p) {
  const n = norm(path.resolve(p));
  return /onedrive/.test(n) || /[\\/]library[\\/]cloudstorage[\\/]/.test(n);
}
function izinlileriKopyala(hazirlik) {
  const liste = [];
  const kopya = (kaynak, goreli) => { const h = path.join(hazirlik, goreli); fs.mkdirSync(path.dirname(h), { recursive: true }); fs.copyFileSync(kaynak, h); liste.push(goreli); };
  for (const g of IZIN) {
    const k = path.join(BURASI, g);
    if (g.endsWith('/')) { for (const p of dosyalar(k)) kopya(path.join(k, p), path.join(g, p)); continue; }
    if (!fs.existsSync(k)) { console.error(`Uyarı: izin listesindeki ${g} yok, atlandı.`); continue; }
    kopya(k, g);
  }
  const ck = path.join(BURASI, CEKIRDEK);
  if (fs.existsSync(ck)) for (const p of dosyalar(ck)) kopya(path.join(ck, p), p);
  return liste;
}

function kopyala(hedef, zorla) {
  if (onedriveIcinde(hedef)) throw new Error(`Hedef OneDrive içinde (${hedef}). Depo OneDrive dışında olmalı.`);
  if (!zorla && fs.existsSync(path.join(hedef, '.git'))) {
    const durum = git(hedef, '--no-optional-locks', 'status', '--porcelain');
    if (durum) {
      console.error(durum);
      console.error('depoda kaydedilmemiş değişiklik var; önce commit edin ya da --zorla verin');
      return null;
    }
  }

  const geciciKok = os.tmpdir();
  const gercekGeciciKok = fs.realpathSync(geciciKok);
  if (onedriveIcinde(geciciKok) || onedriveIcinde(gercekGeciciKok)) {
    throw new Error('Hazırlık klasörü OneDrive dışında olmalı.');
  }
  if (fs.existsSync(hedef)) {
    const goreli = path.relative(fs.realpathSync(hedef), gercekGeciciKok);
    if (!goreli || (!path.isAbsolute(goreli) && goreli !== '..' && !goreli.startsWith(`..${path.sep}`))) {
      throw new Error('Hazırlık klasörü hedefin dışında olmalı.');
    }
  }

  const hazirlik = fs.mkdtempSync(path.join(gercekGeciciKok, 'ofis-cekirdek-'));
  try {
    const liste = izinlileriKopyala(hazirlik);
    if (!raporla(tara(hazirlik, BURASI))) return null;

    // İzin listesinden çıkan dosyaları da kaldır, .git dizinini koru.
    fs.mkdirSync(hedef, { recursive: true });
    for (const g of fs.readdirSync(hedef)) if (g !== '.git') fs.rmSync(path.join(hedef, g), { recursive: true, force: true });
    fs.cpSync(hazirlik, hedef, { recursive: true });
    return liste;
  } finally {
    fs.rmSync(hazirlik, { recursive: true, force: true });
  }
}

function git(hedef, ...a) { return execFileSync('git', ['-C', hedef, ...a], { encoding: 'utf8' }).trimEnd(); }
function depoHazirla(hedef) {
  if (!fs.existsSync(path.join(hedef, '.git'))) git(hedef, 'init', '-b', 'main');
  // Commit kimliği depoya özgü ve nötr: genel git ayarındaki ad/e-posta geçmişe girmesin
  git(hedef, 'config', 'user.name', 'Ofis katkıcıları');
  git(hedef, 'config', 'user.email', 'ofis-cekirdek@users.noreply.github.com');
  git(hedef, 'config', 'core.hooksPath', '.githooks');
  // Kanca taramada yasak sözcükleri bulabilsin diye Ofis'in yeri .git içine yazılır (depoya girmez)
  fs.writeFileSync(path.join(hedef, '.git', 'ofis-kaynak'), BURASI, 'utf8');
}

// --- Ana akış ------------------------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const yalnizTara = arg('--tara');
  if (yalnizTara) {
    const d = path.resolve(yalnizTara);
    let kaynak = null; try { kaynak = fs.readFileSync(path.join(d, '.git', 'ofis-kaynak'), 'utf8').trim(); } catch {}
    if (!kaynak && fs.existsSync(path.join(d, 'kisi.json'))) kaynak = d;
    process.exit(raporla(tara(d, kaynak)) ? 0 : 1);
  }
  const hedef = path.resolve(arg('--hedef') ?? varsayilanHedef());
  let zorla = false;
  for (let i = 2; i < process.argv.length; i++) {
    if (['--hedef', '--commit', '--tara'].includes(process.argv[i])) i++;
    else if (process.argv[i] === '--zorla') zorla = true;
  }
  const liste = kopyala(hedef, zorla);
  if (!liste) process.exit(1);
  console.log(`${liste.length} dosya kopyalandı → ${hedef}`);
  depoHazirla(hedef);
  const mesaj = arg('--commit');
  if (mesaj) {
    git(hedef, 'add', '-A');
    if (!git(hedef, 'status', '--porcelain')) { console.log('Değişiklik yok; commit yapılmadı.'); process.exit(0); }
    execFileSync('git', ['-C', hedef, 'commit', '-q', '-m', mesaj], { stdio: 'inherit' });
    console.log('Commit yapıldı:', git(hedef, 'log', '-1', '--format=%h %s'));
  }
}
