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
//   node araclar/cekirdege-aktar.mjs --tara <klasör>     → çalışma klasörünü tara
//   node araclar/cekirdege-aktar.mjs --indeks <depo>     → commit'e girecek içeriği tara (pre-commit kancası)
//
// Yasak sözcükler depoya YAZILMAZ: her çalışmada Ofis'teki kisi.json (ad, hitap, tarama.yasak) ve odalar.json
// (oda ve kat adları), yayın başlıkları ve bu bilgisayarın kullanıcı adından üretilir.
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
// Görseller (SVG hariç) ve arayüzün vendor içeriği atlanır; dosya adları yine taranır.
const ICERIK_TARANMAZ = p => /\.(ico|icns|png|jpe?g|gif|webp)$/i.test(p) || p.startsWith('arayuz/vendor/');

// --- Yasak sözcükler ve kalıplar ------------------------------------------------------------------------
const katla = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').toLowerCase().replace(/[\p{Pd}\p{Zs}\s_.]+/gu, ' ');
const jsonOku = d => { try { return JSON.parse(fs.readFileSync(d, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const kisiOku = kaynak => kaynak ? jsonOku(path.join(kaynak, 'kisi.json')) : null;
const kisiGecerli = kisi => kisi && typeof kisi === 'object' && !Array.isArray(kisi);
const BIB_UYARISI = 'Uyarı: Bib dosyası okunamadı veya ayrıştırılamadı.';

async function yasakListesi(kaynak, kisi = kisiOku(kaynak)) {
  const odalar = kaynak ? jsonOku(path.join(kaynak, 'odalar.json')) : null;
  const tarama = kisi?.tarama;
  const serbest = new Set((Array.isArray(tarama?.serbest) ? tarama.serbest : []).map(x => katla(String(x)).trim()));
  const yasak = Array.isArray(tarama?.yasak) ? tarama.yasak : [];
  const s = new Set();
  const ekle = (x, enAz = 3) => {
    const n = katla(String(x ?? '')).trim();
    if (n.length < enAz || serbest.has(n)) return;
    s.add(n);
    const bitisik = n.replace(/ /g, '');
    if (bitisik !== n && !serbest.has(bitisik)) s.add(bitisik);
  };
  for (const x of [kisi?.ad, kisi?.hitap, ...yasak]) if (x) ekle(x);
  const kullanici = os.userInfo().username; if (kullanici) ekle(kullanici);
  for (const o of odalar?.odalar ?? []) {
    for (const ad of [o.ad, o.kisaAd]) {
      if (!ad) continue;
      ekle(ad);
      for (const p of String(ad).split(/\s*[·,()]\s*/)) ekle(p);
    }
  }
  for (const k of Object.values(odalar?.katlar ?? {})) ekle(k);
  const { bib, site } = kisi?.yollar ?? {};
  const bibYolu = typeof bib === 'string' ? bib.trim() : '';
  const siteYolu = typeof site === 'string' ? site.trim() : '';
  if (kaynak && (bibYolu || siteYolu)) {
    try {
      const dosya = path.resolve(kaynak, bibYolu || path.join(siteYolu, 'yayinlar.bib'));
      // Ayrıştırıcı ayraçları kaldırmadan LaTeX komutlarını ayıkla.
      const metin = fs.readFileSync(dosya, 'utf8')
        .replace(/\\(?:["'`^~=.]|[uvHckbdtr](?![A-Za-z]))[ \t]*/g, '')
        .replace(/\\([ij])(?![A-Za-z])/g, '$1')
        .replace(/\\[A-Za-z]+/g, '');
      const { bibAyristir } = await import('../kitaplik.mjs');
      // Ayrıştırıcının bozuk kayıt uyarısı kişisel kayıt anahtarını içerebilir.
      const hataYaz = console.error;
      let yayinlar, bozuk = false;
      try { console.error = () => { bozuk = true; }; yayinlar = bibAyristir(metin); }
      finally { console.error = hataYaz; }
      const kayitlar = Object.values(yayinlar);
      if (!kayitlar.length && metin.replace(/^[ \t]*%.*$/gm, '').trim()) bozuk = true;
      for (const { title } of kayitlar) {
        if (!title) continue;
        ekle(title, 1);
        ekle(title.split(/:|\s+-\s+/, 1)[0], 8);
      }
      if (bozuk) console.error(BIB_UYARISI);
    } catch { console.error(BIB_UYARISI); }
  }
  const kitaplik = kaynak ? jsonOku(path.join(kaynak, 'kitaplik.json')) : null;
  for (const yayin of Object.values(kitaplik?.yayinlar ?? {})) ekle(yayin?.kisaAd, 8);

  const adres = tarama?.depoAdresi;
  const depoAdresi = typeof adres === 'string' && adres.trim()
    ? new RegExp(`(?<![\\p{L}\\p{N}_.-])${adres.trim().replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')}(?:\\.git)?/?(?=$|[\\s)>\\]"'\x60*]|[.,:;!?](?=\\s|$))`, 'gu')
    : null;
  return { sozcukler: [...s].sort((a, b) => b.length - a.length), depoAdresi, kisiVar: !!kisi, odalarVar: !!odalar };
}

// MIT lisansının telif satırında sahibin adı bilerek yazılıdır. Ad başka hiçbir dosyada geçmemeli.
const TELIF_ISTISNASI = { yol: 'LICENSE', kalip: /^Copyright \(c\) \d{4} \S.*$/ };

// Herkeste aynı olan Windows kimlikleri (kişisel değil): FOLDERID_System (PowerShell bildirimi bununla gösterilir)
const GENEL_GUID = new Set(["1ac14e77-02e7-4e5d-b744-2eb1ae5198b7"]);
const ornekDeger = s => /^(?:<[^<>]*>|[x0_-]+|(?:example|örnek|ornek|placeholder|dummy|sample|test)[0-9x_-]*)$|your|xxx|changeme/i.test(s);
const ornekAnahtar = ([, deger]) => ornekDeger(deger);
function telefonSerbest([telefon]) {
  const haneler = telefon.replace(/\D/g, '');
  if (!telefon.startsWith('+')) return /^0+$/.test(haneler);
  return /^[1-9]\d{0,2}0{7,}$/.test(haneler);
}
const KALIPLAR = [
  ['e-posta', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ([m]) => /@(example\.(com|org)|ornek\.(com|org)|users\.noreply\.github\.com)$/i.test(m) || /^noreply@anthropic\.com$/i.test(m)],
  ['kullanıcı yolu', /\/Users\/[^/\s'"`]+|[A-Za-z]:\\Users\\[^\\\s'"`]+/g, ([m]) => /\/Users\/(kisi|kullanici|<[^>]*>)$|\\Users\\(kisi|kullanici)$/i.test(m)],
  ['OneDrive hesabı', /OneDrive( - |-)[^\\/\s'"`…<]{2,}/g, ([m]) => /OneDrive( - |-)(Kurum|KurumAd|Personal|<)/i.test(m) || /OneDrive-…/.test(m)],
  ['oturum/oda kimliği', /\b(local_|cg-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ([m]) => /^(local_|cg-)?0{8}-0{4}-0{4}-0{4}-/i.test(m) || GENEL_GUID.has(m.toLowerCase())],
  ['telefon', /(?<![\p{L}\p{N}_+.-])(?:\+90(?:[ \t.()-]*\d){10}|\+(?!90)[1-9](?:[ \t.()-]*\d){7,14}|(?:0[ \t.-]*(?:\(\d{3}\)|\d{3})|\(0[ \t.-]*\d{3}\))[ \t.-]*\d{3}[ \t.-]*\d{2}[ \t.-]*\d{2})(?![\p{L}\p{N}_]|[.-]\d)/gu, telefonSerbest],
  ['OpenAI/Anthropic anahtarı', /\bsk-([A-Za-z0-9_-]{20,})/g, ([, d]) => ornekDeger(d.replace(/^(?:ant-(?:(?:api|admin)\d+-)?|proj-|svcacct-)/, ''))],
  ['GitHub tokenı', /\b(?:gh[pousr]_|github_pat_)([A-Za-z0-9_]{20,})\b/g, ornekAnahtar],
  ['AWS anahtarı', /\bAKIA([A-Z0-9]{16})\b/g, ([, d]) => ornekDeger(d) || d === 'IOSFODNN7EXAMPLE'],
  ['Google anahtarı', /\bAIza([A-Za-z0-9_-]{35})(?![\w-])/g, ornekAnahtar],
  ['Slack tokenı', /\bxox[abposr]-([A-Za-z0-9_-]{10,})/g, ornekAnahtar],
  ['özel anahtar', /-----BEGIN (?:([\p{L}0-9 -]+) )?PRIVATE KEY-----/gu, ([, d]) => !!d && ornekDeger(d)],
  ['gizli alan', /(?<![\p{L}\p{N}_])(["']?)(?:api_key|apikey|token|secret|password|parola|şifre)\1\s*[:=]\s*(["'\x60])(?<deger>(?:(?!\2)\S){16,})\2/giu, m => ornekDeger(m.groups.deger)],
  ['gizli alan', /^[ \t]*(?:export[ \t]+)?(?=[A-Z0-9_]*(?:API_KEY|APIKEY|TOKEN|SECRET|PASSWORD))[A-Z_][A-Z0-9_]*[ \t]*=[ \t]*(?<deger>[^\s"'\x60]{16,})(?=\s|$)/g, m => ornekDeger(m.groups.deger)],
];

function dosyalar(kok, nodeModulleriniAtla = false) {
  const sonuc = [];
  (function gez(d) {
    for (const g of fs.readdirSync(d, { withFileTypes: true })) {
      if (g.name === '.git' || (nodeModulleriniAtla && g.name === 'node_modules')) continue;
      const tam = path.join(d, g.name);
      if (g.isDirectory()) gez(tam); else sonuc.push(path.relative(kok, tam).split(path.sep).join('/'));
    }
  })(kok);
  return sonuc.sort();
}

export async function tara(kok, kaynak) {
  return klasoruTara(kok, await yasakListesi(kaynak));
}

function klasoruTara(kok, { sozcukler, depoAdresi, kisiVar, odalarVar }) {
  const bulgular = [];
  const sozcukAra = (metin, yer) => {
    const n = katla(metin);
    for (const w of sozcukler) {
      let i = n.indexOf(w);
      while (i >= 0) {
        // Kısa sözcükleri komşu harfler sınırlar; rakamlar engellemez.
        const once = n.slice(Math.max(0, i - 2), i), sonra = n.slice(i + w.length, i + w.length + 2);
        if (w.length > 4 || (!/\p{L}$/u.test(once) && !/^\p{L}/u.test(sonra))) { bulgular.push({ yer, tur: 'yasak sözcük', eslesen: w }); break; }
        i = n.indexOf(w, i + 1);
      }
    }
  };
  const kalipAra = (metin, yer) => {
    const n = metin.normalize('NFC');
    for (const [tur, re, serbest] of KALIPLAR) {
      for (const m of n.matchAll(re)) if (!serbest(m)) bulgular.push({ yer, tur, eslesen: m.groups?.deger ?? m[0] });
    }
  };
  for (const p of dosyalar(kok)) {
    const adYeri = `${p} (dosya adı)`;
    sozcukAra(p, adYeri);
    kalipAra(p, adYeri);
    if (ICERIK_TARANMAZ(p)) continue;
    const dosya = path.join(kok, p);
    const icerik = fs.lstatSync(dosya).isSymbolicLink() ? fs.readlinkSync(dosya, 'utf8') : fs.readFileSync(dosya, 'utf8');
    const satirlar = icerik.split(/\r?\n/);
    const muafSatir = p === TELIF_ISTISNASI.yol
      ? satirlar.findIndex(satir => TELIF_ISTISNASI.kalip.test(satir))
      : -1;
    satirlar.forEach((satir, i) => {
      const yer = `${p}:${i + 1}`;
      if (i !== muafSatir) sozcukAra(depoAdresi ? satir.replace(depoAdresi, '\0') : satir, yer);
      kalipAra(satir, yer);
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
  const n = path.resolve(p).toLowerCase();
  return /onedrive/.test(n) || /[\\/]library[\\/]cloudstorage[\\/]/.test(n);
}
function geciciKokYolu() {
  const kok = os.tmpdir(), gercek = fs.realpathSync(kok);
  if (onedriveIcinde(kok) || onedriveIcinde(gercek)) throw new Error('Hazırlık klasörü OneDrive dışında olmalı.');
  return gercek;
}
function izinlileriKopyala(hazirlik) {
  const liste = [];
  const kopya = (kaynak, goreli) => { const h = path.join(hazirlik, goreli); fs.mkdirSync(path.dirname(h), { recursive: true }); fs.copyFileSync(kaynak, h); liste.push(goreli); };
  for (const g of IZIN) {
    const k = path.join(BURASI, g);
    if (g.endsWith('/')) { for (const p of dosyalar(k, true)) kopya(path.join(k, p), path.join(g, p)); continue; }
    if (!fs.existsSync(k)) { console.error(`Uyarı: izin listesindeki ${g} yok, atlandı.`); continue; }
    kopya(k, g);
  }
  const ck = path.join(BURASI, CEKIRDEK);
  if (fs.existsSync(ck)) for (const p of dosyalar(ck, true)) kopya(path.join(ck, p), p);
  return liste;
}

async function kopyala(hedef, zorla) {
  if (onedriveIcinde(hedef)) throw new Error(`Hedef OneDrive içinde (${hedef}). Depo OneDrive dışında olmalı.`);
  if (!zorla && fs.existsSync(hedef)) {
    if (fs.existsSync(path.join(hedef, '.git'))) {
      const durum = git(hedef, '--no-optional-locks', 'status', '--porcelain');
      if (durum) {
        console.error(durum);
        console.error('depoda kaydedilmemiş değişiklik var; önce commit edin ya da --zorla verin');
        return null;
      }
    } else if (!fs.statSync(hedef).isDirectory() || fs.readdirSync(hedef).length) {
      console.error('hedef bir git deposu değil ve boş değil; içeriği silinirdi');
      return null;
    }
  }
  const kisi = kisiOku(BURASI);
  if (!kisiGecerli(kisi)) {
    console.error('Hata: Ofis klasöründeki kisi.json okunamadı veya geçersiz.');
    return null;
  }

  const gercekGeciciKok = geciciKokYolu();
  if (fs.existsSync(hedef)) {
    const goreli = path.relative(fs.realpathSync(hedef), gercekGeciciKok);
    if (!goreli || (!path.isAbsolute(goreli) && goreli !== '..' && !goreli.startsWith(`..${path.sep}`))) {
      throw new Error('Hazırlık klasörü hedefin dışında olmalı.');
    }
  }

  const hazirlik = fs.mkdtempSync(path.join(gercekGeciciKok, 'ofis-cekirdek-'));
  try {
    const liste = izinlileriKopyala(hazirlik);
    if (!raporla(klasoruTara(hazirlik, await yasakListesi(BURASI, kisi)))) return null;

    // İzin listesinden çıkan dosyaları da kaldır, .git dizinini koru.
    fs.mkdirSync(hedef, { recursive: true });
    for (const g of fs.readdirSync(hedef)) if (g !== '.git') fs.rmSync(path.join(hedef, g), { recursive: true, force: true });
    fs.cpSync(hazirlik, hedef, { recursive: true });
    return liste;
  } finally {
    fs.rmSync(hazirlik, { recursive: true, force: true });
  }
}

function gitHam(hedef, ...a) { return execFileSync('git', ['-C', hedef, ...a], { maxBuffer: 128 * 1024 * 1024 }); }
function git(hedef, ...a) { return gitHam(hedef, ...a).toString('utf8').trimEnd(); }
async function indeksTara(depo, kaynak) {
  const kisi = kisiOku(kaynak);
  const kisiVar = kisiGecerli(kisi);
  if (!kisiVar) {
    const ileti = 'Tarama kaynağı yok veya kisi.json okunamadı. .git/ofis-kaynak dosyasına Ofis klasörünüzün tam yolunu yazın.';
    if (process.env.OFIS_TARAMA_KISISIZ !== '1') {
      console.error(`Hata: ${ileti}`);
      return null;
    }
    console.error(`Uyarı: ${ileti} Genel kalıplarla devam ediliyor.`);
  }

  const hazirlik = fs.mkdtempSync(path.join(geciciKokYolu(), 'ofis-indeks-'));
  try {
    // Blob baytlarını dönüşümsüz yaz; sembolik bağın blob'u hedef yoludur.
    for (const girdi of git(depo, 'ls-files', '-s', '-z').split('\0').slice(0, -1)) {
      const baslik = /^(\d+) ([0-9a-f]+) ([0-3])\t/.exec(girdi);
      if (!baslik || baslik[3] !== '0') throw new Error('Git indeksinde geçersiz veya birleştirilmemiş giriş var.');
      const [, mod, sha] = baslik;
      if (mod === '160000') continue;
      const dosya = path.join(hazirlik, girdi.slice(baslik[0].length));
      let icerik;
      try { icerik = gitHam(depo, 'cat-file', 'blob', sha); }
      catch { throw new Error('Git indeksindeki blob okunamadı.'); }
      fs.mkdirSync(path.dirname(dosya), { recursive: true });
      fs.writeFileSync(dosya, icerik, { flag: 'wx' });
    }
    const liste = kisiVar ? await yasakListesi(kaynak, kisi) : { sozcukler: [], depoAdresi: null, kisiVar: false, odalarVar: false };
    return klasoruTara(hazirlik, liste);
  } finally {
    fs.rmSync(hazirlik, { recursive: true, force: true });
  }
}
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
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const indeks = process.argv.includes('--indeks');
  const taranacak = arg(indeks ? '--indeks' : '--tara');
  if (indeks && (!taranacak || taranacak.startsWith('--'))) {
    console.error('Kullanım: node araclar/cekirdege-aktar.mjs --indeks <depo>');
    process.exit(1);
  }
  if (taranacak) {
    const d = path.resolve(taranacak);
    let kaynak = null; try { kaynak = fs.readFileSync(path.join(d, '.git', 'ofis-kaynak'), 'utf8').trim(); } catch {}
    if (!indeks && !kaynak && fs.existsSync(path.join(d, 'kisi.json'))) kaynak = d;
    const sonuc = indeks ? await indeksTara(d, kaynak) : await tara(d, kaynak);
    process.exit(sonuc && raporla(sonuc) ? 0 : 1);
  }
  const hedef = path.resolve(arg('--hedef') ?? varsayilanHedef());
  let zorla = false;
  for (let i = 2; i < process.argv.length; i++) {
    if (['--hedef', '--commit', '--tara'].includes(process.argv[i])) i++;
    else if (process.argv[i] === '--zorla') zorla = true;
  }
  const liste = await kopyala(hedef, zorla);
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
