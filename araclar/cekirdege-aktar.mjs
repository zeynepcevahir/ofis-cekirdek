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
//   node araclar/cekirdege-aktar.mjs --yalniz <yol…>     → yalnız bu dosyaları (depodaki yollarıyla) aktar; öbürlerine dokunma
//   node araclar/cekirdege-aktar.mjs --tara <klasör>     → çalışma klasörünü tara
//   node araclar/cekirdege-aktar.mjs --indeks <depo>     → commit'e girecek içeriği tara (pre-commit kancası)
//   node araclar/cekirdege-aktar.mjs --ileti <depo> <dosya> → commit iletisini tara (commit-msg kancası)
//   node araclar/cekirdege-aktar.mjs --ci <depo> [--aralik <a..b>] → CI: HEAD ağacı, eklenen satırlar, iletiler, yazarlar
//                                                         (kişisel liste yok; yalnız genel kalıplar)
//
// Yasak sözcükler depoya YAZILMAZ: her çalışmada Ofis'teki kisi.json (ad, hitap, tarama.yasak) ve odalar.json
// (oda ve kat adları), yayın başlıkları ve bu bilgisayarın kullanıcı adından üretilir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BURASI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = ad => { const i = process.argv.indexOf(ad); return i > 0 ? process.argv[i + 1] : undefined; };

// --- İzin listesi (Ofis'e göre; klasör sonu "/" ise içi bütünüyle) ---------------------------------------
const IZIN = [
  'sunucu.mjs', 'topla.mjs', 'devir.mjs', 'bellek.mjs', 'kitaplik.mjs', 'makine.mjs', 'vekil.mjs', 'kisi.mjs',
  'Ofis.cmd', '.claude/launch.json',
  'arayuz/index.html', 'arayuz/yardim.css', 'arayuz/ofis.js', 'arayuz/ofis3b.js', 'arayuz/agac.js', 'arayuz/kitaplik.js', 'arayuz/ofis.css', 'arayuz/ofis.ico',
  'arayuz/vendor/',
  'telefon/index.html',
  'araclar/cekirdege-aktar.mjs', 'araclar/devir-testi.mjs', 'araclar/aktarim-testi.mjs', 'araclar/kitaplik-testi.mjs', 'araclar/arayuz-testi.mjs', 'araclar/eslemeyi-uret.mjs', 'araclar/durum-sablonlari.mjs',
  'araclar/telefon-verisi.mjs', 'araclar/telefon-sina.mjs', 'araclar/proje-agaci-svg.mjs', 'araclar/vekil-onerisi.mjs',
  'araclar/vekil-talimati.md', 'araclar/bildirim.ps1', 'araclar/claude-one-getir.ps1', 'araclar/arka-planda-baslat.vbs',
  'araclar/mac-dock-ofis.sh', 'araclar/ofis.icns',
];
const CEKIRDEK = 'cekirdek/'; // yalnız depoya giden dosyalar (README, KURULUM, örnekler…); depo köküne kopyalanır
// Görseller (SVG hariç) ve arayüzün vendor içeriği atlanır; dosya adları yine taranır.
const ICERIK_TARANMAZ = p => /\.(ico|icns|png|jpe?g|gif|webp)$/i.test(p) || p.startsWith('arayuz/vendor/');

// --- Yasak sözcükler ve kalıplar ------------------------------------------------------------------------
// Sıfır genişlikli ve biçim karakterleri (U+200B, U+00AD, U+FEFF …) sözcüğü bölüp taramayı atlatmasın.
const GORUNMEZ = /\p{Cf}/gu;
// NFKD tam genişlikli harfleri ve bağlı harfleri de sadeleştirir.
const katla = s => s.replace(GORUNMEZ, '').normalize('NFKD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').toLowerCase().replace(/[\p{Pd}\p{Zs}\s_.]+/gu, ' ');
const jsonOku = d => { try { return JSON.parse(fs.readFileSync(d, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const kisiOku = kaynak => kaynak ? jsonOku(path.join(kaynak, 'kisi.json')) : null;
const kisiGecerli = kisi => kisi && typeof kisi === 'object' && !Array.isArray(kisi);
// JSON/JS/HTML kaçışlarını çöz: "C:\\Users\\ad", "\/home\/ad", "\u0040", "&#64;" gibi yazımlar da yakalansın.
const VARLIKLAR = { commat: '@', period: '.', sol: '/', bsol: '\\', shy: '', nbsp: ' ', zwsp: '', amp: '&' };
const kacisCoz = s => s.replace(/%(40|2[eEfF]|5[cC])/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&([a-z]+);/gi, (m, ad) => VARLIKLAR[ad.toLowerCase()] ?? m)
  .replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|&#x([0-9a-fA-F]{1,6});|&#(\d{1,7});|\\([\\/"'`])/g,
  (m, a, b, c, d, e, f) => {
    if (f) return f;
    const n = e ? Number(e) : parseInt(a ?? b ?? c ?? d, 16);
    return n <= 0x10FFFF ? String.fromCodePoint(n) : m;
  });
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
  // Yollardan çıkan kullanıcı adları kısa ve parçalı olabilir ("ab-cd"): yalnız sözcük sınırında aranır.
  const sinirli = new Set();
  const ekleSinirli = x => {
    const n = katla(String(x ?? '')).trim();
    if (GENEL_KULLANICI.test(n)) return;
    for (const w of new Set([n, n.replace(/ /g, '')])) if (w.length >= 3 && !serbest.has(w) && !s.has(w)) { s.add(w); sinirli.add(w); }
  };
  for (const x of [kisi?.ad, kisi?.hitap, ...yasak]) if (x) ekle(x);
  // CI'daki "runner" gibi genel hesap adları yasak sayılmaz.
  const kullanici = os.userInfo().username; if (kullanici && !GENEL_KULLANICI.test(kullanici)) ekle(kullanici);
  for (const o of odalar?.odalar ?? []) {
    for (const ad of [o.ad, o.kisaAd]) {
      if (!ad) continue;
      ekle(ad);
      for (const p of String(ad).split(/\s*[·,()]\s*/)) ekle(p);
    }
  }
  for (const k of Object.values(odalar?.katlar ?? {})) ekle(k);
  // Oda klasörlerinin yollarından kullanıcı ve OneDrive hesap adları (öbür bilgisayarınkiler de).
  for (const o of odalar?.odalar ?? []) {
    for (const k of Array.isArray(o?.klasorler) ? o.klasorler : []) {
      for (const m of String(k).matchAll(/[\\/](?:Users|home)[\\/]([^\\/]+)/gi)) ekleSinirli(m[1]);
      for (const m of String(k).matchAll(/OneDrive(?: - |-)([^\\/]+)/g)) if (!/^(personal|kisisel|kişisel)$/i.test(m[1].trim())) ekle(m[1]);
    }
  }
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

  // Deponun kendi adresi (ve CI rozeti için yalnız /actions/workflows/<ad>.yml yolları) sözcük taramasından muaf.
  const adres = tarama?.depoAdresi;
  const depoAdresi = typeof adres === 'string' && adres.trim()
    ? new RegExp(`(?<![\\p{L}\\p{N}_.-])${adres.trim().replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')}(?:\\.git)?(?:/actions(?:/workflows/[\\w.-]+\\.ya?ml(?:/badge\\.svg)?)?)?/?(?=$|[\\s)>\\]"'\x60*]|[.,:;!?](?=\\s|$))`, 'gu')
    : null;
  return { sozcukler: [...s].sort((a, b) => b.length - a.length), sinirli, depoAdresi, kisiVar: !!kisi, odalarVar: !!odalar };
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
// Herkeste bulunan ya da örnek kullanıcı klasörleri
const GENEL_KULLANICI = /^(kisi|kullanici|user|users|ad|shared|public|default|default user|all users|administrator|admin|runner|runneradmin)$/i;
const AC = String.raw`\s*[\[({<]\s*`, KAP = String.raw`\s*[\])}>]\s*`;
const KALIPLAR = [
  ['e-posta', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ([m]) => /@(example\.(com|org)|ornek\.(com|org)|users\.noreply\.github\.com)$/i.test(m) || /^noreply@anthropic\.com$/i.test(m)],
  // "ad [at] example [dot] com", "ad(at)example.com", "ad at example dot com" (son parça 2-3 harfli alan uzantısı olmalı).
  ['e-posta (gizlenmiş)', new RegExp(String.raw`[\w.%+-]+${AC}(?:at|@)${KAP}[\w-]+(?:(?:${AC}(?:dot|nokta)${KAP}|\.)[\w-]+)+`
    + String.raw`|\b[\w.%+-]+\s+at\s+[\w-]+(?:\s+dot\s+[\w-]+)*\s+dot\s+[A-Za-z]{2,3}\b`, 'gi'),
    ([m]) => /example|ornek|örnek|invalid|noreply/i.test(m.split(/@|\bat\b/i).pop())],
  // Ad, düzenli ifade ve biçim işaretlerinde biter: "(/Users/ad)" yakalanır, "\/Users\/[^/]+" gibi kaynak kod yakalanmaz.
  // Unix yolu yolun başında olmalı: "/api/users/1" ya da "site.com/home/x" gibi adresler yol sayılmaz.
  ['kullanıcı yolu', /(?<![\w.~%-])\/(?:Users|users|home)\/[^/\\\s'"`()[\]{}*+?|$^<>,;:]+/g, ([m]) => GENEL_KULLANICI.test(m.replace(/^.*[\\/]/, ''))],
  ['kullanıcı yolu', /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s'"`()[\]{}*+?|$^<>,;:]+/gi, ([m]) => GENEL_KULLANICI.test(m.replace(/^.*[\\/]/, ''))],
  ['OneDrive hesabı', /OneDrive( - |-)[^\\/\s'"`…<]{2,}/g, ([m]) => /OneDrive( - |-)(Kurum|KurumAd|Personal|<|…|\.\.\.)/i.test(m)],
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

// Bir metni (satır ya da dosya adı) yasak sözcüklere ve kalıplara karşı tarar; bulguları biriktirir.
function tarayici({ sozcukler, sinirli = new Set(), depoAdresi }) {
  const bulgular = [];
  const sozcukAra = (metin, yer, ekle) => {
    const n = katla(metin);
    for (const w of sozcukler) {
      let i = n.indexOf(w);
      while (i >= 0) {
        // Kısa sözcükleri komşu harfler sınırlar; rakamlar engellemez.
        const once = n.slice(Math.max(0, i - 2), i), sonra = n.slice(i + w.length, i + w.length + 2);
        if ((w.length > 4 && !sinirli.has(w)) || (!/\p{L}$/u.test(once) && !/^\p{L}/u.test(sonra))) { ekle({ yer, tur: 'yasak sözcük', eslesen: w }); break; }
        i = n.indexOf(w, i + 1);
      }
    }
  };
  const kalipAra = (metin, yer, ekle) => {
    const n = metin.replace(GORUNMEZ, '').normalize('NFKC');
    for (const [tur, re, serbest] of KALIPLAR) {
      for (const m of n.matchAll(re)) if (!serbest(m)) ekle({ yer, tur, eslesen: m.groups?.deger ?? m[0] });
    }
  };
  // Metin önce olduğu gibi, sonra kaçışları çözülmüş hâliyle taranır; ikinci geçiş yalnız yeni bulguları ekler.
  const ara = (metin, yer, sozcukMuaf = false) => {
    const ilk = [], anahtar = b => `${b.tur}\0${b.eslesen}`;
    const gec = (m, ekle) => {
      if (!sozcukMuaf) sozcukAra(depoAdresi ? m.replace(depoAdresi, '\0') : m, yer, ekle);
      kalipAra(m, yer, ekle);
    };
    gec(metin, b => { ilk.push(b); bulgular.push(b); });
    const cozuk = kacisCoz(metin);
    if (cozuk !== metin) {
      const gorulen = new Set(ilk.map(anahtar));
      gec(cozuk, b => { if (!gorulen.has(anahtar(b))) { gorulen.add(anahtar(b)); bulgular.push(b); } });
    }
  };
  return { bulgular, ara };
}

function klasoruTara(kok, liste) {
  const { sozcukler, kisiVar, odalarVar } = liste;
  const { bulgular, ara } = tarayici(liste);
  for (const p of dosyalar(kok)) {
    ara(p, `${p} (dosya adı)`);
    if (ICERIK_TARANMAZ(p)) continue;
    const dosya = path.join(kok, p);
    const icerik = fs.lstatSync(dosya).isSymbolicLink() ? fs.readlinkSync(dosya, 'utf8') : fs.readFileSync(dosya, 'utf8');
    const satirlar = icerik.split(/\r?\n/);
    const muafSatir = p === TELIF_ISTISNASI.yol
      ? satirlar.findIndex(satir => TELIF_ISTISNASI.kalip.test(satir))
      : -1;
    satirlar.forEach((satir, i) => ara(satir, `${p}:${i + 1}`, i === muafSatir));
  }
  return { bulgular, sozcukSayisi: sozcukler.length, kisiVar, odalarVar };
}

function raporla(r) {
  console.log(`Tarama: ${r.sozcukSayisi} yasak sözcük${r.kisiVar ? '' : ' (kisi.json bulunamadı!)'}${r.odalarVar ? '' : ' (odalar.json bulunamadı!)'} + ${KALIPLAR.length} kalıp.`);
  if (!r.bulgular.length) { console.log('Tarama temiz: kişisel bilgi bulunmadı.'); return true; }
  // Eşleşen metnin kendisi de gizli olabilir: yalnız ilk iki harfi gösterilir. Adı bulgu veren dosyanın adı
  // (CI günlüğü açıktır) hiçbir satırda yazılmaz.
  const gizliAdlar = [...new Set(r.bulgular.map(b => /^(?:commit \w+: )?([\s\S]+) \(dosya adı\)$/.exec(b.yer)?.[1]).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const maskele = yer => gizliAdlar.reduce((y, ad, i) => y.split(ad).join(`<adı gizli dosya ${i + 1}>`), yer);
  for (const b of r.bulgular) console.log(`  KİŞİSEL? ${maskele(b.yer)} · ${b.tur} · "${b.eslesen.slice(0, 2)}…" (${b.eslesen.length} harf)`);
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
    if (!fs.existsSync(k)) { console.error(`Uyarı: izin listesindeki ${g} yok, atlandı.`); continue; }
    if (g.endsWith('/')) { for (const p of dosyalar(k, true)) kopya(path.join(k, p), path.join(g, p)); continue; }
    kopya(k, g);
  }
  const ck = path.join(BURASI, CEKIRDEK);
  if (fs.existsSync(ck)) for (const p of dosyalar(ck, true)) kopya(path.join(ck, p), p);
  return liste;
}

// Hedefte bunlardan biri varsa orası bir Ofis klasörüdür; aktarım (--zorla ile de) onları silmez.
const KISISEL_IZLER = ['kisi.json', 'odalar.json', 'kitaplik.json', 'docentlik.json', 'ayarlar.json', 'durum', 'gelen', 'veri', 'agac', 'paylasim', 'notlar'];
const ZARARSIZ = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)\/?$/i;
// Var olmayan yolun da gerçek yolu: var olan en yakın üst klasörün gerçek yolu + kalan parçalar.
function gercekYol(p) {
  let d = path.resolve(p); const ek = [];
  while (!fs.existsSync(d)) { const u = path.dirname(d); if (u === d) break; ek.unshift(path.basename(d)); d = u; }
  const y = path.join(fs.realpathSync.native(d), ...ek);
  return process.platform === 'linux' ? y : y.toLowerCase();
}
const icinde = (ust, alt) => { const g = path.relative(ust, alt); return !g || (g !== '..' && !g.startsWith(`..${path.sep}`) && !path.isAbsolute(g)); };

async function kopyala(hedef, zorla, yalniz = null) {
  const gHedef = gercekYol(hedef), gKaynak = gercekYol(BURASI);
  if (icinde(gHedef, gKaynak) || icinde(gKaynak, gHedef)) {
    console.error('hedef Ofis klasörünün kendisi ya da onunla iç içe; aktarım kişisel verileri silerdi. Hedef olarak ayrı bir depo klasörü verin.');
    return null;
  }
  if (fs.existsSync(hedef) && fs.statSync(hedef).isDirectory()) {
    const izler = KISISEL_IZLER.filter(ad => fs.existsSync(path.join(hedef, ad)));
    if (izler.length) {
      console.error(`hedefte kişisel veri var (${izler.join(', ')}); aktarım bunları silerdi. Hedef olarak yalnız depo klasörünü verin.`);
      return null;
    }
  }
  try { if (fs.lstatSync(path.join(hedef, '.git')).isSymbolicLink()) { console.error('hedef/.git sembolik bağ; aktarım başka bir depoyu değiştirebilirdi, durdu'); return null; } } catch {}
  if (onedriveIcinde(hedef)) throw new Error(`Hedef OneDrive içinde (${hedef}). Depo OneDrive dışında olmalı.`);
  if (fs.existsSync(hedef) && !fs.existsSync(path.join(hedef, '.git'))) {
    const icerik = fs.statSync(hedef).isDirectory() ? fs.readdirSync(hedef, { withFileTypes: true }) : null;
    // Git'siz dolu bir klasör --zorla ile de silinmez.
    if (!icerik || icerik.length) {
      console.error('hedef bir git deposu değil ve boş değil; içeriği silinirdi');
      return null;
    }
  }
  if (!zorla && fs.existsSync(hedef)) {
    if (fs.existsSync(path.join(hedef, '.git'))) {
      // .gitignore'daki dosyalar da silinirdi: onları da say (yalnız işletim sisteminin ıvır zıvırı hariç).
      const durum = git(hedef, '--no-optional-locks', 'status', '--porcelain', '-z', '--ignored=matching', '--untracked-files=all')
        .split('\0').filter(s => s && !ZARARSIZ.test(s.slice(3))).join('\n');
      if (durum) {
        console.error(durum);
        console.error('depoda kaydedilmemiş değişiklik ya da .gitignore ile gizlenen dosya var (aktarım bunları silerdi); önce commit edin, taşıyın ya da --zorla verin');
        return null;
      }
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
    let liste = izinlileriKopyala(hazirlik);
    if (yalniz) {
      // Yalnız istenen dosyalar kalır, taranır ve hedefte üzerine yazılır; Ofis'te süren başka işler gitmez.
      if (!fs.existsSync(path.join(hedef, '.git'))) { console.error('--yalniz yalnız var olan bir depoya aktarır'); return null; }
      if (fs.lstatSync(path.join(hedef, '.git')).isSymbolicLink() || fs.lstatSync(hedef).isSymbolicLink()) { console.error('hedef ya da hedef/.git sembolik bağ; aktarım durdu'); return null; }
      const goreliler = liste.map(p => p.split(path.sep).join('/'));
      const istenen = [...new Set(yalniz.map(y => y.replace(/\\/g, '/').replace(/^\.\//, '')))];
      const eksik = istenen.filter(y => !goreliler.includes(y));
      if (eksik.length) { console.error(`izin listesinde ya da Ofis'te yok: ${eksik.join(', ')}`); return null; }
      for (const p of dosyalar(hazirlik)) if (!istenen.includes(p)) fs.rmSync(path.join(hazirlik, p));
      if (!raporla(klasoruTara(hazirlik, await yasakListesi(BURASI, kisi)))) return null;
      // Sembolik bağ üzerinden depo dışına yazılmasın: yazmadan ÖNCE yolun her parçası denetlenir (var olan
      // hiçbir parça bağ olmamalı, ara parçalar klasör, son parça düz dosya). Dosya, üzerine yazılmaz: silinip
      // yeniden oluşturulur (sabit bağla depo dışındaki bir dosya değişmesin).
      for (const p of istenen) {
        const parcalar = p.split('/');
        let y = hedef, sorun = null;
        for (let i = 0; i < parcalar.length && !sorun; i++) {
          y = path.join(y, parcalar[i]);
          let d; try { d = fs.lstatSync(y); } catch { break; }
          if (d.isSymbolicLink()) sorun = 'sembolik bağ';
          else if (i < parcalar.length - 1 && !d.isDirectory()) sorun = 'klasör olmayan ara parça';
          else if (i === parcalar.length - 1 && !d.isFile()) sorun = 'düz dosya olmayan hedef';
        }
        if (sorun) { console.error(`${p}: hedefte ${sorun} var (sembolik bağ ya da depo dışı yol olabilir); aktarım durdu`); return null; }
      }
      for (const p of istenen) {
        const h = path.join(hedef, p);
        fs.mkdirSync(path.dirname(h), { recursive: true });
        // Önce yanına kopyala, sonra yerine taşı: kopyalama yarıda kalırsa eski dosya durur; taşıma bağı koparır.
        const gecici = `${h}.ofis-yeni-${process.pid}`;
        fs.copyFileSync(path.join(hazirlik, p), gecici);
        fs.renameSync(gecici, h);
      }
      return istenen;
    }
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
// Kanca taramaları için kaynak (Ofis klasörü) zorunlu. OFIS_TARAMA_KISISIZ=1 yalnız geçici klasördeki
// deneme depolarında (testler) geçer; gerçek bir depoda taramayı atlatmaz.
function kancaKisisi(depo, kaynak) {
  const kisi = kisiOku(kaynak);
  if (kisiGecerli(kisi)) return { kisi };
  const ileti = 'Tarama kaynağı yok veya kisi.json okunamadı. .git/ofis-kaynak dosyasına Ofis klasörünüzün tam yolunu yazın.';
  if (process.env.OFIS_TARAMA_KISISIZ === '1') {
    if (geciciDepoMu(depo)) { console.error(`Uyarı: ${ileti} Genel kalıplarla devam ediliyor.`); return { kisi: null }; }
    console.error('Hata: OFIS_TARAMA_KISISIZ yalnız geçici klasördeki deneme depolarında geçerlidir.');
  }
  console.error(`Hata: ${ileti}`);
  return null;
}
function geciciDepoMu(depo) {
  // Testler depolarını os.tmpdir()/ofis-*/ altında kurar. TMPDIR değiştirilebildiği için ad koşulu da aranır.
  try { const g = path.relative(gercekYol(os.tmpdir()), gercekYol(depo)); return icinde(gercekYol(os.tmpdir()), gercekYol(depo)) && /^ofis-/i.test(g.split(path.sep)[0]) && g.includes(path.sep); } catch { return false; }
}
const BOS_LISTE = { sozcukler: [], depoAdresi: null, kisiVar: false, odalarVar: false };

async function iletiTara(depo, metin, kaynak, makasKes = true) {
  const k = kancaKisisi(depo, kaynak);
  if (!k) return null;
  // "git commit -v" iletisinde makastan sonrası staged farktır (pre-commit kancası onu tarar). Yalnız ardından
  // gerçekten bir fark geliyorsa kesilir: "-m" ile yazılan sahte bir makas satırı taramayı atlatamaz.
  const makas = /^# -+ >8 -+\r?\n(?:#.*\r?\n)*diff --git /m.exec(metin);
  if (makasKes && makas) metin = metin.slice(0, makas.index);
  const liste = k.kisi ? await yasakListesi(kaynak, k.kisi) : BOS_LISTE;
  const { bulgular, ara } = tarayici(liste);
  metin.split(/\r?\n/).forEach((satir, i) => ara(satir, `commit iletisi:${i + 1}`));
  return { bulgular, sozcukSayisi: liste.sozcukler.length, kisiVar: liste.kisiVar, odalarVar: liste.odalarVar };
}

// Blob baytlarını dönüşümsüz yaz; sembolik bağın blob'u hedef yoludur, alt modül atlanır.
function blobYaz(depo, hazirlik, girdiler) {
  let cakisma = 0;
  for (const { mod, sha, yol } of girdiler) {
    if (mod === '160000') continue;
    // Büyük-küçük harf ayrımı yapmayan diskte "Not.md" ile "not.md" çakışırsa ikincisi ayrı klasöre yazılır.
    let dosya = path.join(hazirlik, yol);
    if (fs.existsSync(dosya)) dosya = path.join(hazirlik, `.ofis-cakisma-${++cakisma}`, yol);
    let icerik;
    try { icerik = gitHam(depo, 'cat-file', 'blob', sha); }
    catch { throw new Error('Git nesnesi okunamadı.'); }
    fs.mkdirSync(path.dirname(dosya), { recursive: true });
    fs.writeFileSync(dosya, icerik, { flag: 'wx' });
  }
}

async function indeksTara(depo, kaynak) {
  const k = kancaKisisi(depo, kaynak);
  if (!k) return null;
  const { kisi } = k, kisiVar = !!kisi;

  const hazirlik = fs.mkdtempSync(path.join(geciciKokYolu(), 'ofis-indeks-'));
  try {
    blobYaz(depo, hazirlik, git(depo, 'ls-files', '-s', '-z').split('\0').slice(0, -1).map(girdi => {
      const baslik = /^(\d+) ([0-9a-f]+) ([0-3])\t/.exec(girdi);
      if (!baslik || baslik[3] !== '0') throw new Error('Git indeksinde geçersiz veya birleştirilmemiş giriş var.');
      return { mod: baslik[1], sha: baslik[2], yol: girdi.slice(baslik[0].length) };
    }));
    const liste = kisiVar ? await yasakListesi(kaynak, kisi) : BOS_LISTE;
    return klasoruTara(hazirlik, liste);
  } finally {
    fs.rmSync(hazirlik, { recursive: true, force: true });
  }
}
// --- CI taraması ----------------------------------------------------------------------------------------
// CI'da kisi.json yoktur: yasak sözcükler aranmaz, genel kalıplar (e-posta, telefon, anahtar, kullanıcı yolu,
// kimlik …) aranır. Aralık verilmezse ya da bulunamazsa (yeni dal) bütün geçmiş taranır.
// Yazar ve commit'leyen e-postası GitHub noreply olmalı (aktarımın depoya yazdığı kimlik de öyledir).
const IZINLI_EPOSTA = /^(?:[^@\s]+@users\.noreply\.github\.com|noreply@github\.com)$/i;
function ciTara(depo, aralik) {
  // İki ucu da var olan commit olmalı; GitHub yeni dalda "önce" olarak 000… verir.
  const gecerli = a => { const m = /^([\w./~^@{}-]+)\.\.([\w./~^@{}-]+)$/.exec(a ?? ''); if (!m || /^0+$/.test(m[1])) return false;
    try { for (const uc of [m[1], m[2]]) git(depo, 'rev-parse', '--verify', '--quiet', `${uc}^{commit}`); return true; } catch { return false; } };
  const kapsam = gecerli(aralik) ? [aralik] : ['HEAD'];
  if (!gecerli(aralik)) console.log(`CI taraması: aralık ${aralik ? 'bulunamadı' : 'verilmedi'}; bütün geçmiş taranıyor.`);
  // Çalışma klasörü değil, commit edilmiş HEAD ağacı taranır.
  const hazirlik = fs.mkdtempSync(path.join(geciciKokYolu(), 'ofis-ci-'));
  let sonuc;
  try {
    blobYaz(depo, hazirlik, git(depo, 'ls-tree', '-r', '-z', '--full-tree', 'HEAD').split('\0').filter(Boolean).map(girdi => {
      const m = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(girdi);
      if (!m) throw new Error('Git ağacında geçersiz giriş var.');
      return { mod: m[1], sha: m[3], yol: m[4] };
    }));
    sonuc = klasoruTara(hazirlik, BOS_LISTE);
  } finally { fs.rmSync(hazirlik, { recursive: true, force: true }); }
  const { bulgular, ara } = tarayici(BOS_LISTE);
  // İletiler ve kimlikler
  const kayitlar = git(depo, 'log', '--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x1e', ...kapsam).split('\x1e').map(s => s.replace(/^\n/, '')).filter(Boolean);
  for (const k of kayitlar) {
    const [sha, an, ae, cn, ce, ...govde] = k.split('\0'), kisa = sha.slice(0, 7);
    for (const [rol, ad, ep] of [['yazar', an, ae], ['commit\'leyen', cn, ce]]) {
      if (!IZINLI_EPOSTA.test(ep)) bulgular.push({ yer: `commit ${kisa} (${rol})`, tur: 'noreply olmayan e-posta', eslesen: ep });
      ara(ad, `commit ${kisa} (${rol} adı)`);
    }
    govde.join('\0').split(/\r?\n/).forEach((satir, i) => ara(satir, `commit ${kisa} iletisi:${i + 1}`));
  }
  // Commit'lerin eklediği satırlar ve dosya adları (sonradan silinen içerik de geçmişte kalır). Birleştirme
  // commit'leri ilk ebeveynine göre, ikili sayılan dosyalar da metin olarak (--text) farklanır.
  const fark = gitHam(depo, '-c', 'core.quotePath=false', 'log', '--format=%x00%H', '--patch', '--text', '--diff-merges=first-parent',
    '--no-color', '--unified=0', '--no-renames', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', ...kapsam).toString('utf8');
  // Eklenen her dosyanın adı (boş dosyanın farkında "+++" satırı olmaz)
  const adlar = gitHam(depo, '-c', 'core.quotePath=false', 'log', '--format=%x00%H', '--name-only', '-z', '--diff-filter=A',
    '--diff-merges=first-parent', '--no-renames', ...kapsam).toString('utf8');
  let adSha = '';
  for (const parca of adlar.split('\0')) {
    const t = parca.replace(/^\n+/, '');
    if (/^[0-9a-f]{40}$/.test(t)) { adSha = t.slice(0, 7); continue; }
    if (t) ara(t, `commit ${adSha}: ${t} (dosya adı)`);
  }
  let kisa = '', dosya = '', baslikta = false;
  for (const satir of fark.split('\n')) {
    if (satir.startsWith('\0')) { kisa = satir.slice(1, 8); baslikta = false; continue; }
    // "+++ " yalnız dosya başlığında (diff --git ile ilk @@ arası) dosya adıdır; içerikteki "++ …" satırı değildir.
    if (satir.startsWith('diff --git ')) { baslikta = true; dosya = ''; continue; }
    if (baslikta && satir.startsWith('@@')) { baslikta = false; continue; }
    if (baslikta) {
      if (satir.startsWith('+++ ')) { dosya = satir.slice(4).replace(/^"(.*)"$/, '$1').replace(/^b\//, ''); if (dosya !== '/dev/null') ara(dosya, `commit ${kisa}: ${dosya} (dosya adı)`); }
      continue;
    }
    if (satir.startsWith('+') && dosya && dosya !== '/dev/null' && !ICERIK_TARANMAZ(dosya)) ara(satir.slice(1), `commit ${kisa}: ${dosya}`);
  }
  return { bulgular: [...sonuc.bulgular, ...bulgular], sozcukSayisi: 0, kisiVar: true, odalarVar: true };
}

function depoHazirla(hedef) {
  if (!fs.existsSync(path.join(hedef, '.git'))) git(hedef, 'init', '-b', 'main');
  // Commit kimliği depoya özgü ve nötr: genel git ayarındaki ad/e-posta geçmişe girmesin
  git(hedef, 'config', 'user.name', 'Ofis katkıcıları');
  git(hedef, 'config', 'user.email', 'ofis-cekirdek@users.noreply.github.com');
  git(hedef, 'config', 'core.hooksPath', '.githooks');
  // Kanca taramada yasak sözcükleri bulabilsin diye Ofis'in yeri .git içine yazılır (depoya girmez)
  // Bağ ya da sabit bağ olabilecek eski dosya silinip yeniden yazılır (başka bir dosyanın içeriği değişmesin).
  const kaynakDosyasi = path.join(hedef, '.git', 'ofis-kaynak');
  fs.rmSync(kaynakDosyasi, { force: true });
  fs.writeFileSync(kaynakDosyasi, BURASI, { encoding: 'utf8', flag: 'wx' });
}

// --- Ana akış ------------------------------------------------------------------------------------------
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const kaynakOku = d => { try { return fs.readFileSync(path.join(d, '.git', 'ofis-kaynak'), 'utf8').trim(); } catch { return null; } };
  const ciYeri = process.argv.indexOf('--ci');
  if (ciYeri > 0) {
    const d = process.argv[ciYeri + 1];
    if (!d || d.startsWith('--')) { console.error('Kullanım: node araclar/cekirdege-aktar.mjs --ci <depo> [--aralik <a..b>]'); process.exit(1); }
    const sonuc = ciTara(path.resolve(d), arg('--aralik'));
    console.log(`CI taraması: genel kalıplar (${KALIPLAR.length}), kişisel liste yok.`);
    process.exit(raporla(sonuc) ? 0 : 1);
  }
  const i = process.argv.indexOf('--ileti');
  if (i > 0) {
    const [depoArg, dosya] = process.argv.slice(i + 1, i + 3);
    if (!depoArg || !dosya) { console.error('Kullanım: node araclar/cekirdege-aktar.mjs --ileti <depo> <ileti dosyası>'); process.exit(1); }
    const d = path.resolve(depoArg);
    let metin; try { metin = fs.readFileSync(path.resolve(d, dosya), 'utf8'); } catch { console.error('Hata: commit iletisi okunamadı.'); process.exit(1); }
    const sonuc = await iletiTara(d, metin, kaynakOku(d));
    process.exit(sonuc && raporla(sonuc) ? 0 : 1);
  }
  const indeks = process.argv.includes('--indeks');
  const taranacak = arg(indeks ? '--indeks' : '--tara');
  if (indeks && (!taranacak || taranacak.startsWith('--'))) {
    console.error('Kullanım: node araclar/cekirdege-aktar.mjs --indeks <depo>');
    process.exit(1);
  }
  if (taranacak) {
    const d = path.resolve(taranacak);
    let kaynak = kaynakOku(d);
    if (!indeks && !kaynak && fs.existsSync(path.join(d, 'kisi.json'))) kaynak = d;
    const sonuc = indeks ? await indeksTara(d, kaynak) : await tara(d, kaynak);
    process.exit(sonuc && raporla(sonuc) ? 0 : 1);
  }
  const hedef = path.resolve(arg('--hedef') ?? varsayilanHedef());
  let zorla = false, yalniz = null;
  for (let i = 2; i < process.argv.length; i++) {
    if (['--hedef', '--commit', '--tara'].includes(process.argv[i])) i++;
    else if (process.argv[i] === '--zorla') zorla = true;
    else if (process.argv[i] === '--yalniz') { yalniz = []; while (process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) yalniz.push(process.argv[++i]); }
  }
  if (yalniz && !yalniz.length) { console.error('Kullanım: --yalniz <depodaki yol> [<yol> …]'); process.exit(1); }
  const mesaj = arg('--commit');
  // Kanca kapalı olsa da ileti taransın; hedefe dokunmadan önce.
  if (mesaj) { const ileti = await iletiTara(hedef, mesaj, BURASI, false); if (!ileti || !raporla(ileti)) process.exit(1); }
  const liste = await kopyala(hedef, zorla, yalniz);
  if (!liste) process.exit(1);
  console.log(`${liste.length} dosya kopyalandı → ${hedef}`);
  depoHazirla(hedef);
  if (mesaj) {
    // --yalniz: commit geçici bir indeksle yapılır (HEAD + yalnız verilen yollar); hedefteki öbür kaydedilmemiş
    // değişiklikler (--zorla ile) commit'e girmez. Yollar desen değil, düz ad sayılır (GIT_LITERAL_PATHSPECS).
    const yollar = yalniz ? liste : null;
    if (yollar && ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD'].some(a => fs.existsSync(path.join(hedef, '.git', a)))) {
      console.error('hedefte süren bir birleştirme/cherry-pick var; --yalniz commit\'i onu yanlış içerikle bitirirdi. Önce tamamlayın ya da iptal edin.');
      process.exit(1);
    }
    const indeks = yollar ? path.join(hedef, '.git', `ofis-yalniz-index-${process.pid}-${Date.now()}`) : null;
    const ortam = { ...process.env, ...(indeks ? { GIT_INDEX_FILE: indeks, GIT_LITERAL_PATHSPECS: '1' } : {}) };
    const g = (...a) => execFileSync('git', ['-C', hedef, ...a], { env: ortam, maxBuffer: 128 * 1024 * 1024 }).toString('utf8').trimEnd();
    const headVar = spawnSync('git', ['-C', hedef, 'rev-parse', '--verify', '--quiet', 'HEAD']).status === 0;
    let degisti = false;
    try {
      if (indeks) { fs.rmSync(indeks, { force: true }); if (headVar) g('read-tree', 'HEAD'); }
      g('add', '-A', ...(yollar ? ['--', ...yollar] : []));
      // Windows'ta (core.fileMode=false) kancalar çalıştırılabilir olarak kaydedilsin.
      for (const k of ['pre-commit', 'commit-msg']) {
        const y = `.githooks/${k}`;
        if (fs.existsSync(path.join(hedef, y)) && (!yollar || yollar.includes(y))) g('update-index', '--chmod=+x', '--', y);
      }
      degisti = yollar ? spawnSync('git', ['-C', hedef, 'diff', '--cached', '--quiet', ...(headVar ? ['HEAD'] : [])], { env: ortam }).status !== 0
        : !!g('status', '--porcelain');
      if (degisti) execFileSync('git', ['-C', hedef, 'commit', '-q', '-m', mesaj], { stdio: 'inherit', env: ortam });
    } finally { if (indeks) { fs.rmSync(indeks, { force: true }); fs.rmSync(`${indeks}.lock`, { force: true }); } }
    if (!degisti) { console.log('Değişiklik yok; commit yapılmadı.'); process.exit(0); }
    // Asıl indeks yeni HEAD'e göre güncellensin (yalnız verilen yollar; öbür değişiklikler olduğu gibi kalır).
    if (yollar) execFileSync('git', ['-C', hedef, 'reset', '-q', '--', ...yollar], { env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' } });
    console.log('Commit yapıldı:', git(hedef, 'log', '-1', '--format=%h %s'));
  }
}
