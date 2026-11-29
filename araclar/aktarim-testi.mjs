// Ofis · aktarım ve kişisel bilgi taraması testleri (araclar/cekirdege-aktar.mjs).
// Gerçek dosyalara dokunmaz; her şey geçici klasörde, uydurma verilerle kurulur. Git gerekir.
// Kullanım: node araclar/aktarim-testi.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KAYNAK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BETIK = path.join(KAYNAK, 'araclar', 'cekirdege-aktar.mjs');
const GECICI = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ofis-aktarim-')));
const { tara } = await import(pathToFileURL(BETIK).href);

let gecen = 0, kalan = 0;
const t = (ad, kosul) => { if (kosul) { gecen++; console.log('GEÇTİ', ad); } else { kalan++; console.log('KALDI', ad); } };
const dene = async (ad, is) => { try { t(ad, await is()); } catch (h) { t(`${ad} (hata: ${h?.message ?? h})`, false); } };

// Uydurma kişi. Kalıplara uyan örnekler parçalardan kurulur; bu dosya taramada kendine takılmaz.
const SOYAD = 'Masalkuzgun';
const KULLANICI = ['mk', 'zg'].join('-');
const ters = '\\';
// Genel git ayarı yerine boş bir dosya: Windows'ta git os.devNull'u (\\.\nul) ayar dosyası olarak okuyamaz.
const BOS_AYAR = path.join(GECICI, 'bos.gitconfig'); fs.writeFileSync(BOS_AYAR, '');
const gitOrtami = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: BOS_AYAR };
for (const ad of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS', 'OFIS_TARAMA_KISISIZ']) delete gitOrtami[ad];

function yaz(kok, goreli, icerik) {
  const y = path.join(kok, goreli);
  fs.mkdirSync(path.dirname(y), { recursive: true });
  fs.writeFileSync(y, icerik);
  return y;
}
let sayac = 0;
function kaynakKur({ kisi = { tarama: { yasak: [SOYAD] } }, odalar = null } = {}) {
  const kok = path.join(GECICI, `k${++sayac}`);
  yaz(kok, 'kisi.json', JSON.stringify(kisi));
  if (odalar) yaz(kok, 'odalar.json', JSON.stringify(odalar));
  return kok;
}
// Betiğin kendisini kaynağa kopyalar: aktarım, betiğin bulunduğu Ofis klasöründen yapılır.
const betikli = kaynak => yaz(kaynak, path.join('araclar', 'cekirdege-aktar.mjs'), fs.readFileSync(BETIK));
const calistir = (komut, args, env = gitOrtami) => spawnSync(process.execPath, [komut, ...args], { encoding: 'utf8', env });
const git = (depo, ...a) => execFileSync('git', ['-C', depo, ...a], { encoding: 'utf8', env: gitOrtami }).trim();
const depoKur = ad => { const d = path.join(GECICI, ad); fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '--template='); return d; };
async function taraMetin(metin, secenek = {}, ad = 'not.txt') {
  const kaynak = kaynakKur(secenek);
  const klasor = path.join(GECICI, `t${++sayac}`);
  yaz(klasor, ad, metin);
  return (await tara(klasor, kaynak)).bulgular;
}
const turler = b => b.map(x => x.tur);

// --- Aktarım hedefi -------------------------------------------------------------------------------------
await dene('aktarım: hedef Ofis klasörünün kendisiyse durur, dosyalar kalır', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, 'odalar.json', '{}');
  const r = calistir(komut, ['--hedef', kaynak, '--zorla']);
  return r.status === 1 && /Ofis klasörünün kendisi/.test(r.stderr) && fs.existsSync(path.join(kaynak, 'odalar.json'));
});
await dene('aktarım: hedef Ofis klasörünün içindeyse ya da onu içeriyorsa durur', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  const ic = calistir(komut, ['--hedef', path.join(kaynak, 'depo'), '--zorla']);
  const dis = calistir(komut, ['--hedef', path.dirname(kaynak), '--zorla']);
  return ic.status === 1 && dis.status === 1 && !fs.existsSync(path.join(kaynak, 'depo')) && fs.existsSync(path.join(kaynak, 'kisi.json'));
});
await dene('aktarım: hedefte kişisel veri varsa --zorla ile de durur', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  const sonuclar = ['kisi.json', 'odalar.json', path.join('veri', 'x.json'), path.join('durum', 'oda.md')].map(iz => {
    const hedef = depoKur(`kisisel${++sayac}`);
    yaz(hedef, iz, 'kişisel');
    const r = calistir(komut, ['--hedef', hedef, '--zorla']);
    return r.status === 1 && /kişisel veri var/.test(r.stderr) && fs.existsSync(path.join(hedef, iz));
  });
  return sonuclar.every(Boolean);
});
await dene('aktarım: .gitignore ile gizlenen dosya kaydedilmemiş değişiklik sayılır; .DS_Store sayılmaz', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  const hedef = depoKur('gizli');
  yaz(hedef, '.gitignore', 'gizli.txt\n.DS_Store\n');
  git(hedef, 'add', '.gitignore');
  git(hedef, '-c', 'user.name=x', '-c', 'user.email=x@example.com', '-c', 'core.hooksPath=.git/kanca-yok', 'commit', '-qm', 'ilk');
  yaz(hedef, '.DS_Store', '');
  yaz(hedef, 'gizli.txt', 'yerel not');
  const dur = calistir(komut, ['--hedef', hedef]);
  fs.rmSync(path.join(hedef, 'gizli.txt'));
  const gec = calistir(komut, ['--hedef', hedef]);
  return dur.status === 1 && /gitignore/.test(dur.stderr) && gec.status === 0;
});
await dene('aktarım: --zorla git\'siz dolu bir klasörü silmez', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  const ust = path.join(GECICI, 'projeler');
  yaz(ust, path.join('yedek', 'tez.txt'), 'yedek');
  const r = calistir(komut, ['--hedef', ust, '--zorla']);
  const duz = path.join(GECICI, 'duz'); yaz(duz, 'not.txt', 'kalsın');
  const r2 = calistir(komut, ['--hedef', duz, '--zorla']);
  return r.status === 1 && fs.existsSync(path.join(ust, 'yedek', 'tez.txt')) && r2.status === 1 && fs.existsSync(path.join(duz, 'not.txt'));
});
await dene('aktarım: --commit iletisinde kişisel bilgi varsa commit yapılmaz', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  const hedef = path.join(GECICI, 'iletili');
  const kotu = calistir(komut, ['--hedef', hedef, '--commit', `${SOYAD} için düzeltme`]);
  const commitYok = spawnSync('git', ['-C', hedef, 'rev-parse', '--verify', 'HEAD'], { env: gitOrtami }).status !== 0;
  const dokunulmadi = !fs.existsSync(hedef);
  const iyi = calistir(komut, ['--hedef', hedef, '--commit', 'Genel düzeltme']);
  return kotu.status === 1 && /commit iletisi:1/.test(kotu.stdout) && commitYok && dokunulmadi && iyi.status === 0 && git(hedef, 'log', '-1', '--format=%s') === 'Genel düzeltme';
});

await dene('aktarım: --yalniz yalnız verilen dosyayı aktarır, öbürlerine dokunmaz', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, 'sunucu.mjs', '// ilk\n'); yaz(kaynak, 'topla.mjs', '// ilk\n');
  const hedef = path.join(GECICI, 'yalniz');
  const ilk = calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  yaz(kaynak, 'sunucu.mjs', '// yeni\n'); yaz(kaynak, 'topla.mjs', `// yarım iş ${SOYAD}\n`);
  const r = calistir(komut, ['--hedef', hedef, '--yalniz', 'sunucu.mjs', '--commit', 'yalnız sunucu']);
  const oku = ad => fs.readFileSync(path.join(hedef, ad), 'utf8');
  const yok = calistir(komut, ['--hedef', hedef, '--yalniz', 'kisi.json']);
  const yarim = calistir(komut, ['--hedef', hedef, '--yalniz', 'topla.mjs']);
  return ilk.status === 0 && r.status === 0 && oku('sunucu.mjs') === '// yeni\n' && oku('topla.mjs') === '// ilk\n' &&
    fs.existsSync(path.join(hedef, 'araclar', 'cekirdege-aktar.mjs')) && yok.status === 1 && yarim.status === 1 && oku('topla.mjs') === '// ilk\n';
});

await dene('aktarım: --zorla --yalniz commit\'e yalnız verilen dosyayı alır', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, 'sunucu.mjs', '// ilk\n'); yaz(kaynak, 'topla.mjs', '// ilk\n');
  const hedef = path.join(GECICI, 'yalniz-zorla');
  calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  yaz(hedef, 'topla.mjs', '// hedefte yerel değişiklik\n');
  yaz(hedef, 'yerel.txt', 'commit edilmemeli\n');
  yaz(kaynak, 'sunucu.mjs', '// yeni\n');
  const r = calistir(komut, ['--hedef', hedef, '--zorla', '--yalniz', 'sunucu.mjs', '--commit', 'yalnız sunucu']);
  const degisen = git(hedef, 'show', '--name-only', '--format=', 'HEAD');
  const durum = git(hedef, 'status', '--porcelain');
  return r.status === 0 && degisen === 'sunucu.mjs' && /topla\.mjs/.test(durum) && /yerel\.txt/.test(durum);
});
await dene('aktarım: --yalniz hedefteki sembolik bağ üzerinden depo dışına yazmaz', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, path.join('arayuz', 'ofis.js'), '// ilk\n');
  const hedef = path.join(GECICI, 'bagli');
  calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  const dis = path.join(GECICI, 'depo-disi'); fs.mkdirSync(dis);
  fs.rmSync(path.join(hedef, 'arayuz'), { recursive: true });
  try { fs.symlinkSync(dis, path.join(hedef, 'arayuz'), 'junction'); } catch { return true; } // bağ kurulamıyorsa (izin) sınanamaz
  yaz(kaynak, path.join('arayuz', 'ofis.js'), '// yeni\n');
  const r = calistir(komut, ['--hedef', hedef, '--zorla', '--yalniz', 'arayuz/ofis.js']);
  return r.status === 1 && /sembolik bağ/.test(r.stderr) && !fs.existsSync(path.join(dis, 'ofis.js'));
});

await dene('aktarım: --yalniz bağlı ara klasörde depo dışına klasör açmaz, sabit bağlı dosyayı değiştirmez', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, 'sunucu.mjs', '// ilk\n'); yaz(kaynak, path.join('arayuz', 'vendor', 'a.js'), '// ilk\n');
  const hedef = path.join(GECICI, 'bagli2');
  calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  const dis = path.join(GECICI, 'depo-disi2'); fs.mkdirSync(dis);
  fs.rmSync(path.join(hedef, 'arayuz'), { recursive: true });
  let bagVar = true; try { fs.symlinkSync(dis, path.join(hedef, 'arayuz'), 'junction'); } catch { bagVar = false; }
  const disDosya = yaz(GECICI, 'dis-sunucu.mjs', '// dışarıdaki dosya\n');
  fs.rmSync(path.join(hedef, 'sunucu.mjs')); fs.linkSync(disDosya, path.join(hedef, 'sunucu.mjs'));
  yaz(kaynak, 'sunucu.mjs', '// yeni\n');
  const r1 = bagVar ? calistir(komut, ['--hedef', hedef, '--zorla', '--yalniz', 'arayuz/vendor/a.js']) : { status: 1 };
  const r2 = calistir(komut, ['--hedef', hedef, '--zorla', '--yalniz', 'sunucu.mjs']);
  return r1.status === 1 && !fs.existsSync(path.join(dis, 'vendor')) && r2.status === 0 &&
    fs.readFileSync(disDosya, 'utf8') === '// dışarıdaki dosya\n' && fs.readFileSync(path.join(hedef, 'sunucu.mjs'), 'utf8') === '// yeni\n';
});
await dene('aktarım: --yalniz yolları desen değil düz ad sayılır', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, path.join('cekirdek', 'belge', '[ab].md'), 'ilk\n'); yaz(kaynak, path.join('cekirdek', 'belge', 'a.md'), 'ilk\n');
  const hedef = path.join(GECICI, 'desen');
  calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  yaz(hedef, path.join('belge', 'a.md'), 'yerel değişiklik\n');
  yaz(kaynak, path.join('cekirdek', 'belge', '[ab].md'), 'yeni\n');
  const r = calistir(komut, ['--hedef', hedef, '--zorla', '--yalniz', 'belge/[ab].md', '--commit', 'desen']);
  return r.status === 0 && git(hedef, '-c', 'core.quotePath=false', 'show', '--name-only', '--format=', 'HEAD') === 'belge/[ab].md' &&
    /belge\/a\.md/.test(git(hedef, 'status', '--porcelain'));
});
await dene('aktarım: --yalniz kancayı core.fileMode=false iken de çalıştırılabilir kaydeder', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, 'sunucu.mjs', '// ilk\n');
  const hedef = path.join(GECICI, 'kip');
  calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  git(hedef, 'config', 'core.fileMode', 'false'); git(hedef, 'config', 'core.hooksPath', '.git/kanca-yok');
  yaz(kaynak, path.join('cekirdek', '.githooks', 'commit-msg'), '#!/bin/sh\nexit 0\n');
  const r = calistir(komut, ['--hedef', hedef, '--yalniz', '.githooks/commit-msg', '--commit', 'kanca']);
  return r.status === 0 && git(hedef, 'ls-tree', 'HEAD', '.githooks/commit-msg').startsWith('100755');
});

// --- Atlatma yolları ------------------------------------------------------------------------------------
const winYolu = ['C:', 'Users', 'masal'].join(ters + ters);
const unixYolu = ['', 'home', 'masal', 'belge'].join('/');
await dene('tarama: JSON\'da kaçışlı Windows yolu ve kaçışlı eğik çizgi yakalanır', async () => {
  const b = await taraMetin(`{"a": "${winYolu}", "b": "${unixYolu.replaceAll('/', ters + '/')}"}\n`);
  return b.filter(x => x.tur === 'kullanıcı yolu').length >= 2;
});
await dene('tarama: /home/<ad> yakalanır, genel /home/user yakalanmaz', async () => {
  const kotu = await taraMetin(unixYolu + '\n');
  const genel = await taraMetin(['', 'home', 'user', 'x'].join('/') + '\n');
  return turler(kotu).includes('kullanıcı yolu') && !turler(genel).includes('kullanıcı yolu');
});
await dene('tarama: [at]/(at)/" at … dot " ile gizlenmiş e-posta yakalanır, örnek alan adı yakalanmaz', async () => {
  const at = (ac, kap) => `${ac}a${''}t${kap}`;
  const ornekler = [
    `kuzgun ${at('[', ']')} masalkurum ${at('[', ']').replace('at', 'dot')} edu`,
    `kuzgun${at('(', ')')}masalkurum.edu.tr`,
    `kuzgun a${''}t masalkurum d${''}ot edu`,
  ];
  const sonuc = await Promise.all(ornekler.map(o => taraMetin(o + '\n')));
  const ornek = await taraMetin(`uydurma ${at('[', ']')} example.com\n`);
  return sonuc.every(b => turler(b).includes('e-posta (gizlenmiş)')) && !turler(ornek).includes('e-posta (gizlenmiş)');
});
await dene('tarama: sıfır genişlikli karakter ve yumuşak tire sözcüğü bölemez', async () => {
  const b1 = await taraMetin(`Masal​kuzgun\n`);
  const b2 = await taraMetin(`Masal­kuz⁠gun\n`);
  return turler(b1).includes('yasak sözcük') && turler(b2).includes('yasak sözcük');
});
await dene('tarama: tam genişlikli harfler ve \\u kaçışı yakalanır', async () => {
  const genis = [...SOYAD].map(h => String.fromCodePoint(h.codePointAt(0) + 0xFEE0)).join('');
  const b1 = await taraMetin(genis + '\n');
  const b2 = await taraMetin(`"${ters}u004dasalkuzgun"\n`);
  return turler(b1).includes('yasak sözcük') && turler(b2).includes('yasak sözcük');
});
await dene('tarama: oda klasörlerindeki kullanıcı adı (öbür bilgisayarınki) yalnız sözcük sınırında aranır', async () => {
  const odalar = { odalar: [{ id: 'cg-x', ad: 'Oda', klasorler: [['C:', 'Users', KULLANICI, 'Belgeler'].join(ters)] }] };
  const kotu = await taraMetin(`sahibi ${KULLANICI}\n`, { odalar });
  const masum = await taraMetin(`ka${KULLANICI.replace('-', ' ')}in\n`, { odalar });
  return turler(kotu).includes('yasak sözcük') && !turler(masum).includes('yasak sözcük');
});
await dene('tarama: küçük harfli, ayraç içindeki ve URL kodlu yollar ve adresler yakalanır', async () => {
  const ornekler = [
    ['c:', 'users', 'masal', 'x'].join(ters),
    `(bkz. ${['', 'Users', 'masal'].join('/')})`,
    `**${['', 'users', 'masal'].join('/')}**`,
    ['kuzgun', 'masalkurum.edu.tr'].join('%' + '40'),
    ['kuzgun', 'masalkurum.edu.tr'].join('&' + 'commat;'),
  ];
  const sonuc = await Promise.all(ornekler.map(o => taraMetin(o + '\n')));
  return sonuc.every(b => b.length > 0);
});
await dene('tarama: genel kullanıcı klasörleri ve düz yazı yanlış alarm vermez', async () => {
  const odalar = { odalar: [{ id: 'cg-x', ad: 'Oda', klasorler: [['', 'Users', 'Shared', 'Ortak'].join('/'), ['C:', 'Users', 'Public', 'x'].join(ters)] }] };
  const adresler = ["fetch('/api/users/123')", 'https://example.com/home/index.html', 'href="/Home/About"'].join('\n');
  const b = await taraMetin(`public static void; shared memory\nlook at this dot product\ntakip et bir nokta var\n${adresler}\n`, { odalar });
  return b.length === 0;
});
await dene('tarama: depoAdresi CI rozeti yolunu muaf tutar, başka alt yolu tutmaz', async () => {
  const adres = 'https://github.com/masalkuzgun/deneme';
  const kisi = { tarama: { yasak: [SOYAD], depoAdresi: adres } };
  const rozet = `[![Testler](${adres}/actions/workflows/test.yml/badge.svg)](${adres}/actions/workflows/test.yml)`;
  const temiz = await taraMetin(rozet + '\n', { kisi });
  const alt = await taraMetin(`${adres}/actions-x ${adres}/alt\n`, { kisi });
  return temiz.length === 0 && alt.length >= 1;
});
await dene('tarama: düzenli ifade kaynağı kullanıcı yolu sayılmaz', async () => {
  const b = await taraMetin(`const re = /${ters}/Users${ters}/[^/]+/;\n`, {}, 'kod.mjs');
  return !turler(b).includes('kullanıcı yolu');
});

// --- Kancalar ve kişisiz tarama --------------------------------------------------------------------------
function kancaliDepo(kaynak) {
  const depo = depoKur(`kancali${++sayac}`);
  yaz(depo, path.join('araclar', 'cekirdege-aktar.mjs'), fs.readFileSync(BETIK));
  const kancalar = [path.join(KAYNAK, '.githooks'), path.join(KAYNAK, 'cekirdek', '.githooks')].find(d => fs.existsSync(path.join(d, 'commit-msg')));
  for (const k of ['pre-commit', 'commit-msg']) { const y = yaz(depo, path.join('.githooks', k), fs.readFileSync(path.join(kancalar, k))); fs.chmodSync(y, 0o755); }
  git(depo, 'config', 'core.hooksPath', '.githooks');
  git(depo, 'config', 'user.name', 'x'); git(depo, 'config', 'user.email', 'x@example.com');
  if (kaynak) fs.writeFileSync(path.join(depo, '.git', 'ofis-kaynak'), kaynak);
  return depo;
}
const commit = (depo, ileti) => spawnSync('git', ['-C', depo, 'commit', '-q', '--no-gpg-sign', '-m', ileti], { encoding: 'utf8', env: gitOrtami });
await dene('kanca: commit-msg kişisel bilgili iletiyi durdurur, temiz iletiyi geçirir', () => {
  const depo = kancaliDepo(kaynakKur());
  yaz(depo, 'a.txt', 'genel\n');
  git(depo, 'add', '-A');
  const kotu = commit(depo, `${SOYAD} düzeltmesi`);
  const iyi = commit(depo, 'Genel düzeltme');
  return kotu.status !== 0 && iyi.status === 0 && git(depo, 'log', '--format=%s') === 'Genel düzeltme';
});
const MAKAS = '# ------------------------ >8 ------------------------';
await dene('kanca: --ileti "commit -v" makasından sonraki farkı taramaz', () => {
  const depo = kancaliDepo(kaynakKur());
  const dosya = yaz(depo, 'ILETI', `Genel\n${MAKAS}\n# Bu satırın üstünü değiştirmeyin.\ndiff --git a/x b/x\n-${SOYAD}\n`);
  return calistir(BETIK, ['--ileti', depo, dosya]).status === 0;
});
await dene('kanca: "-m" ile yazılmış sahte makas satırı taramayı atlatamaz', () => {
  const depo = kancaliDepo(kaynakKur());
  yaz(depo, 'a.txt', 'genel\n'); git(depo, 'add', '-A');
  const dosya = yaz(depo, 'ILETI', `Genel\n${MAKAS}\n${SOYAD}\n`);
  return calistir(BETIK, ['--ileti', depo, dosya]).status === 1 && commit(depo, `Genel\n${MAKAS}\n${SOYAD}`).status !== 0;
});
await dene('kişisiz tarama: OFIS_TARAMA_KISISIZ geçici klasör dışındaki depoda geçmez', () => {
  const depo = depoKur('kisisiz');
  yaz(depo, 'a.txt', 'genel\n'); git(depo, 'add', '-A');
  const icTmp = path.join(GECICI, 'ic-tmp'); fs.mkdirSync(icTmp);
  // Alt sürecin geçici klasörü depo dışında bir yere çevrilir: depo artık "geçici" sayılmaz.
  const disari = { ...gitOrtami, OFIS_TARAMA_KISISIZ: '1', TMPDIR: icTmp, TMP: icTmp, TEMP: icTmp };
  const ret = calistir(BETIK, ['--indeks', depo], disari);
  const gec = calistir(BETIK, ['--indeks', depo], { ...gitOrtami, OFIS_TARAMA_KISISIZ: '1' });
  return ret.status === 1 && /yalnız geçici klasördeki/.test(ret.stderr) && gec.status === 0;
});

// --- CI taraması (kişisel liste olmadan) -----------------------------------------------------------------
const NOREPLY = ['x', 'users.noreply.github.com'].join('@');
function ciDeposu() {
  const d = depoKur(`ci${++sayac}`);
  git(d, 'config', 'user.name', 'Ofis katkıcıları'); git(d, 'config', 'user.email', NOREPLY);
  return d;
}
const ciCommit = (d, ileti, ...ek) => git(d, ...ek, '-c', 'core.hooksPath=.git/kanca-yok', 'commit', '-q', '--no-gpg-sign', '--allow-empty', '-m', ileti);
const ci = (d, ...a) => calistir(BETIK, ['--ci', d, ...a]);
await dene('CI: temiz geçmiş geçer; noreply olmayan yazar e-postası yakalanır', () => {
  const d = ciDeposu();
  yaz(d, 'a.txt', 'genel\n'); git(d, 'add', '-A'); ciCommit(d, 'ilk');
  const temiz = ci(d);
  ciCommit(d, 'ikinci', '-c', `user.email=${['kuzgun', 'masalkurum.edu.tr'].join('@')}`);
  const kotu = ci(d);
  return temiz.status === 0 && kotu.status === 1 && /noreply olmayan e-posta/.test(kotu.stdout);
});
await dene('CI: sonradan silinen satır ve iletideki kullanıcı yolu geçmişte yakalanır; aralık kapsamı daraltır', () => {
  const d = ciDeposu();
  const tel = ['0532', '111', '22', '33'].join(' ');
  yaz(d, 'a.txt', `ara ${tel}\n`); git(d, 'add', '-A'); ciCommit(d, 'ilk');
  const ilk = git(d, 'rev-parse', 'HEAD');
  yaz(d, 'a.txt', 'genel\n'); git(d, 'add', '-A'); ciCommit(d, `düzelt ${['', 'Users', 'masal'].join('/')}`);
  const son = git(d, 'rev-parse', 'HEAD');
  yaz(d, 'b.txt', 'genel\n'); git(d, 'add', '-A'); ciCommit(d, 'temiz');
  const hepsi = ci(d);
  const dar = ci(d, '--aralik', `${son}..HEAD`);
  const bilinmeyen = ci(d, '--aralik', `${'0'.repeat(40)}..${git(d, 'rev-parse', 'HEAD')}`);
  return hepsi.status === 1 && /telefon/.test(hepsi.stdout) && /kullanıcı yolu/.test(hepsi.stdout) &&
    dar.status === 0 && bilinmeyen.status === 1 && /bütün geçmiş/.test(bilinmeyen.stdout) && !!ilk;
});

await dene('CI: "++" içerik satırı, birleştirme farkı ve ikili dosyadaki ekleme taranır', () => {
  const d = ciDeposu();
  const ep = ['kuzgun', 'masalkurum.edu.tr'].join('@');
  yaz(d, 'a.txt', 'genel\n'); git(d, 'add', '-A'); ciCommit(d, 'ilk');
  yaz(d, 'a.txt', `genel\n++ x.png\n${ep}\n`); git(d, 'add', '-A'); ciCommit(d, 'artı');
  const ana = git(d, 'rev-parse', '--abbrev-ref', 'HEAD');
  git(d, 'checkout', '-q', '-b', 'dal'); yaz(d, 'b.txt', 'dal\n'); git(d, 'add', '-A'); ciCommit(d, 'dal');
  git(d, 'checkout', '-q', ana); yaz(d, 'c.txt', 'ana\n'); git(d, 'add', '-A'); ciCommit(d, 'ana');
  git(d, '-c', 'core.hooksPath=.git/kanca-yok', 'merge', '-q', '--no-ff', '--no-commit', 'dal');
  yaz(d, 'birlesme.txt', `${['', 'Users', 'masal'].join('/')}\n`); git(d, 'add', '-A'); ciCommit(d, 'birleştir');
  fs.writeFileSync(path.join(d, 'veri.bin'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(`\n${ep}\n`)])); git(d, 'add', '-A'); ciCommit(d, 'ikili');
  for (const f of ['a.txt', 'birlesme.txt', 'veri.bin']) fs.rmSync(path.join(d, f)); git(d, 'add', '-A'); ciCommit(d, 'temizle');
  const r = ci(d);
  const satirlar = r.stdout.split('\n');
  return r.status === 1 && satirlar.some(s => /a\.txt · e-posta/.test(s)) && satirlar.some(s => /birlesme\.txt · kullanıcı yolu/.test(s)) &&
    satirlar.some(s => /veri\.bin · e-posta/.test(s));
});
await dene('CI: commit edilmemiş not taranmaz; "HEAD~1..HEAD" aralığı kabul edilir; adı kişisel dosyanın adı yazılmaz', () => {
  const d = ciDeposu();
  const ep = ['kuzgun', 'masalkurum.edu.tr'].join('@');
  yaz(d, 'a.txt', 'genel\n'); git(d, 'add', '-A'); ciCommit(d, 'ilk');
  yaz(d, 'b.txt', 'genel\n'); git(d, 'add', '-A'); ciCommit(d, 'ikinci');
  yaz(d, 'yerel.txt', ep + '\n');
  const temiz = ci(d, '--aralik', 'HEAD~1..HEAD');
  fs.rmSync(path.join(d, 'yerel.txt'));
  yaz(d, `${ep}.txt`, 'genel\n'); git(d, 'add', '-A'); ciCommit(d, 'adlı');
  const adli = ci(d);
  return temiz.status === 0 && !/bütün geçmiş/.test(temiz.stdout) && adli.status === 1 && !adli.stdout.includes(ep) && /adı gizli dosya/.test(adli.stdout);
});

await dene('CI: geçmişte eklenip silinen boş dosyanın adı da taranır', () => {
  const d = ciDeposu();
  const ep = ['kuzgun', 'masalkurum.edu.tr'].join('@');
  yaz(d, 'a.txt', 'genel\n'); yaz(d, `${ep}.txt`, ''); git(d, 'add', '-A'); ciCommit(d, 'ilk');
  fs.rmSync(path.join(d, `${ep}.txt`)); git(d, 'add', '-A'); ciCommit(d, 'sil');
  const r = ci(d);
  return r.status === 1 && /dosya adı/.test(r.stdout) && !r.stdout.includes(ep);
});
await dene('aktarım: süren birleştirmede --yalniz commit\'i reddedilir', () => {
  const kaynak = kaynakKur(), komut = betikli(kaynak);
  yaz(kaynak, 'sunucu.mjs', '// ilk\n');
  const hedef = path.join(GECICI, 'birlesme');
  calistir(komut, ['--hedef', hedef, '--commit', 'ilk']);
  fs.writeFileSync(path.join(hedef, '.git', 'MERGE_HEAD'), git(hedef, 'rev-parse', 'HEAD') + '\n');
  yaz(kaynak, 'sunucu.mjs', '// yeni\n');
  const r = calistir(komut, ['--hedef', hedef, '--zorla', '--yalniz', 'sunucu.mjs', '--commit', 'x']);
  return r.status === 1 && /birleştirme/.test(r.stderr) && git(hedef, 'log', '--format=%s') === 'ilk';
});

// --- Örnek dosya adları ---------------------------------------------------------------------------------
await dene('örnekler: ornek/ altındaki dosya adları ASCII (Mac unzip bozmasın)', () => {
  const ornek = [path.join(KAYNAK, 'ornek'), path.join(KAYNAK, 'cekirdek', 'ornek')].find(d => fs.existsSync(d));
  const adlar = []; (function gez(d) { for (const g of fs.readdirSync(d, { withFileTypes: true })) { adlar.push(g.name); if (g.isDirectory()) gez(path.join(d, g.name)); } })(ornek);
  return adlar.length > 0 && adlar.every(a => /^[\x20-\x7E]+$/.test(a));
});

fs.rmSync(GECICI, { recursive: true, force: true });
console.log(`\n${gecen} geçti, ${kalan} kaldı`);
process.exit(kalan ? 1 : 0);
