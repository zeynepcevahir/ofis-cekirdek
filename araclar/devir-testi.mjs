// Ofis · devir düzeninin testleri (gerçek dosyalara dokunmaz; geçici bir kopyada çalışır).
// Kullanım: node araclar/devir-testi.mjs   (Mac'te ya da Windows'ta; iki makinenin rolünü OFIS_MAKINE ile canlandırır)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KAYNAK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GECICI = fs.mkdtempSync(path.join(os.tmpdir(), 'ofis-devir-'));
// Test yarıda kesilse de (hata, Ctrl+C) geçici klasör silinsin.
const temizle = () => { try { fs.rmSync(GECICI, { recursive: true, force: true }); } catch {} };
process.on('exit', temizle);
for (const sinyal of ['SIGINT', 'SIGTERM']) process.on(sinyal, () => { temizle(); process.exit(130); });
const KOK = path.join(GECICI, 'Ofis');
fs.mkdirSync(KOK);
for (const f of ['makine.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(KOK, f));
// Gerçek oda eşlemesi yoksa (açık depoda) uydurma örnek kullanılır
fs.copyFileSync(path.join(KAYNAK, fs.existsSync(path.join(KAYNAK, 'odalar.json')) ? 'odalar.json' : path.join('ornek', 'odalar.json')), path.join(KOK, 'odalar.json'));
fs.mkdirSync(path.join(KOK, 'gelen')); fs.mkdirSync(path.join(KOK, 'durum'));
const esleme = JSON.parse(fs.readFileSync(path.join(KOK, 'odalar.json'), 'utf8'));
const ODA = esleme.odalar.find(o => !o.gizli && o.durumDosyasi);
const GELEN = path.join(KOK, 'gelen', path.basename(ODA.durumDosyasi));
const MACDIR = path.join(KOK, 'paylasim', 'devir', 'mac');
fs.mkdirSync(MACDIR, { recursive: true });

let gecti = 0, kaldi = 0;
const t = (ad, v) => { v ? gecti++ : kaldi++; console.log(v ? 'GEÇTİ' : 'KALDI', ad); };
// Bir rolü ayrı süreçte çalıştırır (MAKINE modül yüklenirken belirlenir)
function rol(makine, kod) {
  // Windows'ta "C:\…" yolu import() için URL'ye çevrilmeli
  const betik = `const d = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'devir.mjs')).href)}); const m = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'makine.mjs')).href)}); ${kod}`;
  return execFileSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8',
    env: { ...process.env, OFIS_NOT_BEKLE_MS: '0', OFIS_MAKINE: makine, OFIS_YEREL: path.join(GECICI, `${makine}-yerel`), OFIS_PAYLASIM: path.join(KOK, 'paylasim') } }).trim();
}
const winTur = () => rol('windows', 'd.devirTuru({ odalar: [] });');
const gelenSay = id => (fs.existsSync(GELEN) ? fs.readFileSync(GELEN, 'utf8') : '').split('\n').filter(l => l.includes(id)).length;
let seq = 100;
function notKoy(ek = {}) {
  const mesaj = crypto.randomUUID();
  const oturum = ek.oturum ?? `local_${crypto.randomUUID()}`; // her not ayrı oturum (aynı oturumun notları birleşir)
  const id = `mac:${oturum}:${mesaj}`;
  const j = { tur: 'devir', oda: ODA.id, odaAd: ODA.ad, oturum, mesaj, baslik: 'Deneme', zaman: new Date().toISOString(),
    ozet: 'özet', istekler: ['istek'], dosyalar: ['a.md'], soru: null, bilincli: false, id, seq: ++seq, makine: 'mac', ...ek };
  fs.writeFileSync(path.join(MACDIR, `${String(seq).padStart(6, '0')}-${oturum.slice(6, 14)}-${mesaj.slice(0, 8)}.json`), JSON.stringify(j));
  return j;
}
const etiket = id => rol('windows', `console.log(d._test.etiket(${JSON.stringify(id)}))`);
const alinan = () => JSON.parse(fs.readFileSync(path.join(GECICI, 'windows-yerel', 'veri', 'devir-alinan.json'), 'utf8'));

// 1. Bozuk özet dosyası panoyu düşürmez
fs.mkdirSync(path.join(KOK, 'paylasim'), { recursive: true });
fs.writeFileSync(path.join(KOK, 'paylasim', 'mac.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: { a: 1 } }));
t('bozuk mac.json → devirDurumu çökmez', rol('windows', 'console.log(JSON.stringify(d.devirDurumu().karsi.odalar))') === '[]');
fs.writeFileSync(path.join(KOK, 'paylasim', 'mac.json'), '{"yarım');
t('yarım mac.json → karsi yok', rol('windows', 'console.log(d.devirDurumu().karsi)') === 'null');
// Okunamayan Mac nabzında iki kipteki Windows da bekler (Codex 5. denetim, 1): sonraki denemeler için sağlam nabız
fs.writeFileSync(path.join(KOK, 'paylasim', 'mac.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: [] }));

// 2. Aktarım ve tekrar etmeme
const n1 = notKoy();
winTur(); winTur();
t('not bir kez aktarılır', gelenSay(etiket(n1.id)) === 1);
// 3. Kesinti: satır eklendi, kayıt yazılamadı → ikinci kez eklenmez
fs.rmSync(path.join(GECICI, 'windows-yerel', 'veri', 'devir-alinan.json'));
winTur();
t('kayıt kaybolsa da satır yinelenmez', gelenSay(etiket(n1.id)) === 1 && alinan()[n1.id]?.durum === 'aktarildi');
// 4. Biçimi bozuk not ötekileri engellemez
const n2 = notKoy({ istekler: 'dizi değil', dosyalar: 5, ozet: { x: 1 } });
const n3 = notKoy();
fs.writeFileSync(path.join(MACDIR, '000999-bozuk.json'), '{"id": "mac:loc');
winTur();
t('bozuk alanlı not aktarılır (alanlar temizlenir)', gelenSay(etiket(n2.id)) === 1);
t('ardındaki not da aktarılır', gelenSay(etiket(n3.id)) === 1);
// 5. Yönetici [x] → işlendi; paylaşılan onay yazımı tekrar denenir
fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').replace(new RegExp(`^- \\[ \\](.*${etiket(n1.id)})$`, 'm'), '- [x]$1'));
winTur();
t('[x] → işlendi', alinan()[n1.id].durum === 'islendi');
const ISL = path.join(KOK, 'paylasim', 'islenen', 'windows.json');
fs.rmSync(ISL); winTur();
t('silinen onay dosyası yeniden yazılır', JSON.parse(fs.readFileSync(ISL, 'utf8')).devirler[n1.id] === 'islendi');
// 6. Eski satır etiketiyle yapıştırılmış yeni not eski onayı almaz
const n4 = notKoy({ ozet: `eski satırdan kopya ${etiket(n1.id)}` });
winTur(); winTur();
t('yapıştırılmış eski etiket yeni notu işlendi yapmaz', alinan()[n4.id].durum === 'aktarildi');
// 7. Geri alma: Windows yöneticinin dosyasından satır SİLMEZ. Aktarıldıktan sonra gelen iptal yalnız kayıtta kalır.
const n5 = notKoy({ tur: 'not', ozet: 'yanlış not' });
winTur(); winTur(); // ilk tur: bekliyor (NOT_BEKLE testte 0), ikinci tur: aktarılır
t('panodan not bekletilip aktarılır', gelenSay(etiket(n5.id)) === 1);
const ipt = path.join(KOK, 'paylasim', 'iptal', 'mac'); fs.mkdirSync(ipt, { recursive: true });
const iptalKoy = n => fs.writeFileSync(path.join(ipt, `${etiket(n.id).slice(7, 19)}.json`), JSON.stringify({ id: n.id }));
iptalKoy(n5); winTur();
t('geç iptal → satır silinmez, yöneticide kalır', gelenSay(etiket(n5.id)) === 1 && alinan()[n5.id].durum === 'aktarildi');
// İptal aktarımdan önce gelirse hiç eklenmez
const n6 = notKoy({ tur: 'not', ozet: 'hemen geri alınan' });
winTur(); iptalKoy(n6); winTur();
t('bekleme içinde iptal → hiç eklenmez', gelenSay(etiket(n6.id)) === 0 && alinan()[n6.id].durum === 'iptal');
// Kesinti: satır eklendi, kayıt kayboldu, sonra iptal geldi → satır yerinde, durum aktarıldı (geri alındı gösterilmez)
const n6b = notKoy({ tur: 'not', ozet: 'kesinti iptali' });
winTur(); winTur();
const kayitYolu = path.join(GECICI, 'windows-yerel', 'veri', 'devir-alinan.json');
const k = JSON.parse(fs.readFileSync(kayitYolu, 'utf8')); delete k[n6b.id]; fs.writeFileSync(kayitYolu, JSON.stringify(k));
iptalKoy(n6b); winTur();
t('kesinti + iptal → satır var, durum aktarıldı', gelenSay(etiket(n6b.id)) === 1 && alinan()[n6b.id].durum === 'aktarildi');
// 8. Oda eşlemede yoksa sonra yeniden denenir
const n7 = notKoy({ oda: 'cg-yok-henuz' });
winTur();
t('oda yok → oda-yok', alinan()[n7.id].durum === 'oda-yok');
esleme.odalar.push({ ...ODA, id: 'cg-yok-henuz' }); fs.writeFileSync(path.join(KOK, 'odalar.json'), JSON.stringify(esleme));
winTur();
t('eşleme gelince aktarılır', alinan()[n7.id].durum === 'aktarildi');
// 9. Gelen dosyası bir süre yok → hemen işlendi sayılmaz; 3 tur yoksa sayılır; okunmamış satır geri gelirse geri alınır
const yedek = fs.readFileSync(GELEN, 'utf8'); fs.rmSync(GELEN);
winTur(); winTur();
t('iki tur yokluk → hâlâ aktarıldı', alinan()[n3.id].durum === 'aktarildi');
fs.writeFileSync(GELEN, yedek); winTur();
t('dosya geri gelince sayaç sıfırlanır', alinan()[n3.id].durum === 'aktarildi' && !alinan()[n3.id].yok);
fs.rmSync(GELEN); winTur(); winTur(); winTur();
t('üç tur yokluk → silindi (işlendi sayılmaz)', alinan()[n3.id].durum === 'silindi');
fs.writeFileSync(GELEN, yedek); winTur();
t('okunmamış satır geri gelince yeniden yöneticide', alinan()[n3.id].durum === 'aktarildi');
// 10. 1000 harflik elle not kesilmeden gider
const uzun = 'k'.repeat(990) + ' SONKARAR';
const n8 = notKoy({ tur: 'not', ozet: uzun });
winTur(); winTur(); // panodan not: önce bekletilir
t('uzun not kesilmez', fs.readFileSync(GELEN, 'utf8').includes('SONKARAR'));
// 11. Tur bitişi
const tb = g => rol('mac', `console.log(d._test.turBitti(${JSON.stringify(g)}))`) === 'true';
const A = (icerik, ek = {}) => ({ type: 'assistant', uuid: crypto.randomUUID(), message: { content: icerik }, ...ek });
const U = (icerik, ek = {}) => ({ type: 'user', uuid: crypto.randomUUID(), message: { content: icerik }, ...ek });
t('yazıyla biten tur bitti', tb([U('merhaba', { origin: { kind: 'human' } }), A([{ type: 'text', text: 'tamam' }])]));
t('wrap_up sonucu ile biten tur bitti', tb([A([{ type: 'tool_use', id: 'w1', name: 'mcp__ccd_turn__wrap_up', input: { recap: 'r' } }]), U([{ type: 'tool_result', tool_use_id: 'w1', content: 'ok' }])]));
t('Bash sonucu ile biten tur sürüyor', !tb([A([{ type: 'tool_use', id: 'b1', name: 'Bash', input: {} }]), U([{ type: 'tool_result', tool_use_id: 'b1', content: 'ok' }])]));
t('araç çağrısında duran tur sürüyor', !tb([A([{ type: 'tool_use', id: 'b2', name: 'Edit', input: {} }])]));
t('insan mesajıyla biten tur sürüyor', !tb([A([{ type: 'text', text: 'x' }]), U('devam et', { origin: { kind: 'human' } })]));
// 12. Bilinçli devir notu ve dış yol
const tk = rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
  U('bölümü bitir', { origin: { kind: 'human' } }),
  A([{ type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: '/Users/kisi/gizli/taslak.md' } }]),
  A([{ type: 'text', text: 'Bitti.\n\n**Devir notu:** 3. bölüm tamam; sırada kaynakça.' }])])})))`);
const tkj = JSON.parse(tk);
t('bilinçli devir notu özet olur', tkj.bilincli && tkj.ozet.startsWith('3. bölüm tamam'));
t('OneDrive dışı yol yalnız dosya adı', tkj.dosyalar[0] === 'taslak.md');

// 13. Yönetici etiketin arkasına yazı eklerse not silinmiş sayılmaz
const n9 = notKoy();
winTur();
fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').replace(etiket(n9.id), `${etiket(n9.id)} (yarın bakacağım)`));
winTur(); winTur();
t('etiket arkasına eklenen yazı → hâlâ aktarıldı', alinan()[n9.id].durum === 'aktarildi');
// 14. Mac'in yerel kaydı kaybolsa da sıra numarası geri dönmez
const macNot = () => JSON.parse(rol('mac', `const r = d.macNotuDus(${JSON.stringify({ id: ODA.id, ad: ODA.ad })}, 'sıra denemesi'); console.log(JSON.stringify(r[1]))`)).satir;
macNot();
fs.rmSync(path.join(GECICI, 'mac-yerel', 'veri', 'devir-yayin.json'));
const sonId = macNot();
const sonDosya = fs.readdirSync(MACDIR).filter(f => /^\d{6}-/.test(f)).sort().at(-1);
t('kayıt kaybından sonra sıra büyür', JSON.parse(fs.readFileSync(path.join(MACDIR, sonDosya), 'utf8')).id === sonId);
// 15. Mac'te geri alma: işlenmiş not geri alınamaz, işlenmemişe iptal isteği bırakılır
const g = JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuGeriAl(${JSON.stringify(ODA.id)}, ${JSON.stringify(sonId)})))`));
t('geri al → iptal isteği', g[0] === 200 && g[1].iptal === true);
const g2 = JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuGeriAl(${JSON.stringify(ODA.id)}, ${JSON.stringify(n1.id)})))`));
t('eski / işlenmiş not geri alınamaz', g2[0] === 409);
// 16. Aktarım kaydı bozuksa aktarım durur; kayıt yoksa paylaşılan onaydan geri kurulur
fs.writeFileSync(kayitYolu, '{"bozuk');
const n10 = notKoy(); winTur();
t('bozuk kayıt → aktarım durur', gelenSay(etiket(n10.id)) === 0);
fs.rmSync(kayitYolu);
const islenmis = n1.id; // işlendi; satırı silinmiş olsa bile yeniden teslim edilmemeli
fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').split('\n').filter(l => !l.includes(etiket(islenmis))).join('\n'));
winTur();
t('kayıt yokken işlenmiş not yeniden teslim edilmez', gelenSay(etiket(islenmis)) === 0 && alinan()[islenmis].durum === 'islendi');
t('kayıt yokken yeni not aktarılır', gelenSay(etiket(n10.id)) === 1);
// 17. Kullanıcı metnine yapıştırılmış etiket ayıklanır (iki yol)
const n11 = notKoy({ tur: 'not', ozet: `kopya ${etiket(n10.id)} metin` }); winTur(); winTur();
t('Mac notundaki yabancı etiket ayıklanır', gelenSay(etiket(n10.id)) === 1);
const ws = rol('windows', `const o = ${JSON.stringify(ODA)}; console.log(JSON.stringify(d.gelenSatiriEkle(o, 'elle ${etiket(n10.id)} not')))`);
t('Windows elle notundaki etiket ayıklanır', !JSON.parse(ws).satir.includes('‹devir:'));
// 18. Bozuk durum değeri arayüze gitmez
fs.writeFileSync(path.join(KOK, 'paylasim', 'islenen', 'windows.json'), JSON.stringify({ devirler: { [sonId]: 'toString' } }));
t('bilinmeyen durum ayıklanır', !rol('mac', 'console.log(JSON.stringify(d.devirDurumu().notlar))').includes('toString'));
// 19. Soru: wrap_up "ask" ve soru kutusu; wrap_up sonucu gelmeden tur bitmiş sayılmaz
const tq = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
  U('başla', { origin: { kind: 'human' } }), A([{ type: 'tool_use', id: 'w2', name: 'mcp__ccd_turn__wrap_up', input: { recap: 'r', ask: 'Yayımlayayım mı?' } }]),
  U([{ type: 'tool_result', tool_use_id: 'w2', content: 'ok' }])])})))`));
t('wrap_up sorusu nota girer', tq.soru === 'Yayımlayayım mı?');
t('wrap_up sonucu gelmeden tur sürüyor', !tb([A([{ type: 'tool_use', id: 'w3', name: 'mcp__ccd_turn__wrap_up', input: {} }])]));

// 21. Budama: Mac yalnız sonuçlanmış ve 30 günden eski notunu siler; Windows kaynağı gitmiş eski kaydı siler
{
  const eski = notKoy({ yazildi: new Date(Date.now() - 40 * 864e5).toISOString() });
  const eskiAma = notKoy({ yazildi: new Date(Date.now() - 40 * 864e5).toISOString() });
  winTur(); // ikisi de aktarılır
  fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').replace(new RegExp(`^- \\[ \\](.*${etiket(eski.id)})$`, 'm'), '- [x]$1'));
  winTur(); // eski → işlendi; eskiAma → aktarıldı
  rol('mac', 'd.devirTuru({ odalar: [] })');
  const kalan = fs.readdirSync(MACDIR).map(f => { try { return JSON.parse(fs.readFileSync(path.join(MACDIR, f), 'utf8')).id; } catch { return null; } });
  t('Mac: işlenmiş eski not budanır', !kalan.includes(eski.id));
  t('Mac: henüz işlenmemiş eski not kalır', kalan.includes(eskiAma.id));
  // kaynak bir gün önce de yok görülmüş: ikinci günde budanır
  const k2 = JSON.parse(fs.readFileSync(kayitYolu, 'utf8')); k2[eski.id].t = Date.now() - 40 * 864e5; k2[eski.id].kaynakYok = Date.now() - 2 * 864e5; fs.writeFileSync(kayitYolu, JSON.stringify(k2));
  winTur();
  t('Windows: kaynağı gitmiş eski kayıt budanır', !alinan()[eski.id] && !!alinan()[eskiAma.id]);
}
// 22. Kurtarma: kayıt yok ve paylaşılan onay bozuk → aktarım bekler (yeniden teslim yok)
{
  const onay = path.join(KOK, 'paylasim', 'islenen', 'windows.json');
  const onayYedek = fs.readFileSync(onay, 'utf8');
  const kayitYedek = fs.readFileSync(kayitYolu, 'utf8');
  const islenmisSay = gelenSay(etiket(n1.id));
  fs.rmSync(kayitYolu); fs.writeFileSync(onay, '{"yarım');
  winTur();
  t('kayıt yok + onay bozuk → teslim yok', gelenSay(etiket(n1.id)) === islenmisSay && !fs.existsSync(kayitYolu));
  // Kayıt yok, onay sağlam ama odalar.json okunamıyor → aktarılmış kayıt "oda-yok" ile ezilmez
  fs.writeFileSync(onay, onayYedek);
  const eslemeYolu = path.join(KOK, 'odalar.json'), eslemeYedek = fs.readFileSync(eslemeYolu, 'utf8');
  fs.writeFileSync(eslemeYolu, '{"yarım');
  winTur();
  t('eşleme yokken geri kurulan teslim korunur', alinan()[n9.id]?.durum === 'aktarildi');
  fs.writeFileSync(eslemeYolu, eslemeYedek); fs.writeFileSync(kayitYolu, kayitYedek); winTur();
}
// 23. Budama: Mac klasörü okunamazsa Windows budamaz
{
  const nb = notKoy(); winTur();
  fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').replace(new RegExp(`^- \\[ \\](.*${etiket(nb.id)})$`, 'm'), '- [x]$1'));
  winTur();
  fs.rmSync(path.join(MACDIR, fs.readdirSync(MACDIR).find(f => f.includes(nb.mesaj.slice(0, 8))))); // Mac budamış gibi
  const k3 = JSON.parse(fs.readFileSync(kayitYolu, 'utf8'));
  const hedef = k3[nb.id]?.durum === 'islendi' && k3[nb.id].kaynak ? [nb.id] : null;
  if (hedef) {
    k3[hedef[0]].t = Date.now() - 40 * 864e5; fs.writeFileSync(kayitYolu, JSON.stringify(k3));
    fs.chmodSync(MACDIR, 0o000);
    winTur();
    fs.chmodSync(MACDIR, 0o755);
    t('klasör okunamazken budama yok', !!alinan()[hedef[0]]);
  } else t('budama testi için kayıt bulunamadı', false);
}
// 24. Pano notu: yerel sıra kaydı yazılamasa da başarı (yeniden gönderim çift not doğurmasın)
{
  const yayinYolu = path.join(GECICI, 'mac-yerel', 'veri', 'devir-yayin.json');
  fs.rmSync(yayinYolu, { force: true }); fs.mkdirSync(yayinYolu); // dosya yerine klasör: yazma hata verir
  const r = JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuDus(${JSON.stringify({ id: ODA.id, ad: ODA.ad })}, 'tek not')))`));
  t('sıra kaydı yazılamasa da not başarılı', r[0] === 200 && !!r[1].satir);
  fs.rmSync(yayinYolu, { recursive: true });
}
// 25. Tur bitişi ve soru ayrıntıları
t('hatalı wrap_up sonucu turu kapatmaz', !tb([A([{ type: 'tool_use', id: 'w9', name: 'mcp__ccd_turn__wrap_up', input: {} }]), U([{ type: 'tool_result', tool_use_id: 'w9', is_error: true, content: 'x' }])]));
{
  const tq2 = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
    U('rapor', { origin: { kind: 'human' } }), A([{ type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'PDF mi?' }] } }]),
    U([{ type: 'tool_result', tool_use_id: 'q1', content: 'PDF' }]), A([{ type: 'text', text: 'PDF hazır.' }])])})))`));
  t('cevaplanmış soru kutusu bekleyen soru sayılmaz', tq2.soru === null);
}
// 27. İsteklere uygulamanın sistem metni karışmaz
{
  const tq3 = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
    U([{ type: 'text', text: 'bu bilgisayar mac' }, { type: 'text', text: '<system-reminder>Linked sessions now…</system-reminder>' }], { origin: { kind: 'human' } }),
    A([{ type: 'text', text: 'Tamam.' }])])})))`));
  t('sistem metni isteğe girmez', tq3.istekler[0] === 'bu bilgisayar mac');
}
// 28. Tur 4: Windows yol ayracı, onay şeması, bozuk oda kaydı, soru cevabı, başarısız özet, sistem metni, tekrar gönderim
{
  // Kurtarmada Windows biçimli yol ("gelen\x.md") da tanınır
  const onay = path.join(KOK, 'paylasim', 'islenen', 'windows.json');
  const nw = notKoy(); winTur();
  const o = JSON.parse(fs.readFileSync(onay, 'utf8')); o.dosyalar[nw.id] = o.dosyalar[nw.id].replace('/', '\\'); fs.writeFileSync(onay, JSON.stringify(o));
  fs.rmSync(kayitYolu); winTur(); winTur(); winTur(); winTur();
  t('kurtarmada "gelen\\x.md" yolu tanınır (silindi sayılmaz)', alinan()[nw.id]?.durum === 'aktarildi' && alinan()[nw.id]?.dosya?.startsWith('gelen/'));
  // Kayıt yok + onay {} (devirler yok) → beklenir
  const kayit = fs.readFileSync(kayitYolu, 'utf8'), onayHam = fs.readFileSync(onay, 'utf8');
  fs.rmSync(kayitYolu); fs.writeFileSync(onay, '{}');
  const ns = notKoy(); winTur();
  t('kayıt yok + şemasız onay → teslim yok', gelenSay(etiket(ns.id)) === 0);
  fs.writeFileSync(kayitYolu, kayit); fs.writeFileSync(onay, onayHam); winTur();
  // Oda listesinde bozuk kayıt ([null]) aktarımı durdurmaz
  const ey = path.join(KOK, 'odalar.json'), eh = fs.readFileSync(ey, 'utf8'), ej = JSON.parse(eh);
  ej.odalar.unshift(null); fs.writeFileSync(ey, JSON.stringify(ej));
  const nb2 = notKoy(); winTur();
  t('bozuk oda kaydı varken diğer notlar aktarılır', gelenSay(etiket(nb2.id)) === 1);
  fs.writeFileSync(ey, eh);
  // Soru kutusuna verilen cevap istek olarak nota girer
  const tc = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
    A([{ type: 'tool_use', id: 'k1', name: 'AskUserQuestion', input: { questions: [{ question: 'Kabul mü?' }] } }]),
    U([{ type: 'tool_result', tool_use_id: 'k1', content: 'Evet' }]), A([{ type: 'text', text: 'Kabul edildi.' }])])})))`));
  t('soru kutusu cevabı istek olur', tc.istekler.some(x => x.includes('Kabul mü?') && x.includes('Evet')));
  // Başarısız wrap_up'ın özeti ve sorusu nota girmez
  const tw = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
    U('yayımla', { origin: { kind: 'human' } }), A([{ type: 'tool_use', id: 'w5', name: 'mcp__ccd_turn__wrap_up', input: { recap: 'ESKI', ask: 'Yayımlayayım mı?' } }]),
    U([{ type: 'tool_result', tool_use_id: 'w5', is_error: true, content: 'x' }]), A([{ type: 'text', text: 'Yayınlamadan arşivledim.' }])])})))`));
  t('başarısız wrap_up özeti ve sorusu kullanılmaz', tw.ozet !== 'ESKI' && tw.soru === null);
  // Sistem etiketi aynı blokta gerçek istekle → istek korunur; kullanıcının XML örneği silinmez
  const tsx = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
    U([{ type: 'text', text: '<system-reminder>x</system-reminder> raporu bitir <item>kritik</item>' }], { origin: { kind: 'human' } }), A([{ type: 'text', text: 'Tamam.' }])])})))`));
  t('aynı bloktaki istek ve XML örneği korunur', tsx.istekler[0] === 'raporu bitir <item>kritik</item>');
  // Aynı istek kimliğiyle ikinci gönderim yeni not yazmaz
  const ik = crypto.randomUUID();
  const gonder = () => JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuDus(${JSON.stringify({ id: ODA.id, ad: ODA.ad })}, 'tekrar', ${JSON.stringify(ik)})))`))[1].satir;
  const sayi = () => fs.readdirSync(MACDIR).length;
  const once = sayi(), id1 = gonder(), id2 = gonder();
  t('aynı istek kimliği → tek not', id1 === id2 && sayi() === once + 1);
  // Oda yokken gelen iptal: hiç teslim edilmeyen not iptal olur
  const nx = notKoy({ tur: 'not', oda: 'cg-hic-yok', ozet: 'x' }); winTur();
  fs.mkdirSync(path.join(KOK, 'paylasim', 'iptal', 'mac'), { recursive: true });
  fs.writeFileSync(path.join(KOK, 'paylasim', 'iptal', 'mac', `${etiket(nx.id).slice(7, 19)}.json`), JSON.stringify({ id: nx.id }));
  winTur();
  t('oda yokken iptal → iptal', alinan()[nx.id]?.durum === 'iptal');
  // Mac klasörü o an yoksa (ENOENT) Windows budamaz
  const k4 = JSON.parse(fs.readFileSync(kayitYolu, 'utf8'));
  const eski = Object.keys(k4).find(id => k4[id].durum === 'islendi' && k4[id].kaynak);
  if (eski) { k4[eski].t = Date.now() - 40 * 864e5; fs.writeFileSync(kayitYolu, JSON.stringify(k4)); }
  fs.renameSync(MACDIR, MACDIR + '.gizli'); winTur(); fs.renameSync(MACDIR + '.gizli', MACDIR);
  t('Mac klasörü görünmezken budama yok', !eski || !!alinan()[eski]);
}
// 29. Mac "silindi" notunu budamaz (yönetici görmemiş olabilir)
{
  const ns2 = notKoy({ yazildi: new Date(Date.now() - 40 * 864e5).toISOString() });
  const onay = path.join(KOK, 'paylasim', 'islenen', 'windows.json');
  const o = JSON.parse(fs.readFileSync(onay, 'utf8')); o.devirler[ns2.id] = 'silindi'; fs.writeFileSync(onay, JSON.stringify(o));
  rol('mac', 'd.devirTuru({ odalar: [] })');
  t('Mac silindi notunu budamaz', fs.readdirSync(MACDIR).some(f => f.includes(ns2.mesaj.slice(0, 8))));
}
// 30. Aynı oturumun aynı anda gelen notları tek satırda birleşir; [x] hepsini işler; kurtarmada temsilci bilinir
{
  const ot = `local_${crypto.randomUUID()}`;
  const g1 = notKoy({ oturum: ot, istekler: ['bir'], dosyalar: ['x.md'], ozet: 'ilk' });
  const g2 = notKoy({ oturum: ot, istekler: ['iki'], dosyalar: ['y.md'], ozet: 'orta' });
  const g3 = notKoy({ oturum: ot, istekler: ['üç'], dosyalar: ['x.md'], ozet: 'SON', soru: 'Bitti mi?' });
  const tek = notKoy({ istekler: ['başka'] });
  winTur();
  const satirlar = fs.readFileSync(GELEN, 'utf8').split('\n').filter(l => l.includes(etiket(g3.id)));
  t('aynı oturumun 3 notu tek satır', satirlar.length === 1 && gelenSay(etiket(g1.id)) === 0 && gelenSay(etiket(g2.id)) === 0);
  t('birleşik satır: son özet, 3 tur, bütün dosyalar, soru', /3 tur/.test(satirlar[0]) && /SON/.test(satirlar[0]) && /x\.md, y\.md/.test(satirlar[0]) && /Bitti mi\?/.test(satirlar[0]));
  t('başka oturumun notu ayrı satır', gelenSay(etiket(tek.id)) === 1);
  t('grubun hepsi yöneticide', [g1, g2, g3].every(n => alinan()[n.id]?.durum === 'aktarildi'));
  // Kayıt kaybolur, onaydan geri kurulur: temsilci bilindiği için grup "silindi" olmaz
  fs.rmSync(kayitYolu); winTur(); winTur(); winTur(); winTur();
  t('kurtarmada birleşik grup yöneticide kalır', [g1, g2, g3].every(n => alinan()[n.id]?.durum === 'aktarildi'));
  fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').replace(new RegExp(`^- \\[ \\](.*${etiket(g3.id)})$`, 'm'), '- [x]$1'));
  winTur();
  t('[x] → grubun hepsi işlendi', [g1, g2, g3].every(n => alinan()[n.id]?.durum === 'islendi'));
}
// 31. Tur 5: önceki notta yayımlanmış sorunun cevabı; eski kayıt biçimi; şemasız onay; silindi yeniden gönder; aynı kimlik farklı metin
{
  const tk = JSON.parse(rol('mac', `const tum = ${JSON.stringify([
      A([{ type: 'tool_use', id: 'k9', name: 'AskUserQuestion', input: { questions: [{ question: 'Kabul mü?' }] } }]),
      U([{ type: 'tool_result', tool_use_id: 'k9', content: 'Evet' }]), A([{ type: 'text', text: 'Kabul edildi.' }])])};
    console.log(JSON.stringify(d._test.taslakCikar(tum.slice(1), tum)))`));
  t('önceki notta yayımlanan sorunun cevabı nota girer', tk.istekler.some(x => x.includes('Kabul mü?') && x.includes('Evet')));
  const te = JSON.parse(rol('mac', `console.log(JSON.stringify(d._test.taslakCikar(${JSON.stringify([
    U([{ type: 'text', text: '<system-reminder>x</system-reminder> eski biçim istek' }]), A([{ type: 'text', text: 'Tamam.' }])])})))`));
  t('kökensiz eski kayıtta istek tanınır', te.istekler[0] === 'eski biçim istek');
  // Şemasız onay (devirler dizi) + kayıt yok → beklenir
  const onay = path.join(KOK, 'paylasim', 'islenen', 'windows.json'), oh = fs.readFileSync(onay, 'utf8'), kh = fs.readFileSync(kayitYolu, 'utf8');
  fs.rmSync(kayitYolu); fs.writeFileSync(onay, '{"devirler":[]}');
  const nd = notKoy(); winTur();
  t('devirler dizi → teslim yok', gelenSay(etiket(nd.id)) === 0);
  fs.writeFileSync(kayitYolu, kh); fs.writeFileSync(onay, oh); winTur();
  // Silindi notu Mac'ten yeniden gönderilir; silindi olmayan gönderilmez
  const nsil = (() => { const n = notKoy({ makine: 'mac' }); return n; })();
  winTur();
  const o2 = JSON.parse(fs.readFileSync(onay, 'utf8')); o2.devirler[nsil.id] = 'silindi'; fs.writeFileSync(onay, JSON.stringify(o2));
  const ry = JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuYenidenGonder(${JSON.stringify(nsil.id)})))`));
  t('silindi not yeniden gönderilir (yeni kimlik)', ry[0] === 200 && ry[1].satir !== nsil.id);
  winTur(); winTur();
  t('yeniden gönderilen not yöneticiye düşer', gelenSay(etiket(ry[1].satir)) === 1);
  const rn = JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuYenidenGonder(${JSON.stringify(nd.id)})))`));
  t('silindi olmayan not yeniden gönderilmez', rn[0] === 409);
  // Aynı istek kimliği, farklı metin → ayrı not
  const ik2 = crypto.randomUUID();
  const g = m => JSON.parse(rol('mac', `console.log(JSON.stringify(d.macNotuDus(${JSON.stringify({ id: ODA.id, ad: ODA.ad })}, ${JSON.stringify(m)}, ${JSON.stringify(ik2)})))`))[1].satir;
  t('aynı kimlik, düzeltilmiş metin → yeni not', g('ilk metin') !== g('düzeltilmiş metin'));
  // Windows budaması: kaynak bir kez eksik görünürse silmez, iki ayrı günde yoksa siler
  const nb3 = notKoy(); winTur();
  fs.writeFileSync(GELEN, fs.readFileSync(GELEN, 'utf8').replace(new RegExp(`^- \\[ \\](.*${etiket(nb3.id)})$`, 'm'), '- [x]$1')); winTur();
  const kf = fs.readdirSync(MACDIR).find(f => f.includes(nb3.mesaj.slice(0, 8)));
  fs.renameSync(path.join(MACDIR, kf), path.join(GECICI, kf)); // listede görünmüyor
  const k5 = JSON.parse(fs.readFileSync(kayitYolu, 'utf8')); k5[nb3.id].t = Date.now() - 40 * 864e5; fs.writeFileSync(kayitYolu, JSON.stringify(k5));
  winTur();
  t('kaynak bir kez eksik → kayıt silinmez', !!alinan()[nb3.id] && !!alinan()[nb3.id].kaynakYok);
  fs.renameSync(path.join(GECICI, kf), path.join(MACDIR, kf));
}
// 26. Bozuk oda eşlemesi: son sağlam kopya kullanılır
{
  const K3 = path.join(GECICI, 'esleme-bozuk'); fs.mkdirSync(K3);
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K3, f));
  fs.writeFileSync(path.join(K3, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ id: 'a', ad: 'A', kat: '01', klasorler: [], oturumlar: [] }] }));
  const kod = `const fs = await import('node:fs'); const t = await import(${JSON.stringify(pathToFileURL(path.join(K3, 'topla.mjs')).href)});
    const y = ${JSON.stringify(path.join(K3, 'odalar.json'))}; const s = []; s.push(t.topla().odalar.length);
    fs.writeFileSync(y, JSON.stringify({ odalar: [null] })); const v1 = t.topla(); s.push(v1.odalar.length, v1.saglik.uyarilar[0]?.startsWith('odalar.json'));
    fs.writeFileSync(y, '{"yarım'); const v2 = t.topla(); s.push(v2.odalar.length);
    fs.writeFileSync(y, JSON.stringify({ odalar: [{ id: 'b', ad: 'B', kat: '01', klasorler: [null], oturumlar: [] }] })); const v3 = t.topla(); s.push(v3.odalar.length, v3.odalar[0]?.id);
    fs.writeFileSync(y, JSON.stringify({ odalar: [{ id: 'c', ad: null, kat: '01', klasorler: [], oturumlar: [], durumDosyasi: 42 }] })); const v4 = t.topla(); s.push(v4.odalar[0]?.id);
    console.log(JSON.stringify(s));`;
  const r = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', kod], { encoding: 'utf8', env: { ...process.env, OFIS_YEREL: path.join(GECICI, 'esleme-yerel') } }).trim().split('\n').at(-1));
  t('bozuk oda kaydı → son sağlam eşleme + uyarı', r[1] === r[0] && r[2] === true);
  t('ardından yarım dosya → yine son sağlam eşleme', r[3] === r[0]);
  t('klasorler: [null] → son sağlam eşleme', r[4] === r[0] && r[5] === 'a');
  t('ad: null, durumDosyasi: 42 → son sağlam eşleme', r[6] === 'a');
}
// 32. Windows → Mac: yöneticinin son turları paylasim/yonetici/<oda>.md'ye yazılır (en yeni üstte; değişmezse yeniden yazılmaz)
{
  const K4 = path.join(GECICI, 'yonetici-ozeti'); fs.mkdirSync(K4);
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'devir.mjs', 'kisi.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K4, f));
  const cwd = 'D:\\OneDrive - Kurum\\Tez';
  fs.writeFileSync(path.join(K4, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ id: 'cg-tez', ad: 'Tez', kat: '03', klasorler: [cwd], oturumlar: [], durumDosyasi: 'durum/03 Tez.md' }] }));
  const ev = path.join(GECICI, 'ev'), depo = path.join(GECICI, 'LocalAppData2', 'Claude-Data', 'h', 'claude-code-sessions', 'a', 'b');
  fs.mkdirSync(depo, { recursive: true });
  const cli = crypto.randomUUID(), sid = 'local_' + crypto.randomUUID();
  const simdi = Date.now();
  fs.writeFileSync(path.join(depo, `${sid}.json`), JSON.stringify({ sessionId: sid, cliSessionId: cli, title: '👑 03 Tez · Yönetici', cwd, lastActivityAt: simdi, createdAt: simdi - 3600e3 }));
  const kayitKlasoru = path.join(ev, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(kayitKlasoru, { recursive: true });
  const z = dk => new Date(simdi - dk * 60e3).toISOString();
  const satirlar = [
    { type: 'user', uuid: 'u1', timestamp: z(60), origin: { kind: 'human' }, message: { content: 'giriş bölümünü düzelt' } },
    { type: 'assistant', uuid: 'a1', timestamp: z(58), message: { content: [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: 'D:\\OneDrive - Kurum\\Tez\\giris.docx' } }] } },
    { type: 'assistant', uuid: 'a2', timestamp: z(57), message: { content: [{ type: 'text', text: 'Giriş düzeltildi.' }] } },
    { type: 'user', uuid: 'u2', timestamp: z(10), origin: { kind: 'human' }, message: { content: 'kaynakçayı kontrol et' } },
    { type: 'assistant', uuid: 'a3', timestamp: z(9), message: { content: [{ type: 'tool_use', id: 'w1', name: 'mcp__ccd_turn__wrap_up', input: { recap: 'Kaynakça tamam, 2 künye eksik.', ask: 'Eksikleri ekleyeyim mi?' } }] } },
    { type: 'user', uuid: 'u3', timestamp: z(9), message: { content: [{ type: 'tool_result', tool_use_id: 'w1', content: 'ok' }] } },
  ];
  fs.writeFileSync(path.join(kayitKlasoru, `${cli}.jsonl`), satirlar.map(x => JSON.stringify(x)).join('\n') + '\n');
  const pay = path.join(GECICI, 'yonetici-paylasim');
  const calistir = () => execFileSync(process.execPath, ['--input-type=module', '-e', `const t = await import(${JSON.stringify(pathToFileURL(path.join(K4, 'topla.mjs')).href)}); const d = await import(${JSON.stringify(pathToFileURL(path.join(K4, 'devir.mjs')).href)}); d._test.yoneticiOzetleri(t.topla(), Date.now());`],
    { encoding: 'utf8', env: { ...process.env, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(GECICI, 'yonetici-yerel'), OFIS_PAYLASIM: pay, LOCALAPPDATA: path.join(GECICI, 'LocalAppData2'), HOME: ev, USERPROFILE: ev } }); // Windows'ta os.homedir() USERPROFILE'ı okur
  calistir();
  const oz = path.join(pay, 'yonetici', '03 Tez.md');
  const ic = fs.existsSync(oz) ? fs.readFileSync(oz, 'utf8') : '';
  t('yönetici özeti yazılır', ic.includes('👑 03 Tez · Yönetici'));
  t('en yeni tur üstte, özet ve soru', ic.indexOf('kaynakçayı kontrol et') < ic.indexOf('giriş bölümünü düzelt') && ic.includes('2 künye eksik') && ic.includes('Eksikleri ekleyeyim mi?'));
  t('ilk turun değişen dosyası', /Değişen: giris\.docx/.test(ic));
  const mt = fs.statSync(oz).mtimeMs; calistir();
  t('değişmeyen özet yeniden yazılmaz', fs.statSync(oz).mtimeMs === mt);
}
// 20. Windows oda eşlemesi eskisi gibi tam yol (sürücü dahil); kök odası alt klasörü kapsar
{
  const K2 = path.join(GECICI, 'win-esleme'); fs.mkdirSync(K2);
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K2, f));
  const oda = (id, k) => ({ id, ad: id, kat: '03', klasorler: [k], durumDosyasi: null, oturumlar: [] });
  fs.writeFileSync(path.join(K2, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [oda('D-tez', 'D:\\OneDrive - Kurum\\Tez'), oda('E-tez', 'E:\\OneDrive - Kurum\\Tez'), oda('kok', 'F:\\OneDrive - Kurum')] }));
  const depo = path.join(GECICI, 'LocalAppData', 'Claude-Data', 'h', 'claude-code-sessions', 'a', 'b'); fs.mkdirSync(depo, { recursive: true });
  const oturum = (id, cwd) => fs.writeFileSync(path.join(depo, `local_${id}.json`), JSON.stringify({ sessionId: `local_${id}`, title: 'x', cwd, lastActivityAt: Date.now(), createdAt: Date.now() }));
  oturum('00000000-0000-0000-0000-00000000000e', 'E:\\OneDrive - Kurum\\Tez\\bolum1');
  oturum('00000000-0000-0000-0000-00000000000d', 'D:\\OneDrive - Kurum\\Tez');
  oturum('00000000-0000-0000-0000-00000000000f', 'F:\\OneDrive - Kurum\\Baska');
  const cikti = execFileSync(process.execPath, ['--input-type=module', '-e', `const t = await import(${JSON.stringify(pathToFileURL(path.join(K2, 'topla.mjs')).href)}); const v = t.topla(); console.log(JSON.stringify(Object.fromEntries(v.odalar.map(o => [o.id, o.oturumlar.map(s => s.id.slice(-1))]))))`],
    { encoding: 'utf8', env: { ...process.env, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(GECICI, 'win-esleme-yerel'), LOCALAPPDATA: path.join(GECICI, 'LocalAppData') } });
  const o = JSON.parse(cikti.trim().split('\n').at(-1));
  t('Windows: E: oturumu E: odasına', o['E-tez']?.join() === 'e');
  t('Windows: D: oturumu D: odasına', o['D-tez']?.join() === 'd');
  t('Windows: OneDrive kökü odası alt klasörü kapsar', o['kok']?.join() === 'f');
}

// Kitaplık: bib ayrıştırma, eşleme birleştirme, kapak yolu süzgeci ve ÜAK toplamı (geçici site klasöründe)
{
  const SITE = path.join(GECICI, 'site'); fs.mkdirSync(path.join(SITE, 'images', 'kapak'), { recursive: true });
  fs.writeFileSync(path.join(SITE, 'yayinlar.bib'), `% yorum @book{yorumda, title={X}}
@book{k1,
  author = {Soyad, Ad and İkinci, Kişi},
  title = {İç {Ayraçlı} Başlık},
  year = 2020,
  url = {javascript:alert(1)},
  isbn = "978-1"
}
@book{k2, title={Rafsız}, year={2021}}
@book{yarim, title={Kapanmamış {ayraç, year=2020}
@book{k4, title={Kapanışsız kayıt}, year=2020
@book{k3, title = "Tırnak {\"} içi" # { ek}, year={2023}}
@article{m1, title={Makale}, journal={Dergi}, volume={3}, pages={1--9}, year={2022}, url={https://ornek.org/m}}
@book{../kotu, title={Kötü}}
`);
  fs.writeFileSync(path.join(SITE, 'images', 'kapak', 'k1.jpg'), 'x');
  fs.writeFileSync(path.join(SITE, 'images', 'kapak', 'm1.jpg'), 'x');
  const ESL = path.join(GECICI, 'kitaplik.json');
  fs.writeFileSync(ESL, '\uFEFF' + JSON.stringify({ raflar: [{ id: 'kitaplar', ad: 'Kitaplar', bolumler: [{ id: 'a' }, { id: 'a' }] }, { id: 'kitaplar' }, { id: 'makaleler', ad: 'Makaleler' }],
    yayinlar: { k1: { raf: 'kitaplar', kisaAd: 'K', uak: 'ortak' }, constructor: { raf: 'kitaplar' }, bos: null, k3: { raf: 'kitaplar' }, m1: { raf: 'makaleler', kapaksiz: true }, yok1: { raf: 'kitaplar' }, k2: { raf: 'bilinmeyen' } },
    ortakUak: { ortak: { madde: '4-d', puan: 5 } } }));
  fs.copyFileSync(path.join(KAYNAK, 'kitaplik.mjs'), path.join(KOK, 'kitaplik.mjs'));
  const kb = `const k = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'kitaplik.mjs')).href)}); const v = k.kitaplikVerisi();
    console.log(JSON.stringify({ v, bib: Object.keys(k.bibAyristir(require('fs').readFileSync(k.BIB, 'utf8'))), kp: [k.kapakYolu('k1') ? 1 : 0, k.kapakYolu('m1') ? 1 : 0, k.kapakYolu('../kotu') ? 1 : 0, k.kapakYolu('yok1') ? 1 : 0] }));`;
  const r = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); ${kb}`],
    { encoding: 'utf8', env: { ...process.env, OFIS_SITE: SITE, OFIS_KITAPLIK: ESL } }).trim());
  const k1 = r.v.yayinlar.find(y => y.anahtar === 'k1');
  t('kitaplık: yorumdaki ve geçersiz anahtarlı kayıt alınmaz', r.bib.join() === 'k1,k2,k4,k3,m1');
  t('kitaplık: iç ayraç, kişi adı, sayı ve tırnak alanı', k1?.baslik === 'İç Ayraçlı Başlık' && k1.yazarlar.join() === 'Ad Soyad,Kişi İkinci' && k1.yil === 2020 && k1.isbn === '978-1');
  t('kitaplık: http olmayan bağlantı atılır', k1?.bag === null);
  t('kitaplık: ortak puan karşılığı bağlanır', k1?.uak?.madde === '4-d' && k1.uak.puan === 5);
  t('kitaplık: künyesiz, rafı tanınmayan ve prototip adlı yayın rafa girmez', r.v.yayinlar.length === 3 && r.v.eksik.join() === 'constructor,yok1');
  t('kitaplık: BOM\'lu eşleme okunur, yinelenen raf/bölüm tekilleşir', !r.v.hata && r.v.raflar.length === 2 && r.v.raflar[0].bolumler.length === 1);
  { const kb2 = `const k = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'kitaplik.mjs')).href)}); console.log(JSON.stringify(k.bibAyristir(process.env.BIBM)));`;
    const bm = '@book{a1, title =\n  @book{a2, title={İkinci}}\n@book{a3, title={X} #\n@book{a4, title={Dördüncü}}';
    const p2 = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', kb2], { encoding: 'utf8', env: { ...process.env, BIBM: bm }, stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    t('kitaplık: yarım alan girintili sonraki kaydı yutmaz', p2.a2?.title === 'İkinci' && p2.a4?.title === 'Dördüncü' && !p2.a1 && !p2.a3); }
  t('kitaplık: tırnak içi ayraç ve # birleştirme', r.v.yayinlar.find(y => y.anahtar === 'k3')?.baslik === 'Tırnak \" içi ek');
  t('kitaplık: kapak yalnız kapaklı kayıtlı anahtara', r.kp.join() === '1,0,0,0');

  const tees = ['t1', 't2', 't3', 't4', 't5', 't6'];
  const tezler = ['g1', 'g2', 'g3', 'g4'];
  const yayinlar = Object.fromEntries([
    ...tees.map(ad => [ad, { raf: 'kitaplar', uak: 'tees' }]),
    ...tezler.map(ad => [ad, { raf: 'kitaplar', uak: { madde: '3-g', puan: 3 } }]),
    ['d1', { raf: 'kitaplar', uak: { madde: '3-d', puan: 17 } }],
  ]);
  const bibYaz = adlar => fs.writeFileSync(path.join(SITE, 'yayinlar.bib'), adlar.map(ad => `@book{${ad}, title={${ad}}}`).join('\n'));
  bibYaz(Object.keys(yayinlar));
  const ortakUak = { tees: { madde: '4-d', puan: 5, enAzKayit: 3 } };
  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'kitaplar' }], yayinlar,
    ortakUak, uakKurallari: { sinirlar: [
      // Dosyada madde sınırı önce yazılsa da hesap alt grup sınırıyla başlar.
      { ad: 'Madde 3 toplamı', onEk: '3', enCok: 20 },
      { ad: '3-g ve 3-h birlikte', maddeler: ['3-g', '3-h'], enCok: 5 },
    ] } }));
  const puanBetigi = `const k = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'kitaplik.mjs')).href)}); console.log(JSON.stringify(k.kitaplikVerisi().uakToplam));`;
  const puanOku = () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', puanBetigi],
    { encoding: 'utf8', env: { ...process.env, OFIS_SITE: SITE, OFIS_KITAPLIK: ESL } }).trim());
  const puan = puanOku();
  const madde4 = puan?.maddeler.find(m => m.madde === '4');
  t('kitaplık: altı ortak yayın toplamda tek kalem ve 5 puan', madde4?.sayilan === 5 && madde4.kalemler.length === 1 && madde4.kalemler[0].anahtarlar.join() === tees.join());
  const madde3 = puan?.maddeler.find(m => m.madde === '3');
  t('kitaplık: dört 3-g 12 puandan 5’e, madde 3 toplamı 22 puandan 20’ye kırpılır',
    madde3?.ham === 29 && madde3.sayilan === 20 && madde3.sinir === 20 && madde3.kalemler.length === 5 && puan.toplam === 25 &&
    puan.notlar.length === 2 && puan.notlar[0].startsWith('3-g ve 3-h birlikte:') && puan.notlar[0].includes('7 puan') &&
    puan.notlar[1].startsWith('Madde 3 toplamı:') && puan.notlar[1].includes('2 puan'));

  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'kitaplar' }], ortakUak,
    yayinlar: Object.fromEntries(tees.map(ad => [ad, yayinlar[ad]])) }));
  bibYaz(tees.slice(0, 2));
  const ikiTees = puanOku(), ikiKalem = ikiTees?.maddeler[0]?.kalemler[0];
  t('kitaplık: iki geçerli TEES kaydı → gerekçeli 0 puan', ikiTees?.toplam === 0 && ikiKalem?.puan === 0 &&
    ikiKalem.anahtarlar.length === 2 && ikiKalem.not?.includes('En az 3 geçerli kayıt'));
  bibYaz(tees.slice(0, 3));
  const ucTees = puanOku(), ucKalem = ucTees?.maddeler[0]?.kalemler[0];
  t('kitaplık: üç geçerli TEES kaydı → 5 puan', ucTees?.toplam === 5 && ucKalem?.puan === 5 && ucKalem.anahtarlar.length === 3);
  // Ortak grupta doğrulanmamış üye: eşik yalnız doğrulanmış üyelerle denetlenir (ilk üye olmasa da)
  const teesYaz = (dogrulanmayan, ek = {}) => fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'kitaplar' }], ortakUak: { tees: { ...ortakUak.tees, ...ek } },
    yayinlar: Object.fromEntries(tees.map(ad => [ad, { ...yayinlar[ad], ...(dogrulanmayan.includes(ad) ? { dogrulanmadi: true } : {}) }])) }));
  teesYaz(['t2']);
  const ucBir = puanOku(), ucBirKalem = ucBir?.maddeler[0]?.kalemler[0];
  t('kitaplık: üç TEES kaydından biri (ilki değil) doğrulanmamış → grup bekliyor', ucBir?.toplam === 0 && ucBirKalem?.puan === 0 &&
    ucBirKalem.bekleyen === 5 && ucBir.bekleyenPuan === 5 && ucBirKalem.dogrulanmayan.join() === 't2' && ucBirKalem.not.includes('doğrulanmış'));
  bibYaz(tees.slice(0, 4));
  const dortBir = puanOku(), dortBirKalem = dortBir?.maddeler[0]?.kalemler[0];
  t('kitaplık: dört TEES kaydından biri doğrulanmamış → üç doğrulanmış eşiği karşılar, 5 puan', dortBir?.toplam === 5 && dortBirKalem?.puan === 5 &&
    !dortBirKalem.bekleyen && dortBirKalem.uyari?.includes('eşiğe sayılmadı'));
  teesYaz(['t1']); bibYaz(tees.slice(0, 2));
  const ikiBir = puanOku(), ikiBirKalem = ikiBir?.maddeler[0]?.kalemler[0];
  t('kitaplık: ilk üyesi doğrulanmamış grup eşik altında → bekleyen sıfırlanır', ikiBir?.toplam === 0 && ikiBirKalem?.puan === 0 &&
    ikiBirKalem.bekleyen === undefined && ikiBir.bekleyenPuan === 0 && ikiBirKalem.not.includes('En az 3 geçerli kayıt'));
  teesYaz([], { temkinli: 'Tezle örtüşebilir.' }); bibYaz(tees.slice(0, 3));
  const temkin = puanOku()?.maddeler[0]?.kalemler[0];
  t('kitaplık: temkinli ortak grup nedeniyle işaretlenir', temkin?.temkinli === 'Tezle örtüşebilir.' && temkin.bekleyen === 5 && temkin.puan === 0);

  const bildiri = { raf: 'bildiriler', toplanti: 'sempozyum', uak: { madde: '8-b', puan: 3 } };
  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'bildiriler' }], yayinlar: { b1: bildiri, b2: bildiri } }));
  bibYaz(['b1', 'b2']);
  const bildiriPuani = puanOku(), bildiriKalemleri = bildiriPuani?.maddeler[0]?.kalemler ?? [];
  t('kitaplık: aynı toplantıdan iki 8-b bildirisi → 3 puan', bildiriPuani?.toplam === 3 &&
    bildiriKalemleri.some(k => k.puan === 3) && bildiriKalemleri.some(k => k.puan === 0 && k.not?.includes('Aynı toplantı')));

  // Doktora sonrası alt toplamı: madde 3 hiç girmez, 'once' girmez, madde 8 tavanı alt kümeye ayrıca uygulanır
  const b = (donem, puan = 3) => ({ raf: 'bildiriler', donem, uak: { madde: '8-b', puan } });
  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'bildiriler' }],
    yayinlar: { s1: b('sonra'), s2: b('sonra'), o1: b('once'), o2: b('once'), d1: { ...b('sonra'), dogrulanmadi: true }, t1: { raf: 'bildiriler', donem: 'sonra', uak: { madde: '3-d', puan: 5 } } },
    uakKurallari: { sinirlar: [{ ad: 'Madde 8 toplamı', onEk: '8', enCok: 10 }] } }));
  bibYaz(['s1', 's2', 'o1', 'o2', 'd1', 't1']);
  const donemPuani = puanOku();
  // Madde 8 tavanı (10) dört bildiriyle doludur: doğrulanmamış bildirinin "kabul edilirse" puanı da 0'a kırpılır
  t('kitaplık: doktora sonrası alt toplamı madde 3 ve öncesini dışarıda bırakır; doğrulanmamış kalem toplama girmez',
    donemPuani?.toplam === 15 && donemPuani.sonrasi === 6 && donemPuani.donemsiz === 0 && donemPuani.bekleyenPuan === 0);
  // eşit puanlı aynı toplantı: doktora sonrası kayıt seçilir
  fs.writeFileSync(ESL, JSON.stringify({ raflar: [{ id: 'bildiriler' }], yayinlar: { a1: { ...b('once'), toplanti: 'x' }, a2: { ...b('sonra'), toplanti: 'x' } } }));
  bibYaz(['a1', 'a2']);
  const esit = puanOku();
  t('kitaplık: aynı toplantıda eşit puanda doktora sonrası çalışma sayılır', esit?.toplam === 3 && esit.sonrasi === 3);
}

// Bilgisayar kipi testleri, sunucunun gerçek istek işleyicisini geçici kopyada çalıştırır.
const yeniNot = 'Bilgisayar kipi deneme notu';
const oda = { id: 'deneme', ad: 'Deneme', kat: '03', klasorler: [], oturumlar: [], durumDosyasi: 'durum/deneme.md' };
function panodaNot(kip, makine, { nabizYasi = kip === 'tek' && !makine ? null : 0, platform = 'darwin', agacDenemesi = false, sonraKisi = null, kendiNabizYasi = null, karsiEk = {}, kisiEk = {} } = {}) {
  const kok = fs.mkdtempSync(path.join(GECICI, `${kip}-`));
  const ev = path.join(kok, 'ev'), paylasim = path.join(kok, 'paylasim');
  const yerelMakine = makine ?? (platform === 'darwin' ? 'mac' : 'windows');
  const karsi = yerelMakine === 'mac' ? 'windows' : 'mac';
  fs.mkdirSync(paylasim, { recursive: true });
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) {
    fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  }
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: kip, ...kisiEk }));
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [oda] }));
  const karsiDosya = path.join(paylasim, `${karsi}.json`), kendiDosya = path.join(paylasim, `${yerelMakine}.json`);
  const kendiOnceki = kendiNabizYasi === null ? null : new Date(Date.now() - kendiNabizYasi * 60_000).toISOString();
  if (kendiOnceki) fs.writeFileSync(kendiDosya, JSON.stringify({ makine: yerelMakine, guncellendi: kendiOnceki, odalar: [] }));
  if (nabizYasi !== null) fs.writeFileSync(karsiDosya, JSON.stringify({
    guncellendi: new Date(Date.now() - nabizYasi * 60_000).toISOString(), odalar: [{ id: oda.id, son: Date.now() }], ...karsiEk,
  }));
  // Durağan dosya denemesi: arayuz/ içindeki düz dosya sunulur, dışarıya giden sembolik bağ sunulmaz.
  fs.mkdirSync(path.join(kok, 'arayuz'));
  fs.writeFileSync(path.join(kok, 'arayuz', 'deneme.html'), '<p>deneme</p>');
  fs.writeFileSync(path.join(kok, 'gizli.html'), '<p>gizli</p>');
  let bagVar = false; try { fs.symlinkSync(path.join(kok, 'gizli.html'), path.join(kok, 'arayuz', 'bag.html')); bagVar = true; } catch {} // Windows'ta izin gerekebilir
  const agac = path.join(kok, 'veri', 'agac.json');
  if (agacDenemesi) {
    fs.mkdirSync(path.dirname(agac), { recursive: true });
    fs.mkdirSync(path.join(kok, 'durum'));
    fs.writeFileSync(agac, JSON.stringify({ [oda.id]: { evre: 'filiz', durumEvre: 'filiz', asildi: false } }));
    fs.writeFileSync(path.join(kok, oda.durumDosyasi), 'evre: cicek\n');
  }
  const betik = `import http from 'node:http';
    import fs from 'node:fs';
    import altSurec from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    import { Readable } from 'node:stream';
    Object.defineProperty(process, 'platform', { value: ${JSON.stringify(platform)} });
    // Dinleme soketi açmadan sunucunun gerçek istek işleyicisini çalıştır.
    let sunucu;
    http.Server.prototype.listen = function () { sunucu = this; return this; };
    // Bellek ölçümü için işletim sistemi komutu çalıştırma.
    altSurec.execFile = (_komut, _argumanlar, _ayar, tamam) => queueMicrotask(() => tamam(new Error('Bellek ölçümü kapalı.')));
    syncBuiltinESMExports();
    const zamanla = setInterval;
    globalThis.setInterval = (...a) => zamanla(...a).unref();
    await import(${JSON.stringify(pathToFileURL(path.join(kok, 'sunucu.mjs')).href)});
    await new Promise(setImmediate); // açılıştaki dakikalık tur tamamlansın
    const m = await import(${JSON.stringify(pathToFileURL(path.join(kok, 'makine.mjs')).href)});
    function istek(url, govde) {
      const gelen = Readable.from([JSON.stringify(govde ?? {})]);
      Object.assign(gelen, { url, method: govde ? 'POST' : 'GET',
        headers: { host: 'localhost:3737', origin: 'http://localhost:3737', 'content-type': 'application/json' } });
      return new Promise(coz => {
        let kod;
        sunucu.emit('request', gelen, { setHeader() {}, writeHead(k) { kod = k; }, end(ham) { coz([kod, ham]); } });
      });
    }
    const [kod, ham] = await istek('/not', { oda: ${JSON.stringify(oda.id)}, metin: ${JSON.stringify(yeniNot)} });
    const cevap = JSON.parse(ham);
    const [, veri] = await istek('/veri.json');
    const agac = ${JSON.stringify(agac)};
    const asildi = fs.existsSync(agac) ? JSON.parse(fs.readFileSync(agac, 'utf8')).deneme?.asildi : null;
    const [evreKod] = await istek('/evre', { oda: ${JSON.stringify(oda.id)}, evre: 'filiz' });
    const gelenYolu = ${JSON.stringify(path.join(kok, 'gelen', 'deneme.md'))};
    const gelenVardi = fs.existsSync(gelenYolu);
    const gelen = gelenVardi ? fs.readFileSync(gelenYolu, 'utf8') : '';
    let geriKod, aktarilan;
    if (${JSON.stringify(sonraKisi)}) {
      // kisi.json sonradan değişir (ör. yazıcı seçilir); çalışan süreç yeni seçimi diskten okur
      fs.writeFileSync(${JSON.stringify(path.join(kok, "kisi.json"))}, JSON.stringify({ bilgisayarlar: ${JSON.stringify(kip)}, ...${JSON.stringify(kisiEk)}, ...${JSON.stringify(sonraKisi)} }));
      const d = await import(${JSON.stringify(pathToFileURL(path.join(kok, 'devir.mjs')).href)});
      for (let i = 0; i < 3; i++) d.devirTuru({ odalar: [] });
      aktarilan = fs.existsSync(gelenYolu) ? fs.readFileSync(gelenYolu, 'utf8') : '';
    } else {
      [geriKod] = await istek('/not-geri', { oda: ${JSON.stringify(oda.id)}, satir: cevap.satir });
    }
    const geriAlindi = fs.existsSync(gelenYolu) && !fs.readFileSync(gelenYolu, 'utf8').includes(cevap.satir);
    const [nesneKod] = await istek('/not', { oda: ${JSON.stringify(oda.id)}, metin: { x: 1 } });
    const [htmlKod] = await istek('/deneme.html');
    const [bagKod] = await istek('/bag.html');
    console.log(JSON.stringify({ kod, cevap, evreKod, gelen, gelenVardi, geriKod, geriAlindi, asildi, aktarilan, devir: JSON.parse(veri).devir, saglik: JSON.parse(veri).saglik?.uyarilar ?? [], yerel: m.YEREL, nesneKod, htmlKod, bagKod }));`;
  const sonuc = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: makine, OFIS_YEREL: undefined, OFIS_PAYLASIM: paylasim,
      OFIS_NOT_BEKLE_MS: '0', OFIS_PORT: '3737', HOME: ev, USERPROFILE: ev } }).trim().split('\n').at(-1));
  const devirKlasoru = path.join(paylasim, 'devir', yerelMakine);
  const dosyalar = fs.existsSync(devirKlasoru) ? fs.readdirSync(devirKlasoru) : [];
  const notlar = dosyalar.map(f => JSON.parse(fs.readFileSync(path.join(devirKlasoru, f), 'utf8')));
  return { ...sonuc, notlar, ozetYazildi: fs.existsSync(kendiDosya), kendiOnceki, bagVar,
    kendiNabizJson: fs.existsSync(kendiDosya) ? JSON.parse(fs.readFileSync(kendiDosya, 'utf8')) : null,
    kendiNabiz: fs.existsSync(kendiDosya) ? JSON.parse(fs.readFileSync(kendiDosya, 'utf8')).guncellendi : null,
    kayitliEvre: fs.existsSync(agac) ? JSON.parse(fs.readFileSync(agac, 'utf8'))[oda.id]?.evre : null,
    macYolu: sonuc.yerel === path.join(ev, 'Library', 'Application Support', 'Ofis') };
}
{
  const tek = panodaNot('tek', undefined, { kisiEk: { tekYazici: 'mac' } });
  t('tek bilgisayar + Mac: /not gelen dosyasına yazar', tek.kod === 200 && tek.cevap.dosya === 'gelen/deneme.md' && tek.gelen.includes(yeniNot));
  t('tek bilgisayar + Mac: kendi özeti yazılır, devir notu ve karşı bilgisayar şeridi yok', !tek.notlar.length && tek.ozetYazildi && tek.devir === null);
  t('tek bilgisayar + Mac: yerel yol korunur, evre yazılır ve not geri alınır',
    tek.macYolu && tek.evreKod === 200 && tek.kayitliEvre === 'filiz' && tek.geriKod === 200 && tek.geriAlindi);
  const iki = panodaNot('iki');
  t('iki bilgisayar + Mac: /not devre yazar ve gelen dosyası boş kalır', iki.kod === 200 && !iki.gelen && iki.notlar.length === 1 && iki.notlar[0].ozet === yeniNot);
  t('iki bilgisayar + Mac: evreyi ana bilgisayar yazar ve karşı bilgisayar bilgisi gelir', iki.evreKod === 409 && iki.ozetYazildi && iki.devir?.karsi?.odalar[0]?.id === oda.id);
  const ayar = panodaNot('tek', 'mac');
  t('OFIS_MAKINE=mac tek bilgisayar ayarına üstün gelir', ayar.macYolu && ayar.kod === 200 && !ayar.gelen && ayar.notlar[0]?.ozet === yeniNot);
  t('iki bilgisayar kipi: nabızda tek kip işaretleri yok (eski düzen)', iki.kendiNabizJson && !('askida' in iki.kendiNabizJson) && !('ana' in iki.kendiNabizJson));
  t('/not: metin metin değilse 400', tek.nesneKod === 400 && iki.nesneKod === 400);
  t('durağan dosya: arayuz/ içindeki dosya sunulur, dışarıya giden sembolik bağ sunulmaz', tek.htmlKod === 200 && (!tek.bagVar || tek.bagKod === 404));
}

// --- Kişisel bilgi taraması (cekirdege-aktar.mjs) ---
{
  const { tara } = await import('./cekirdege-aktar.mjs');
  const { spawnSync } = await import('node:child_process');
  const kaynak = path.join(GECICI, 'tarama-kaynak'), depo = path.join(GECICI, 'tarama-depo');
  fs.mkdirSync(path.join(kaynak, 'site'), { recursive: true }); fs.mkdirSync(depo);
  const soyad = 'Masalkuzgun', adres = 'https://github.com/masalkuzgun/deneme';
  fs.writeFileSync(path.join(kaynak, 'kisi.json'), JSON.stringify({
    yollar: { site: 'site' }, tarama: { yasak: [soyad], serbest: ['Kâğıt Oyunu'], depoAdresi: adres },
  }));
  fs.writeFileSync(path.join(kaynak, 'odalar.json'), '{}');
  fs.writeFileSync(path.join(kaynak, 'site', 'yayinlar.bib'), '@book{u1, title = {{Mâvî Gölgeler}: Çınar Kırları}}');
  fs.writeFileSync(path.join(kaynak, 'kitaplik.json'), JSON.stringify({
    yayinlar: { u1: { kisaAd: 'Kum Saati' }, u2: { kisaAd: 'Kâğıt Oyunu' }, u3: { kisaAd: 'İki Oyun' } },
  }));
  const dosya = path.join(depo, 'ornek.txt');
  const yaz = metin => fs.writeFileSync(dosya, metin);
  const taraMetin = async metin => { yaz(metin); return (await tara(depo, kaynak)).bulgular; };

  const telefonlar = [
    ['+90', '(312)', '275-48-16'].join(' '),
    ['0312', '275', '48', '16'].join('.'),
    ['+44', '20', '7946', '0958'].join('-'),
  ];
  t('tarama: cep/sabit ve uluslararası telefon yazımları yakalanır',
    (await taraMetin(telefonlar.join('\n'))).filter(b => b.tur === 'telefon').length === telefonlar.length);
  t('tarama: sürüm, tarih, saat damgası, renk ve port telefon sayılmaz',
    !(await taraMetin('v1.2.305  09.02.2026  2026-11-29T01:23:45.000+03:00  #036dc9  localhost:3737')).length);
  const github = 'ghp_' + 'Ab3Cd4Ef5Gh6Jk7Lm8Np9Qr0St1Uv2Wx3Yz4';
  t('tarama: uydurma GitHub tokenı yakalanır', (await taraMetin(github)).some(b => b.tur === 'GitHub tokenı'));
  t('tarama: Bib başlığı ve ana başlık farklı yazımlarda yakalanır',
    (await taraMetin('MAVI_GOlgeler: Cinar Kirlari\nmavi-golgeler')).some(b => b.eslesen === 'mavi golgeler: cinar kirlari') &&
    (await taraMetin('MAVIGOlgeler')).some(b => b.eslesen === 'mavigolgeler'));
  t('tarama: kitaplık kısa adı yakalanır, serbest yazım atlanır',
    (await taraMetin('KUM.SAATI\nKAGITOYUNU\nIKIOYUN')).map(b => b.eslesen).join() === 'kum saati,ikioyun');
  t('tarama: tam depo adresi serbest, yanındaki kullanıcı adı yakalanır',
    !(await taraMetin([adres, adres + '.git', adres + '/'].join(' '))).length &&
    (await taraMetin(`${adres} ${soyad}`)).length === 1 &&
    (await taraMetin(adres + '-baska')).length === 1);
  yaz('');
  fs.writeFileSync(path.join(depo, 'LICENSE'), `Copyright (c) 2026 ${soyad}\nMIT\n`);
  t('tarama: LICENSE telif satırı serbest', !(await tara(depo, kaynak)).bulgular.length);

  fs.writeFileSync(path.join(depo, 'iz.bin'), `\0${soyad}\0`);
  fs.writeFileSync(path.join(depo, 'iz.svg'), `<text>${soyad}</text>`);
  const vendor = path.join(depo, 'arayuz', 'vendor');
  fs.mkdirSync(vendor, { recursive: true });
  fs.writeFileSync(path.join(vendor, 'iz.txt'), soyad);
  t('tarama: SVG ve NUL içeren dosya okunur, vendor içeriği atlanır',
    (await tara(depo, kaynak)).bulgular.map(b => b.yer).join() === 'iz.bin:1,iz.svg:1');

  const git = (...a) => execFileSync('git', ['-C', depo, ...a]);
  git('init', '-q', '--template=');
  fs.writeFileSync(path.join(depo, '.git', 'ofis-kaynak'), kaynak);
  git('add', '--', 'ornek.txt');
  git('-c', 'user.name=x', '-c', 'user.email=x@example.com', '-c', 'core.hooksPath=.git/kanca-yok', 'commit', '-qm', 'deneme');
  const indeks = () => spawnSync(process.execPath, [path.join(KAYNAK, 'araclar', 'cekirdege-aktar.mjs'), '--indeks', depo], { encoding: 'utf8' });
  yaz(soyad);
  git('add', '--', 'ornek.txt');
  yaz('');
  const yasak = indeks();
  t('tarama: --indeks çalışma kopyası temiz olsa da staged bulguda 1 döner', yasak.status === 1 && yasak.stdout.includes('ornek.txt:1'));
  git('reset', '-q', 'HEAD', '--', 'ornek.txt');
  yaz(soyad);
  t('tarama: --indeks bulgu yalnız çalışma kopyasındaysa 0 döner', indeks().status === 0);

  const betik = path.join(KAYNAK, 'araclar', 'cekirdege-aktar.mjs');
  // Windows'ta git os.devNull'u (\\.\nul) yapılandırma dosyası olarak okuyamıyor: boş bir geçici dosya kullanılır
  const bosGitAyari = path.join(GECICI, 'bos.gitconfig'); fs.writeFileSync(bosGitAyari, '');
  const gitOrtami = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: bosGitAyari };
  for (const ad of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG_COUNT',
    'GIT_CONFIG_PARAMETERS', 'OFIS_TARAMA_KISISIZ']) delete gitOrtami[ad];

  function dosyaYaz(klasor, ad, icerik) {
    const yol = path.join(klasor, ad);
    fs.mkdirSync(path.dirname(yol), { recursive: true });
    fs.writeFileSync(yol, icerik);
    return yol;
  }
  const kisiYaz = (klasor, kisi) => dosyaYaz(klasor, 'kisi.json', JSON.stringify(kisi));
  const kaynakYaz = (depo, kaynak) => dosyaYaz(depo, path.join('.git', 'ofis-kaynak'), kaynak);
  const betikKopyala = hedef => dosyaYaz(hedef, path.join('araclar', 'cekirdege-aktar.mjs'), fs.readFileSync(betik));
  function kurTarama(ad) {
    const kok = path.join(GECICI, 'tarama-denemeleri', ad);
    const depo = path.join(kok, 'depo'), kaynak = path.join(kok, 'kaynak');
    fs.mkdirSync(depo, { recursive: true });
    kisiYaz(kaynak, { tarama: { yasak: [soyad] } });
    return { kok, depo, kaynak };
  }
  const depoGit = (depo, args, secenek) => execFileSync('git', ['-C', depo, ...args], {
    encoding: 'utf8', env: gitOrtami, ...secenek,
  }).trim();
  const calistir = (args, { komut = betik, env = gitOrtami } = {}) =>
    spawnSync(process.execPath, [komut, ...args], { encoding: 'utf8', env });
  const yerler = sonuc => sonuc.bulgular.map(b => b.yer);
  const ayni = (gercek, beklenen) => gercek.length === beklenen.length &&
    gercek.every((deger, i) => deger === beklenen[i]);
  const ornekEposta = ['uydurma', 'fixture.invalid'].join('@');

  const denemeler = [
    ['ham indeks, sembolik bağ, alt modül ve alternatif indeks', () => {
      const { depo, kaynak } = kurTarama('ham-indeks');
      const git = (args, secenek) => depoGit(depo, args, secenek);
      git(['init', '-q', '--template=']);
      git(['-c', 'user.name=Deneme', '-c', 'user.email=x@example.com',
        'commit', '-qm', 'deneme', '--allow-empty', '--no-gpg-sign']);
      kaynakYaz(depo, kaynak);
      dosyaYaz(depo, '.gitattributes', 'kodlama.txt text working-tree-encoding=UTF-16LE eol=crlf\nfiltre.txt filter=deneme\n');
      git(['config', 'filter.deneme.smudge', 'printf temiz']);
      git(['add', '.gitattributes']);

      const env = { ...gitOrtami, GIT_INDEX_FILE: path.join(depo, '.git', 'alternatif') };
      const secenek = { env };
      git(['read-tree', 'HEAD'], secenek);
      git(['add', '.gitattributes'], secenek);
      const blob = input => git(['hash-object', '-w', '--stdin'], { input });
      const ekle = (mod, sha, ad) => git(['update-index', '--add', '--cacheinfo', mod, sha, ad], secenek);
      const iz = blob(soyad + '\n');
      ekle('100644', iz, 'kodlama.txt');
      ekle('100644', iz, 'filtre.txt');
      ekle('120000', blob('./' + soyad + '/hedef'), 'bag.txt');
      ekle('160000', git(['rev-parse', 'HEAD']), soyad + '-altmodul');
      // Windows dosya adlarında sekme ve satır sonu kullanılamaz.
      const siraDisi = process.platform === 'win32' ? 'boşluk ve çizgi.txt' : 'sekme\tve\nsatir.txt';
      ekle('100644', blob(Buffer.from(' '.repeat(1024 * 1024 + 10) + '\n\0' + soyad)), siraDisi);

      const normal = calistir(['--indeks', depo]);
      const alternatif = calistir(['--indeks', depo], { env });
      return normal.status === 0 && alternatif.status === 1 &&
        ['kodlama.txt:1', 'filtre.txt:1', 'bag.txt:1', siraDisi + ':2'].every(yer => alternatif.stdout.includes(yer)) &&
        !alternatif.stdout.includes('altmodul');
    }],
    ['zorunlu kaynak, kişisiz tarama ve aktarımda eksik kişi dosyası', () => {
      const { kok, depo, kaynak } = kurTarama('zorunlu-kaynak');
      depoGit(depo, ['init', '-q', '--template=']);
      kisiYaz(depo, {});
      const indeks = secenek => calistir(['--indeks', depo], secenek);
      const kaynakEksik = () => {
        const sonuc = indeks();
        return sonuc.status === 1 &&
          /Hata:.*\.git\/ofis-kaynak dosyasına Ofis klasörünüzün tam yolunu yazın/.test(sonuc.stderr);
      };
      const eksikSonuclar = [kaynakEksik()];
      kaynakYaz(depo, path.join(kaynak, 'yok'));
      eksikSonuclar.push(kaynakEksik());
      kaynakYaz(depo, kaynak);
      fs.rmSync(path.join(kaynak, 'kisi.json'));
      eksikSonuclar.push(kaynakEksik());
      dosyaYaz(kaynak, 'kisi.json', '{');
      eksikSonuclar.push(kaynakEksik());

      const env = { ...gitOrtami, OFIS_TARAMA_KISISIZ: '1' };
      const temiz = indeks({ env });
      dosyaYaz(depo, 'not.txt', ornekEposta + '\n' + soyad);
      depoGit(depo, ['add', '--', 'not.txt']);
      const bulgu = indeks({ env });
      const tarama = calistir(['--tara', depo]);
      const komut = betikKopyala(path.join(kok, 'aktarim'));
      const hedef = path.join(kok, 'yeni');
      const aktar = calistir(['--hedef', hedef], { komut, env });
      return eksikSonuclar.every(Boolean) && temiz.status === 0 && /^Uyarı:.*Genel kalıplarla/.test(temiz.stderr) &&
        bulgu.status === 1 && bulgu.stdout.includes('not.txt:1 · e-posta') && !bulgu.stdout.includes('yasak sözcük ·') &&
        tarama.status === 1 && aktar.status === 1 && /kisi\.json okunamadı/.test(aktar.stderr) && !fs.existsSync(hedef);
    }],
    ['dolu hedef her zaman korunur (zorla da), boş hedefe aktarılır', () => {
      const { kok, depo, kaynak } = kurTarama('aktarim-hedefi');
      const komut = betikKopyala(kaynak);
      dosyaYaz(kaynak, 'sunucu.mjs', '// deneme');
      fs.mkdirSync(path.join(kaynak, 'arayuz', 'vendor'), { recursive: true });
      const koru = dosyaYaz(depo, '.koru', 'dokunma');
      const aktar = (hedef, ...args) => calistir(['--hedef', hedef, ...args], { komut });
      const durdu = aktar(depo);
      const korundu = fs.existsSync(koru) && fs.readFileSync(koru, 'utf8') === 'dokunma';
      const zorlandi = aktar(depo, '--zorla');
      const bos = path.join(kok, 'bos');
      fs.mkdirSync(bos);
      const bosAktarim = aktar(bos);
      return durdu.status === 1 && durdu.stderr.includes('hedef bir git deposu değil ve boş değil; içeriği silinirdi') &&
        korundu && zorlandi.status === 1 && fs.existsSync(koru) && bosAktarim.status === 0;
    }],
    ['Unicode ayırıcılar ve kısa sözcüğün harf sınırı', async () => {
      const { depo, kaynak } = kurTarama('unicode-sinir');
      kisiYaz(kaynak, { ad: 'Zuv', tarama: { yasak: ['Mavi Bulut'] } });
      dosyaYaz(depo, 'not.txt', ['Zuv2026', '2026Zuv', 'AzuvA', '𐐨Zuv', 'Zuv𐐨', 'Zuv2A',
        'Mavi—_·Bulut', 'Mavi –_.Bulut', 'Mavi\tBulut'].join('\n'));
      return ayni(yerler(await tara(depo, kaynak)), [1, 2, 6, 8, 9].map(i => 'not.txt:' + i));
    }],
    ['kalıplar içeriği atlanan dosyanın adında da aranır', async () => {
      const { depo, kaynak } = kurTarama('atlanan-dosya-adi');
      const ad = ornekEposta + '.png';
      dosyaYaz(depo, path.join('arayuz', 'vendor', ad), soyad);
      const { bulgular } = await tara(depo, kaynak);
      return bulgular.length === 1 && bulgular[0].yer === `arayuz/vendor/${ad} (dosya adı)` && bulgular[0].tur === 'e-posta';
    }],
    ['depo adresinin iki yanındaki kesin sınırlar', async () => {
      const { depo, kaynak } = kurTarama('depo-adresi');
      const adres = `https://example.test/${soyad.toLowerCase()}/depo`;
      kisiYaz(kaynak, { tarama: { yasak: [soyad], depoAdresi: adres } });
      const serbest = ['', ' ', '\t', ')', '>', ']', '"', "'", '`', '*', '.', ', ', ': ', '; ', '! ', '? ', '.git', '/', '.git/']
        .map(son => adres + son);
      const yasak = [';arsiv', '/alt', '-x', ':arsiv', ',arsiv', '.arsiv', '!arsiv', '?arsiv', '}', '[', '_', '=', 'a', '0', '..']
        .map(son => adres + son);
      yasak.push(...['a', 'ı', '9', '_', '.', '-'].map(on => on + adres));
      dosyaYaz(depo, 'not.txt', [...serbest, '(' + adres, ...yasak].join('\n'));
      return ayni(yerler(await tara(depo, kaynak)), yasak.map((_, i) => 'not.txt:' + (serbest.length + i + 2)));
    }],
    ['tırnaksız kabuk değerleri ve örnekler', async () => {
      const { depo, kaynak } = kurTarama('kabuk-degerleri');
      const deger = 'Ab1Cd2Ef3Gh4Ij5K';
      const bulgulu = ['APP_API_KEY', 'APIKEY_PART', 'MY_TOKEN_2', 'MY_SECRET', 'PASSWORD_HASH']
        .map((ad, i) => (i % 2 ? '  export ' : '') + ad + '=' + deger);
      bulgulu.push('token = "' + deger + '"');
      const temiz = ['my_token=' + deger, 'other TOKEN=' + deger, 'PASSWORD=abc', 'FLAG=' + deger,
        'SECRET=<UZUN_YER_TUTUCU>', 'TOKEN=prefixYOURexample7', 'API_KEY=prefixxxxexample7', 'APIKEY=prefixChangeme_1234'];
      dosyaYaz(depo, 'not.env', [...bulgulu, ...temiz].join('\n'));
      const sonuc = await tara(depo, kaynak);
      return ayni(yerler(sonuc), bulgulu.map((_, i) => 'not.env:' + (i + 1))) &&
        sonuc.bulgular.every(b => b.tur === 'gizli alan');
    }],
    ['Bib aksanları, komutları ve kişisel bilgi içermeyen uyarı', async () => {
      const { depo, kaynak } = kurTarama('bib-uyarisi');
      const kisi = kisiYaz(kaynak, { yollar: { bib: 'deneme.bib' } });
      const bibDosyasi = dosyaYaz(kaynak, 'deneme.bib', String.raw`@book{dogru1, title={G\"{o}lge {\"o}tesi \c{s}ehir \textit{Yolu}}}
@book{dogru2, title={Gizl\i{} B'ir Y\'eni \^{a}lem \u{g}ünü}}
@book{dogru3, title="G{\"o}l \textbf{Kıyısı}"}`);
      dosyaYaz(depo, 'not.txt', "Gölge ötesi şehir yolu\nGizli B'ir Yeni âlem günü\nGöl Kıyısı\n");
      const basliklar = yerler(await tara(depo, kaynak));
      kaynakYaz(depo, kaynak);
      const uyarilar = [null, 'ayrıştırılamayan içerik', '@book{ozelAnahtar, title={OzelBaslik'].map(bib => {
        if (bib === null) fs.rmSync(bibDosyasi);
        else fs.writeFileSync(bibDosyasi, bib);
        const r = calistir(['--tara', depo], { env: { ...gitOrtami, OFIS_KISI: kisi } });
        return r.status === 0 && /^Uyarı: Bib[^\n]*$/.test(r.stderr.trim()) && !/ozelAnahtar|OzelBaslik/.test(r.stderr);
      });
      return ayni(basliklar, ['not.txt:1', 'not.txt:2', 'not.txt:3']) && uyarilar.every(Boolean);
    }],
    ['yalnız arayuz/vendor içeriği atlanır', async () => {
      const { depo, kaynak } = kurTarama('vendor');
      for (const parcalar of [['arayuz', 'vendor'], ['vendor'], ['baska', 'vendor'], ['baska', 'arayuz', 'vendor']]) {
        dosyaYaz(depo, path.join(...parcalar, 'not.txt'), soyad);
      }
      return ayni(yerler(await tara(depo, kaynak)), ['baska/arayuz/vendor/not.txt:1', 'baska/vendor/not.txt:1', 'vendor/not.txt:1']);
    }],
    ['dizi olmayan serbest ve yasak alanları atlanır', async () => {
      const { depo, kaynak } = kurTarama('gecersiz-diziler');
      kisiYaz(kaynak, { ad: soyad, tarama: { serbest: soyad, yasak: { a: 'Baskakuzgun' } } });
      dosyaYaz(depo, 'not.txt', soyad + '\nBaskakuzgun');
      return ayni(yerler(await tara(depo, kaynak)), ['not.txt:1']);
    }],
  ];
  for (const [ad, dene] of denemeler) {
    let sonuc = false;
    try { sonuc = await dene(); }
    catch (hata) { console.error(hata.message); }
    t('tarama: ' + ad, sonuc);
  }
}

// --- Tek kip: sabit yazıcı zorunlu (Codex 2. tur, 1) ---
{
  // Yazıcı seçilmemiş: iki bilgisayar da yazmaz (nabızla rol seçimi yok), sağlık şeridi ve devir şeridi uyarır
  for (const platform of ['darwin', 'win32']) {
    const ad = platform === 'darwin' ? 'Mac' : 'Windows';
    const secimsiz = panodaNot('tek', undefined, { platform, agacDenemesi: true });
    t(`tek kip (${ad}), tekYazici yok, öbürü kapalı: gelen/ ve evre yazılmaz, not devir notu olur`, secimsiz.kod === 200 && !secimsiz.gelenVardi &&
      secimsiz.notlar[0]?.ozet === yeniNot && secimsiz.notlar[0]?.tekKip === true && secimsiz.evreKod === 409 && secimsiz.asildi === false);
    t(`tek kip (${ad}), tekYazici yok: sağlık şeridi ve devir şeridi seçimi ister, nabız askıda`, secimsiz.saglik.some(u => /yazacak bilgisayar seçilmemiş/.test(u)) &&
      /seçilmemiş/.test(secimsiz.devir?.uyari ?? '') && secimsiz.kendiNabizJson?.askida === true && secimsiz.kendiNabizJson?.yazici === null);
  }
  // Rol değişimi: yazıcı, öbürünün son nabzı "yazıyorum" diyorsa beklemede kalır (nabız taze olmasa da, eşiğe dek)
  const bekle = (nabizYasi, karsiEk, platform = 'win32') => panodaNot('tek', undefined, { platform, nabizYasi, karsiEk, agacDenemesi: true,
    kisiEk: { tekYazici: platform === 'darwin' ? 'mac' : 'windows' } });
  const taze = bekle(1, { kip: 'tek', ana: true, askida: false });
  t('tekYazici windows, Mac nabzı taze ve yazıyor: Windows yazmaz, not devir notu olur, sağlık şeridi uyarır', taze.kod === 200 && !taze.gelenVardi &&
    taze.notlar[0]?.ozet === yeniNot && taze.evreKod === 409 && taze.saglik.some(u => /bıraktığını onaylamadı/.test(u)) && taze.kendiNabizJson?.askida === true &&
    taze.kendiNabizJson?.yazici === 'windows');
  const ikiSaat = bekle(120, { kip: 'tek', ana: true, askida: false });
  t('tekYazici windows, Mac nabzı 2 saatlik ve yazıyor: Windows yine bekler (nabız eskidi diye iki yazıcı olmaz)', !ikiSaat.gelenVardi && ikiSaat.notlar[0]?.ozet === yeniNot);
  const yediSaat = bekle(7 * 60, { kip: 'tek', ana: true, askida: false });
  t('tekYazici windows, Mac nabzı 7 saatlik ve yazıyor: kendiliğinden devralınmaz (Mac eşitlemesi durmuş hâlde yazıyor olabilir)', !yediSaat.gelenVardi && yediSaat.notlar[0]?.ozet === yeniNot &&
    yediSaat.saglik.some(u => /tekDevral/.test(u)));
  const onaysiz = bekle(1, { kip: 'tek', ana: true, askida: true, yazici: 'mac' });
  t('tekYazici windows, Mac askıda ama başka bir seçimi (yazici: mac) okumuş: bırakma onayı sayılmaz, Windows bekler', !onaysiz.gelenVardi && onaysiz.notlar[0]?.ozet === yeniNot);
  const durdu = bekle(1, { kip: 'tek', ana: true, askida: true, yazici: 'windows' });
  t('tekYazici windows, Mac nabzı askıda: Windows yazar, uyarı yazıcıyı söyler', durdu.gelen.includes(yeniNot) && !durdu.notlar.length && durdu.evreKod === 200 &&
    durdu.devir?.askida === false && /yalnız bu bilgisayar \(Windows\)/.test(durdu.devir?.uyari ?? '') && !durdu.saglik.some(u => /hâlâ/.test(u)));
  const eskiWin = bekle(1, {}, 'darwin');
  t('tekYazici mac, Windows nabzı işaretsiz (iki kip ya da eski sürüm, Windows yazar): Mac bekler', !eskiWin.gelenVardi && eskiWin.notlar[0]?.ozet === yeniNot &&
    /Windows'un son nabzı ortak dosyalara yazdığını/.test(eskiWin.devir?.uyari ?? ''));
  const ikiMac = bekle(1, {}, 'win32');
  t('tekYazici windows, Mac nabzı işaretsiz (iki kipte Mac yazmaz): Windows yazar', ikiMac.gelen.includes(yeniNot) && !ikiMac.notlar.length);
  // Yazıcı sonradan seçilince bekleyen devir notu bir kez aktarılır
  const gecis = panodaNot('tek', undefined, { sonraKisi: { tekYazici: 'mac' } });
  t('tekYazici sonradan seçilince bekleyen devir notu bir kez aktarılır', !gecis.gelenVardi &&
    gecis.aktarilan.split('\n').filter(satir => satir.includes(yeniNot)).length === 1);
  // Çalışan süreç kisi.json'daki yeni seçimi görür: eski yazıcı durur ve nabzına askida:true yazar; yeni yazıcı bunu görünce yazar
  const { sonuc: rd } = tekRol('win32', `
    const once = m.ortakYazabilir();
    fs.writeFileSync(path.join(KOK, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac', not: 'yeni seçim' }));
    const sonra = m.ortakYazabilir();
    d.devirTuru({ odalar: [] });
    console.log(JSON.stringify({ once, sonra, nabiz: JSON.parse(fs.readFileSync(path.join(KOK, 'paylasim', 'windows.json'), 'utf8')) }));`);
  t('rol değişimi: çalışan eski yazıcı kisi.json değişince durur, nabzına askida:true ve yeni seçimi yazar', rd.once === true && rd.sonra === false &&
    rd.nabiz.askida === true && rd.nabiz.yazici === 'mac');
  const yeniYazici = nabiz => tekRol('darwin', `console.log(JSON.stringify(m.ortakYazabilir()))`,
    kok => fs.writeFileSync(path.join(kok, 'paylasim', 'windows.json'), JSON.stringify({ ...nabiz, guncellendi: new Date().toISOString() }))).sonuc;
  t('rol değişimi: yeni yazıcı (Mac) eski yazıcının askıya geçtiğini nabızdan görünce yazar, görmeden yazmaz',
    yeniYazici(rd.nabiz) === true && yeniYazici({ ...rd.nabiz, askida: false, yazici: 'windows' }) === false);

  const onizleme = (ham, sinir) => rol('mac', `console.log(d._test.devirOnizleme(${JSON.stringify(ham)}, ${sinir}))`);
  t('devir önizlemesi: Markdown temizlendikten sonra kısaltılır', onizleme('**kalın metin uzun**', 10) === 'kalın met…');
  t('devir önizlemesi: başlık, liste, eğik, kod ve bağlantı düz metin olur',
    onizleme('## Başlık ##\n- **Kalın ve *eğik***\n1. `a_b` [Bağlantı](https://ornek.test/(yol))', 120) === 'Başlık Kalın ve eğik a_b Bağlantı');
  t('devir önizlemesi: alıntı, çizili, çok satırlı kod/kalın/eğik ve başvuru bağlantısı düz metin olur',
    onizleme('> alıntı satırı\n> ikinci\n\n~~eski~~ yeni `çok\nsatırlı` **kalın\nsürer** ve *eğik\nde* [Metin][r1] ile [Boş][]\n\n[r1]: https://ornek.test/x "Başlık"', 200)
      === 'alıntı satırı ikinci eski yeni çok satırlı kalın sürer ve eğik de Metin ile Boş');
  t('devir önizlemesi: işaretler boş satırı aşmaz; temizlik kısaltmadan önce', onizleme('**a\n\nb** `x\n\ny`', 200) === '**a b** `x y`' &&
    onizleme('~~çok uzun çizili~~', 8) === 'çok uzu…' && onizleme('> [uzun bağlantı metni][r]\n\n[r]: https://ornek.test/', 10) === 'uzun bağl…');

  const ikiAcilis = panodaNot('iki', 'windows', { kendiNabizYasi: 3 });
  t('iki bilgisayar kipi (Windows): nabız eski düzende (açılışta yeniden yazılmaz)', ikiAcilis.kod === 200 && ikiAcilis.cevap.dosya === 'gelen/deneme.md' && ikiAcilis.evreKod === 200 && ikiAcilis.kendiNabiz === ikiAcilis.kendiOnceki);
}

// Tek kipte bir rolü (gerçek platform yollarıyla) ayrı süreçte çalıştırır: kisi.json → bilgisayarlar: "tek"
function tekRol(platform, kod, hazirla = () => {}, { kisi = {}, ortam = () => ({}) } = {}) {
  const kok = fs.mkdtempSync(path.join(GECICI, 'tekrol-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'tek', tekYazici: platform === 'darwin' ? 'mac' : 'windows', ...kisi }));
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [oda] }));
  fs.mkdirSync(path.join(kok, 'paylasim'), { recursive: true });
  hazirla(kok);
  const yukle = ad => `await import(${JSON.stringify(pathToFileURL(path.join(kok, ad)).href)})`;
  const betik = `Object.defineProperty(process, 'platform', { value: ${JSON.stringify(platform)} });
    import fs from 'node:fs'; import path from 'node:path';
    const m = ${yukle('makine.mjs')}, d = ${yukle('devir.mjs')}, tp = ${yukle('topla.mjs')};
    const KOK = ${JSON.stringify(kok)};
    ${kod}`;
  const cikti = execFileSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: undefined, OFIS_YEREL: undefined, OFIS_PAYLASIM: undefined, HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev'), ...ortam(kok) } });
  return { kok, sonuc: JSON.parse(cikti.trim().split('\n').at(-1)) };
}

// Aşıldı işareti yazılamazken bellekte bekler: A→B→A dönüşünde eski elle seçim geri gelmez; izin gelince yazılır
{
  const { sonuc } = tekRol('darwin', `
    const nabiz = askida => fs.writeFileSync(path.join(KOK, 'paylasim', 'windows.json'), JSON.stringify({ guncellendi: new Date().toISOString(), kip: 'tek', askida, yazici: 'mac', odalar: [] }));
    const durum = e => fs.writeFileSync(path.join(KOK, 'durum', 'deneme.md'), 'evre: ' + e + '\\n');
    const agacYolu = path.join(KOK, 'veri', 'agac.json');
    const evre = () => tp.topla().odalar.find(o => o.id === 'deneme')?.evre;
    const kayit = () => JSON.parse(fs.readFileSync(agacYolu, 'utf8')).deneme;
    nabiz(false);
    durum('meyve'); const b = evre();
    durum('cicek'); const a = evre();
    const yazilmadi = kayit().asildi === false;
    nabiz(true); const izinli = evre();
    console.log(JSON.stringify({ b, a, yazilmadi, izinli, asildi: kayit().asildi }));`, kok => {
    fs.mkdirSync(path.join(kok, 'veri')); fs.mkdirSync(path.join(kok, 'durum'));
    fs.writeFileSync(path.join(kok, 'veri', 'agac.json'), JSON.stringify({ deneme: { evre: 'filiz', kim: 'kullanici', durumEvre: 'cicek', asildi: false, guncellendi: '2026-01-01T00:00:00.000Z' } }));
  });
  t('aşıldı işareti: izin yokken bellekte bekler, A→B→A dönüşünde elle seçim geri gelmez', sonuc.b === 'meyve' && sonuc.a === 'cicek' && sonuc.yazilmadi);
  t('aşıldı işareti: ortak yazma izni gelince diske yazılır', sonuc.izinli === 'cicek' && sonuc.asildi === true);
}

// Tek kipte budama: kendi notları iki "islenen" dosyasına göre budanır (paylasim/devir sınırsız büyümesin)
{
  const eski = new Date(Date.now() - 40 * 864e5).toISOString();
  const notlar = ['a', 'b', 'c', 'd'].map((h, i) => ({ id: `mac:local_00000000-0000-0000-0000-000000000000:${h.repeat(8)}-0000-4000-8000-00000000000${i}`,
    dosya: `00000${i + 1}-00000000-${h.repeat(8)}.json` }));
  const { kok, sonuc } = tekRol('darwin', `d.devirTuru({ odalar: [] }); console.log(JSON.stringify(fs.readdirSync(path.join(KOK, 'paylasim', 'devir', 'mac')).sort()));`, kok => {
    const klasor = path.join(kok, 'paylasim', 'devir', 'mac'); fs.mkdirSync(klasor, { recursive: true });
    notlar.forEach((n, i) => fs.writeFileSync(path.join(klasor, n.dosya), JSON.stringify({ id: n.id, tur: 'not', tekKip: true, oda: oda.id, makine: 'mac', yazildi: i === 3 ? new Date().toISOString() : eski })));
    fs.mkdirSync(path.join(kok, 'paylasim', 'islenen'));
    // a: Windows işledi, b: Mac'in kendisi işledi, c: henüz yöneticide, d: işlendi ama yeni
    fs.writeFileSync(path.join(kok, 'paylasim', 'islenen', 'windows.json'), JSON.stringify({ devirler: { [notlar[0].id]: 'islendi', [notlar[3].id]: 'islendi' } }));
    fs.writeFileSync(path.join(kok, 'paylasim', 'islenen', 'mac.json'), JSON.stringify({ devirler: { [notlar[1].id]: 'iptal', [notlar[2].id]: 'aktarildi' } }));
  });
  t('tek kip budama: iki islenen dosyasına göre sonuçlanmış eski notlar silinir, öbürleri kalır', sonuc.join() === [notlar[2].dosya, notlar[3].dosya].join());
}

// Y1: biçimi bozuk oturum kaydı yalnız kendisini atlatır, sayılır; çoksa sağlık şeridi uyarır. Çakışma kopyası da uyarılır.
{
  const K5 = path.join(GECICI, 'bozuk-oturum'); fs.mkdirSync(K5);
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K5, f));
  fs.writeFileSync(path.join(K5, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ id: 'x', ad: 'X', kat: '03', klasorler: ['D:\\OneDrive - Kurum\\X'], durumDosyasi: null, oturumlar: [] }] }));
  const lad = path.join(GECICI, 'LocalAppData5');
  const depo = path.join(lad, 'Claude-Data', 'h', 'claude-code-sessions', 'a', 'b'); fs.mkdirSync(depo, { recursive: true });
  const pay = path.join(GECICI, 'bozuk-paylasim'); fs.mkdirSync(pay, { recursive: true });
  const yaz = (n, j) => fs.writeFileSync(path.join(depo, `local_00000000-0000-0000-0000-${String(n).padStart(12, '0')}.json`), typeof j === 'string' ? j : JSON.stringify(j));
  const iyi = n => ({ sessionId: `local_00000000-0000-0000-0000-${String(n).padStart(12, '0')}`, title: `iyi ${n}`, cwd: 'D:\\OneDrive - Kurum\\X', lastActivityAt: Date.now(), createdAt: Date.now() });
  for (let n = 1; n <= 5; n++) yaz(n, iyi(n));
  yaz(6, { ...iyi(6), lastActivityAt: new Date().toISOString() }); // ISO metin zaman: geçerli
  yaz(7, { ...iyi(7), title: 123 });
  const calistir = () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `const t = await import(${JSON.stringify(pathToFileURL(path.join(K5, 'topla.mjs')).href)}); const v = t.topla();
    const s = v.odalar.flatMap(o => o.oturumlar); console.log(JSON.stringify({ n: s.length, iso: s.find(x => x.baslik === 'iyi 6')?.sonEtkinlik, sayac: v.saglik.sayac, uyarilar: v.saglik.uyarilar }));`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(GECICI, 'bozuk-yerel'), OFIS_PAYLASIM: pay, LOCALAPPDATA: lad, HOME: path.join(GECICI, 'bozuk-ev'), USERPROFILE: path.join(GECICI, 'bozuk-ev') } }).trim().split('\n').at(-1));
  let r = null; try { r = calistir(); } catch (h) { console.error(h.message); }
  t('bozuk oturum kaydı (title sayı): topla() düşmez, kayıt atlanır ve sayılır', r?.n === 6 && r.sayac.atlanan === 1 && r.sayac.atlananNeden?.title === 1);
  t('oturum kaydı: ISO metin lastActivityAt sayıya çevrilir', typeof r?.iso === 'number' && Math.abs(r.iso - Date.now()) < 60_000);
  t('tek bozuk kayıt (toplamın %20\'sinden az) sağlık uyarısı vermez', r && !r.uyarilar.some(u => u.includes('atlandı')));
  yaz(8, { ...iyi(8), lastActivityAt: 'dün akşam' });
  yaz(9, '{"sessionId": "local_yarım');
  // OneDrive çakışma kopyası: "<ad>-<BİLGİSAYARADI>.json" asıl dosyanın yanında
  const ad = String(process.env.COMPUTERNAME || os.hostname() || '').split('.')[0];
  fs.writeFileSync(path.join(pay, 'windows.json'), '{}'); fs.writeFileSync(path.join(pay, `windows-${ad}.json`), '{}');
  r = null; try { r = calistir(); } catch (h) { console.error(h.message); }
  t('üç bozuk kayıt: topla() düşmez, sayaç 3, sağlık şeridi uyarır', r?.n === 6 && r.sayac.atlanan === 3 && r.uyarilar.some(u => u.includes('3 tanesi') && u.includes('atlandı')));
  t('çakışma kopyası sağlık şeridinde gösterilir', !ad || r?.uyarilar.some(u => u.includes('çakışma kopyası') && u.includes(`windows-${ad}.json`)));
}

// Çakışma kopyası tespiti: asıl dosyanın yanındaki "-<BİLGİSAYARADI>" ve " (n)" kopyaları; benzer adlı sıradan dosyalar değil
{
  const A = path.join(GECICI, 'cakisma', 'paylasim'), B = path.join(GECICI, 'cakisma', 'gelen');
  fs.mkdirSync(path.join(A, 'devir', 'mac'), { recursive: true }); fs.mkdirSync(B, { recursive: true });
  for (const f of ['a.md', 'a-PC1.md', 'b.md', 'b (1).md', 'c-d.md', 'e (2).md', 'f-pc2.md']) fs.writeFileSync(path.join(B, f), '');
  for (const f of ['000001-x.json', '000001-x-pc1.json']) fs.writeFileSync(path.join(A, 'devir', 'mac', f), '');
  const r = JSON.parse(rol('windows', `console.log(JSON.stringify(m.cakismaKopyalari(${JSON.stringify([A, B])}, ['PC1']).sort()))`));
  t('çakışma kopyaları: yalnız asıl dosyası olan bilgisayar adlı ve (n) kopyaları', r.join() === ['gelen/a-PC1.md', 'gelen/b (1).md', 'paylasim/devir/mac/000001-x-pc1.json'].join());
}

// Tek kip askıdayken Mac oturumlarından devir notu çıkar; ana bilgisayar (Windows) bunu gelen/'e aktarır
{
  const sid = 'local_' + crypto.randomUUID(), cli = crypto.randomUUID(), cwd = '/tmp/ofis-deneme-cwd';
  const { kok: macKok, sonuc } = tekRol('darwin', `
    fs.writeFileSync(path.join(KOK, 'paylasim', 'windows.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: [] }));
    d.devirTuru(tp.topla());
    const klasor = path.join(KOK, 'paylasim', 'devir', 'mac');
    const notlar = fs.existsSync(klasor) ? fs.readdirSync(klasor).map(f => JSON.parse(fs.readFileSync(path.join(klasor, f), 'utf8'))) : [];
    console.log(JSON.stringify({ notlar, nabiz: JSON.parse(fs.readFileSync(path.join(KOK, 'paylasim', 'mac.json'), 'utf8')), uyari: d.devirDurumu()?.uyari }));`, kok => {
    fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ ...oda, oturumlar: [sid] }] }));
    const depo = path.join(kok, 'ev', 'Library', 'Application Support', 'Claude', 'claude-code-sessions', 'a', 'b'); fs.mkdirSync(depo, { recursive: true });
    const simdi = Date.now();
    fs.writeFileSync(path.join(depo, `${sid}.json`), JSON.stringify({ sessionId: sid, cliSessionId: cli, title: 'Mac oturumu', cwd, lastActivityAt: simdi - 28 * 60e3, createdAt: simdi - 3600e3 }));
    const kk = path.join(kok, 'ev', '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(kk, { recursive: true });
    const z = dk => new Date(simdi - dk * 60e3).toISOString();
    const u = n => `0000000${n}-0000-4000-8000-000000000000`; // devir notu kimliği gerçek uuid ister
    fs.writeFileSync(path.join(kk, `${cli}.jsonl`), [
      { type: 'user', uuid: u(1), timestamp: z(30), origin: { kind: 'human' }, message: { content: 'tabloyu düzelt' } },
      { type: 'assistant', uuid: u(2), timestamp: z(29), message: { content: [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: '/tmp/tablo.md' } }] } },
      { type: 'user', uuid: u(3), timestamp: z(29), message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: 'ok' }] } },
      { type: 'assistant', uuid: u(4), timestamp: z(28), message: { content: [{ type: 'text', text: 'Tablo düzeltildi.' }] } },
    ].map(x => JSON.stringify(x)).join('\n') + '\n');
  }, { kisi: { tekYazici: 'windows' } });
  const n = sonuc.notlar.find(x => x.tur === 'devir');
  t('tek kip askıda (Mac): oturumdan devir notu çıkar (tekKip işaretli)', n?.oturum === sid && n.tekKip === true && n.istekler?.[0] === 'tabloyu düzelt');
  t('tek kip askıda (Mac): uyarı oturum özetlerinin devir notu olarak gittiğini söyler', /oturumların özetleri devir notu/.test(sonuc.uyari ?? ''));
  const { sonuc: w } = tekRol('win32', `
    for (let i = 0; i < 2; i++) d.devirTuru({ odalar: [] });
    const g = path.join(KOK, 'gelen', 'deneme.md');
    console.log(JSON.stringify({ gelen: fs.existsSync(g) ? fs.readFileSync(g, 'utf8') : '' }));`, kok => {
    fs.mkdirSync(path.join(kok, 'paylasim', 'devir', 'mac'), { recursive: true });
    fs.cpSync(path.join(macKok, 'paylasim', 'devir', 'mac'), path.join(kok, 'paylasim', 'devir', 'mac'), { recursive: true });
    fs.writeFileSync(path.join(kok, 'paylasim', 'mac.json'), JSON.stringify({ ...sonuc.nabiz, guncellendi: new Date().toISOString() }));
  });
  t('tek kip: askıdaki Mac\'in oturum notu ana bilgisayarda gelen/\'e bir kez aktarılır', w.gelen.split('\n').filter(l => l.includes("💻 Mac'te çalışıldı (Mac oturumu)")).length === 1);
  const satir = (tekKip, id = 'mac:local_00000000-0000-0000-0000-000000000000:00000000-0000-0000-0000-000000000000') =>
    rol('windows', `const j = d._test.notuDenetle(${JSON.stringify({ id, makine: 'mac', oda: 'x', tur: 'not', ozet: 'kısa not', tekKip })}); console.log(d._test.satirMetni(j))`);
  // Devir notu başlığı: "notu" ile başlayan kelime ("notunda") başlık sayılmaz; özet kelime ortasından başlamaz
  const ozetCikar = metin => JSON.parse(rol('mac', `const ts = d._test.taslakCikar([{ type: 'user', uuid: 'x1', origin: { kind: 'human' }, message: { content: 'özetle' } },
    { type: 'assistant', uuid: 'x2', message: { content: [{ type: 'text', text: ${JSON.stringify(metin)} }] } }]); console.log(JSON.stringify({ ozet: ts.ozet, bilincli: ts.bilincli }))`));
  const yanlis = ozetCikar('Bitti.\nDevir notunda bu oturumun özeti var.');
  t('devir notu başlığı: "Devir notunda…" başlık sayılmaz, özet kelime ortasından başlamaz', !yanlis.bilincli && !/^nda/.test(yanlis.ozet ?? ''));
  const dogru = [ozetCikar('Önce.\n**Devir notu:** Tablo bitti.'), ozetCikar('## Devir notu\nTablo bitti.'), ozetCikar('Devir notu: Tablo bitti.')];
  t('devir notu başlığı: "Devir notu:", "**Devir notu:**", "## Devir notu" tanınır', dogru.every(x => x.bilincli && x.ozet === 'Tablo bitti.'));
  t('tek kipte panodan not öneksiz, iki kipte "💻 Mac\'ten not" önekli', satir(true) === 'kısa not' && satir(false) === "💻 Mac'ten not: kısa not");
}

// --- C1: ileri tarihli nabız ve sabit yazıcı (tek kip) ---
{
  const taze = (dk, ek = '') => rol('windows', `const o = { guncellendi: new Date(Date.now() + ${dk} * 60_000).toISOString() }; console.log(JSON.stringify([m.nabizTaze(o), m.nabizSaatSupheli(o)${ek}]))`);
  t('nabız: 3 dk ileri tarihli nabız taze (saat payı 5 dk), şüpheli değil', taze(3) === '[true,false]');
  t('nabız: 30 dk ileri tarihli nabız taze değil, saat şüpheli', taze(30) === '[false,true]');
  t('nabız: bozuk tarih ne taze ne şüpheli', rol('windows', `console.log(JSON.stringify([m.nabizTaze({ guncellendi: 'dün' }), m.nabizSaatSupheli({ guncellendi: 'dün' }), m.nabizTaze(null)]))`) === '[false,false,false]');
  const ileri = panodaNot('tek', undefined, { nabizYasi: -30, karsiEk: { kip: 'tek', askida: true, yazici: 'mac' }, kisiEk: { tekYazici: 'mac' } });
  t('tek kip (Mac yazıcı): 30 dk ileri tarihli askıdaki Windows nabzı yazmayı engellemez, sağlık şeridi "saat şüpheli" der', ileri.kod === 200 &&
    ileri.gelen.includes(yeniNot) && !ileri.notlar.length && ileri.saglik.some(u => u.startsWith('Saat şüpheli')));
  const ileriYazan = panodaNot('tek', undefined, { nabizYasi: -30, karsiEk: { kip: 'tek', askida: false }, kisiEk: { tekYazici: 'mac' } });
  t('tek kip (Mac yazıcı): ileri tarihli ama "yazıyorum" diyen Windows nabzında Mac bekler', !ileriYazan.gelenVardi && ileriYazan.notlar[0]?.ozet === yeniNot);
  const yakin = panodaNot('tek', undefined, { nabizYasi: -3, karsiEk: { kip: 'tek', askida: true, yazici: 'mac' }, kisiEk: { tekYazici: 'mac' } });
  t('tek kip: 3 dk ileri tarihli nabızda saat uyarısı yok', yakin.gelen.includes(yeniNot) && !yakin.saglik.some(u => u.startsWith('Saat şüpheli')));
  const ikiIleri = panodaNot('iki', 'windows', { nabizYasi: -30 });
  t('iki bilgisayar kipi: ileri tarihli nabızda saat uyarısı yok (eski düzen)', ikiIleri.kod === 200 && !ikiIleri.saglik.some(u => u.startsWith('Saat şüpheli')));
  // Sabit yazıcı: nabza bakılmaz
  const macYazmaz = panodaNot('tek', undefined, { platform: 'darwin', kisiEk: { tekYazici: 'windows' } });
  t('tekYazici windows (Mac, Windows kapalı): gelen/ yazılmaz, not devir notu olur, uyarı yazıcıyı söyler', macYazmaz.kod === 200 && !macYazmaz.gelenVardi &&
    macYazmaz.notlar[0]?.ozet === yeniNot && macYazmaz.notlar[0]?.tekKip === true && macYazmaz.evreKod === 409 && /yalnız Windows yazar/.test(macYazmaz.devir?.uyari ?? '') &&
    macYazmaz.kendiNabizJson?.askida === true);
  const winYazar = panodaNot('tek', undefined, { platform: 'win32', nabizYasi: 1, karsiEk: { kip: 'tek', ana: true, askida: true, yazici: 'windows' }, kisiEk: { tekYazici: 'windows' } });
  t('tekYazici windows (Windows): Mac askıdayken beklemeden yazar', winYazar.kod === 200 && winYazar.gelen.includes(yeniNot) &&
    !winYazar.notlar.length && winYazar.evreKod === 200 && winYazar.devir?.askida === false && /yalnız bu bilgisayar \(Windows\)/.test(winYazar.devir?.uyari ?? ''));
  const macYazar = panodaNot('tek', undefined, { platform: 'darwin', nabizYasi: 1, karsiEk: { kip: 'tek', askida: true, yazici: 'mac' }, kisiEk: { tekYazici: 'mac' } });
  t('tekYazici mac (Mac): taze ama askıdaki Windows nabzında Mac yazar', macYazar.kod === 200 && macYazar.gelen.includes(yeniNot) && !macYazar.notlar.length);
  const winYazmaz = panodaNot('tek', undefined, { platform: 'win32', kisiEk: { tekYazici: 'mac' } });
  t('tekYazici mac (Windows, Mac kapalı): Windows yazmaz, devir notu bırakır', !winYazmaz.gelenVardi && winYazmaz.notlar[0]?.ozet === yeniNot && winYazmaz.notlar[0]?.tekKip === true);
  const gecersiz = panodaNot('tek', undefined, { platform: 'darwin', kisiEk: { tekYazici: 'linux' } });
  t('tekYazici tanınmayan değer: seçilmemiş sayılır (Windows kapalıyken de Mac yazmaz, uyarır)', !gecersiz.gelenVardi && gecersiz.notlar[0]?.ozet === yeniNot && gecersiz.saglik.some(u => /seçilmemiş/.test(u)));
  const ikiYazici = panodaNot('iki', undefined, { kisiEk: { tekYazici: 'mac' } });
  t('iki bilgisayar kipinde tekYazici yok sayılır (Mac devir notu bırakır)', ikiYazici.kod === 200 && !ikiYazici.gelen && ikiYazici.notlar.length === 1);
}

// Yönetici oturumu düzeneği (C2, C3): odada 👑 oturum; son mesaj uzun bir soru kutusu. Mac ve Windows kayıt yerlerine yazılır.
const UZUN_ILERLEME = 'Birinci bölümün taslağı bitti, ikinci bölümde kaynak taraması sürüyor; üçüncü bölüm için danışmanla görüşme tarihi henüz belli değil, ekim sonu hedefleniyor.';
const UZUN_ISTEK = 'Bu tabloyu yeniden düzenle ve kaynakçadaki bütün eksik künyeleri tamamla lütfen';
const UZUN_SORU = 'Kaynakçadaki eksik künyeleri şimdi tamamlayayım mı, yoksa önce tabloyu mu bitireyim?';
const UZUN_BASLIK = '👑 Yönetici · kırk karakterden çok daha uzun bir oturum başlığı';
function yoneticiDuzenegi(kok, { baslik = UZUN_BASLIK } = {}) {
  const sid = 'local_' + crypto.randomUUID(), cli = crypto.randomUUID(), cwd = '/tmp/ofis-yonetici-cwd';
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ ...oda, oturumlar: [sid] }] }));
  const simdi = Date.now();
  const kayit = JSON.stringify({ sessionId: sid, cliSessionId: cli, title: baslik, cwd, lastActivityAt: simdi - 5 * 60e3, createdAt: simdi - 3600e3 });
  for (const depo of [path.join(kok, 'ev', 'Library', 'Application Support', 'Claude', 'claude-code-sessions', 'a', 'b'), path.join(kok, 'lad', 'Claude-Data', 'h', 'claude-code-sessions', 'a', 'b')]) {
    fs.mkdirSync(depo, { recursive: true }); fs.writeFileSync(path.join(depo, `${sid}.json`), kayit);
  }
  const kk = path.join(kok, 'ev', '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(kk, { recursive: true });
  const z = dk => new Date(simdi - dk * 60e3).toISOString();
  const u = n => `0000000${n}-0000-4000-8000-000000000000`;
  fs.writeFileSync(path.join(kk, `${cli}.jsonl`), [
    { type: 'user', uuid: u(1), timestamp: z(9), origin: { kind: 'human' }, message: { content: UZUN_ISTEK } },
    { type: 'assistant', uuid: u(2), timestamp: z(8), message: { content: [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: '/tmp/tablo.md' } }] } },
    { type: 'user', uuid: u(3), timestamp: z(8), message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: 'ok' }] } },
    { type: 'assistant', uuid: u(4), timestamp: z(6), message: { content: [{ type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: UZUN_SORU, options: [{ label: 'Künyeler' }, { label: 'Tablo' }] }] } }] } },
  ].map(x => JSON.stringify(x)).join('\n') + '\n');
  return sid;
}
const yoneticiOku = `const yd = path.join(KOK, 'paylasim', 'yonetici', 'deneme.md');
    const nb = path.join(KOK, 'paylasim', (process.platform === 'darwin' ? 'mac' : 'windows') + '.json');
    const okuJ = y => fs.existsSync(y) ? JSON.parse(fs.readFileSync(y, 'utf8')) : null;`;

// --- C2: tek kipte ortak dosyaları yazan bilgisayar yönetici özetini yazar ---
{
  const winOrtam = kok => ({ LOCALAPPDATA: path.join(kok, 'lad') });
  const { sonuc: w } = tekRol('win32', `${yoneticiOku}
    d.devirTuru(tp.topla()); console.log(JSON.stringify({ ozet: fs.existsSync(yd) ? fs.readFileSync(yd, 'utf8') : null }));`,
    kok => yoneticiDuzenegi(kok), { kisi: { paylasimMetni: 'tam' }, ortam: winOrtam });
  t('tek kip (Windows yazıcı): yönetici özeti paylasim/yonetici/ altına yazılır', /Windows yöneticisinin son turları/.test(w.ozet ?? '') &&
    w.ozet.includes(UZUN_ISTEK) && w.ozet.includes(UZUN_SORU) && w.ozet.includes(`## ${UZUN_BASLIK} (Windows)`));
  const { sonuc: wa } = tekRol('win32', `${yoneticiOku}
    d.devirTuru(tp.topla()); console.log(JSON.stringify({ ozet: fs.existsSync(yd), askida: m.tekKipAskida() }));`,
    kok => { yoneticiDuzenegi(kok); fs.writeFileSync(path.join(kok, 'paylasim', 'mac.json'), JSON.stringify({ guncellendi: new Date().toISOString(), kip: 'tek', ana: true, askida: false, odalar: [] })); },
    { ortam: winOrtam });
  t('tek kip (Windows askıda): yönetici özeti yazılmaz', wa.askida === true && wa.ozet === false);
  const { sonuc: mc } = tekRol('darwin', `${yoneticiOku}
    d.devirTuru(tp.topla()); console.log(JSON.stringify({ ozet: fs.existsSync(yd) ? fs.readFileSync(yd, 'utf8') : null }));`, kok => yoneticiDuzenegi(kok));
  t('tek kip (Mac yazıcı, Windows kapalı): yönetici özeti Mac adıyla yazılır', /Mac yöneticisinin son turları/.test(mc.ozet ?? ''));
  // İki kip: Windows yazar (eskisi gibi "Windows" etiketi), Mac yazmaz
  const ikiRol = (makine, kok) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; import path from 'node:path';
    const KOK = ${JSON.stringify(kok)};
    const d = await import(${JSON.stringify(pathToFileURL(path.join(kok, 'devir.mjs')).href)}), tp = await import(${JSON.stringify(pathToFileURL(path.join(kok, 'topla.mjs')).href)});
    ${yoneticiOku.replace(/\(process\.platform[^)]*\)/, JSON.stringify(makine))}
    d.devirTuru(tp.topla()); console.log(JSON.stringify({ ozet: fs.existsSync(yd) ? fs.readFileSync(yd, 'utf8') : null }));`],
    { encoding: 'utf8', timeout: 15_000, env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: makine, OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: undefined,
      HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev'), LOCALAPPDATA: path.join(kok, 'lad') } }).trim().split('\n').at(-1));
  const ikiKok = m => { const k = fs.mkdtempSync(path.join(GECICI, `iki-yon-${m}-`)); for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(k, f));
    fs.writeFileSync(path.join(k, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki', paylasimMetni: 'tam' })); fs.mkdirSync(path.join(k, 'paylasim')); yoneticiDuzenegi(k); return k; };
  const ikiW = ikiRol('windows', ikiKok('windows')), ikiM = ikiRol('mac', ikiKok('mac'));
  t('iki bilgisayar kipi: yönetici özetini Windows yazar (Windows etiketiyle), Mac yazmaz', /Windows yöneticisinin son turları/.test(ikiW.ozet ?? '') &&
    ikiW.ozet.includes(`## ${UZUN_BASLIK} (Windows)`) && ikiM.ozet === null);
}

// --- C3: paylaşılan serbest metin (kisi.json → paylasimMetni) ---
{
  const kipte = (kip, platform = 'darwin') => tekRol(platform, `${yoneticiOku}
    d.devirTuru(tp.topla()); console.log(JSON.stringify({ ozet: fs.existsSync(yd) ? fs.readFileSync(yd, 'utf8') : null, nabiz: okuJ(nb) }));`,
    kok => yoneticiDuzenegi(kok), kip ? { kisi: { paylasimMetni: kip } } : {}).sonuc;
  const tam = kipte('tam'), kisa = kipte(null), yok = kipte('yok');
  t('paylasimMetni tam: nabızda ve yönetici özetinde metin eskisi gibi', tam.nabiz?.odalar?.[0]?.sonBaslik === UZUN_BASLIK && tam.ozet?.includes(UZUN_ISTEK));
  t('paylasimMetni varsayılan (kisa): nabız başlığı en çok 40 karakter', kisa.nabiz?.odalar?.[0]?.sonBaslik?.length <= 40 && kisa.nabiz.odalar[0].sonBaslik.endsWith('…'));
  t('paylasimMetni kisa: yönetici özetinde istek, soru ve başlık kısalır; dosya adı ve oda adı kalır', !!kisa.ozet && !kisa.ozet.includes(UZUN_ISTEK) &&
    !kisa.ozet.includes(UZUN_SORU) && !kisa.ozet.includes(UZUN_BASLIK) && kisa.ozet.includes(UZUN_ISTEK.slice(0, 30)) && kisa.ozet.includes('tablo.md') && kisa.ozet.includes('# Deneme'));
  t('paylasimMetni yok: nabızda başlık yok, yönetici özetinde yalnız sayılar', yok.nabiz?.odalar?.[0]?.sonBaslik === null && !!yok.ozet &&
    !yok.ozet.includes(UZUN_ISTEK.slice(0, 20)) && !yok.ozet.includes(UZUN_SORU.slice(0, 20)) && !yok.ozet.includes('tablo.md') &&
    yok.ozet.includes('İstek: 1') && yok.ozet.includes('Değişen: 1 dosya') && yok.ozet.includes('Bekleyen soru: var') && yok.ozet.includes('## Yönetici oturumu (Mac)'));
  const birim = (kip, metin, n) => rol('mac', `const k = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'kisi.mjs')).href)}); const tp = await import(${JSON.stringify(pathToFileURL(path.join(KOK, 'topla.mjs')).href)});
    console.log(JSON.stringify(k.paylasilanMetin(${JSON.stringify(metin)}, tp.kisalt, ${n}, ${JSON.stringify(kip)})))`);
  t('paylasilanMetin: tam sınırı korur, kisa 40\'a indirir, yok null', JSON.parse(birim('tam', 'a'.repeat(60), 80)).length === 60 &&
    JSON.parse(birim('kisa', 'a'.repeat(60), 80)).length === 40 && JSON.parse(birim('kisa', 'kısa', 80)) === 'kısa' && JSON.parse(birim('yok', 'metin', 80)) === null);
  // Devir notu "kisa"da bozulmaz: askıdaki Mac'in oturum notunda istek ve soru tam kalır
  const { sonuc: dv } = tekRol('darwin', `
    fs.writeFileSync(path.join(KOK, 'paylasim', 'windows.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: [] }));
    d.devirTuru(tp.topla());
    const klasor = path.join(KOK, 'paylasim', 'devir', 'mac');
    console.log(JSON.stringify(fs.existsSync(klasor) ? fs.readdirSync(klasor).map(f => JSON.parse(fs.readFileSync(path.join(klasor, f), 'utf8'))) : []));`, kok => yoneticiDuzenegi(kok));
  const dn = dv.find(x => x.tur === 'devir');
  t('paylasimMetni kisa: devir notunda istek, soru ve başlık kısalmaz', dn?.istekler?.[0] === UZUN_ISTEK && dn.soru === UZUN_SORU && dn.baslik === UZUN_BASLIK);
  // Telefon özeti
  const telefon = kip => {
    const kok = fs.mkdtempSync(path.join(GECICI, 'telefon-'));
    for (const f of ['makine.mjs', 'kisi.mjs', 'topla.mjs', 'bellek.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
    fs.mkdirSync(path.join(kok, 'araclar')); fs.copyFileSync(path.join(KAYNAK, 'araclar', 'telefon-verisi.mjs'), path.join(kok, 'araclar', 'telefon-verisi.mjs'));
    fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki', ...(kip ? { paylasimMetni: kip } : {}) }));
    fs.mkdirSync(path.join(kok, 'durum')); fs.writeFileSync(path.join(kok, 'durum', 'deneme.md'), `sıradaki: ${UZUN_ISTEK}\nilerleme: ${UZUN_ILERLEME}\n- [ ] ${UZUN_SORU}\n`);
    yoneticiDuzenegi(kok);
    execFileSync(process.execPath, [path.join(kok, 'araclar', 'telefon-verisi.mjs')], { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'),
        HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev'), LOCALAPPDATA: path.join(kok, 'lad') } });
    return JSON.parse(fs.readFileSync(path.join(kok, 'telefon', 'veri.json'), 'utf8'));
  };
  const ttam = telefon('tam'), tkisa = telefon(null), tyok = telefon('yok');
  // Codex 2. tur, 4: ilerleme de serbest metindir
  t('telefon özeti: ilerleme tam kipte olduğu gibi, kisa kipte en çok 40 karakter, yok kipte boş', ttam.odalar[0]?.ilerleme === UZUN_ILERLEME &&
    tkisa.odalar[0]?.ilerleme?.length <= 40 && tkisa.odalar[0].ilerleme.startsWith(UZUN_ILERLEME.slice(0, 20)) && !tyok.odalar[0]?.ilerleme);
  t('telefon özeti tam: soru, başlık ve sıradaki eskisi gibi', ttam.sira[0]?.soru === UZUN_SORU && ttam.sira[0].oturum === UZUN_BASLIK.replace(/^👑\s*/u, '') &&
    ttam.odalar[0]?.siradaki === UZUN_ISTEK && ttam.odalar[0].isler[0] === UZUN_SORU);
  t('telefon özeti kisa (varsayılan): serbest metinler en çok 40 karakter, sayılar ve oda adı kalır', tkisa.sira[0]?.soru.length <= 40 && tkisa.sira[0].oturum.length <= 40 &&
    tkisa.sira[0].baglam.length <= 40 && tkisa.odalar[0]?.siradaki.length <= 40 && tkisa.odalar[0].isler[0].length <= 40 && tkisa.odalar[0].ad === 'Deneme' && tkisa.odalar[0].acikIs === 1);
  t('telefon özeti yok: serbest metin boş, yalnız sayılar ve oda adları', tyok.sira.length === 1 && tyok.sira[0].soru === '' && tyok.sira[0].oturum === '' && tyok.sira[0].baglam === '' &&
    tyok.odalar[0]?.siradaki === '' && !tyok.odalar[0].isler.length && tyok.odalar[0].acikIs === 1 && tyok.sira[0].oda === 'Deneme' && tyok.ozet.acikOturum === 1);
}

// --- C6: /ayar türleri denetler; C8: durum/ ve gelen/ yolları Ofis klasörü dışına çıkmaz ---
{
  const kok = fs.mkdtempSync(path.join(GECICI, 'ayar-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki' }));
  const disari = path.join(GECICI, 'disari'); fs.mkdirSync(disari, { recursive: true });
  fs.writeFileSync(path.join(disari, 'gizli.md'), 'sıradaki: DISARIDAKI GIZLI METIN\n');
  fs.writeFileSync(path.join(disari, 'gelen-hedef.md'), '# dışarıdaki dosya\n');
  fs.mkdirSync(path.join(kok, 'durum')); fs.mkdirSync(path.join(kok, 'gelen'));
  fs.writeFileSync(path.join(kok, 'durum', 'iyi.md'), 'sıradaki: içerideki iş\n');
  let bagVar = false;
  try { fs.symlinkSync(path.join(disari, 'gizli.md'), path.join(kok, 'durum', 'bag.md')); fs.symlinkSync(path.join(disari, 'gelen-hedef.md'), path.join(kok, 'gelen', 'bagli.md')); bagVar = true; } catch {} // Windows'ta izin gerekebilir
  const odalar = [
    { id: 'iyi', ad: 'İyi', kat: '03', klasorler: [], oturumlar: [], durumDosyasi: 'durum/iyi.md' },
    { id: 'kacak', ad: 'Kaçak', kat: '03', klasorler: [], oturumlar: [], durumDosyasi: '../disari/gizli.md' },
    { id: 'mutlak', ad: 'Mutlak', kat: '03', klasorler: [], oturumlar: [], durumDosyasi: path.join(disari, 'gizli.md') },
    ...(bagVar ? [{ id: 'bag', ad: 'Bağ', kat: '03', klasorler: [], oturumlar: [], durumDosyasi: 'durum/bag.md' },
      { id: 'bagli', ad: 'Bağlı', kat: '03', klasorler: [], oturumlar: [], durumDosyasi: 'durum/bagli.md' }] : []),
  ];
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar }));
  const betik = `import http from 'node:http';
    import altSurec from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    import { Readable } from 'node:stream';
    let sunucu;
    http.Server.prototype.listen = function () { sunucu = this; return this; };
    altSurec.execFile = (_k, _a, _s, tamam) => queueMicrotask(() => tamam(new Error('kapalı')));
    altSurec.spawn = () => ({ unref() {} }); // bildirim denemesi süreç açmasın
    syncBuiltinESMExports();
    const zamanla = setInterval; globalThis.setInterval = (...a) => zamanla(...a).unref();
    await import(${JSON.stringify(pathToFileURL(path.join(kok, 'sunucu.mjs')).href)});
    await new Promise(setImmediate);
    function istek(url, govde) {
      const gelen = Readable.from([typeof govde === 'string' ? govde : JSON.stringify(govde ?? {})]);
      Object.assign(gelen, { url, method: govde !== undefined ? 'POST' : 'GET', headers: { host: 'localhost:3737', origin: 'http://localhost:3737', 'content-type': 'application/json' } });
      return new Promise(coz => { let kod; sunucu.emit('request', gelen, { setHeader() {}, writeHead(k) { kod = k; }, end(ham) { coz([kod, ham ? JSON.parse(ham) : null]); } }); });
    }
    const s = {};
    s.kapat = await istek('/ayar', { bildirim: false });
    s.metin = await istek('/ayar', { bildirim: 'false' });
    s.sayi = await istek('/ayar', { bildirim: 0 });
    s.sonra = (await istek('/ayar'))[1].bildirim;
    s.dogru = await istek('/ayar', { bildirim: true });
    s.yanlis = await istek('/ayar', { bildirim: false });
    s.dk = await istek('/ayar', { sessizDk: '30' });
    s.eksi = await istek('/ayar', { sessizDk: -5 });
    s.dkIyi = await istek('/ayar', { sessizDk: 30 });
    s.dene = await istek('/ayar', { bildirim: true, dene: 'evet' });
    s.dizi = await istek('/ayar', '[1]');
    s.bos = await istek('/ayar', 'null');
    s.sonBildirim = (await istek('/ayar'))[1].bildirim;
    const [, veri] = await istek('/veri.json');
    s.durumlar = Object.fromEntries(veri.odalar.filter(o => o.id !== 'lobi').map(o => [o.id, o.durum?.alanlar?.['sıradaki'] ?? null]));
    s.saglik = veri.saglik.uyarilar;
    s.bagNot = await istek('/not', { oda: 'bagli', metin: 'bağa yazılmasın' });
    s.iyiNot = await istek('/not', { oda: 'iyi', metin: 'içeri yazılsın' });
    console.log(JSON.stringify(s));`;
  const s = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'), OFIS_PORT: '3737',
      HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev'), LOCALAPPDATA: path.join(kok, 'lad') } }).trim().split('\n').at(-1));
  t('/ayar: bildirim "false" metni ve 0 sayısı 400, kapalı bildirim açılmaz', s.kapat[0] === 200 && s.metin[0] === 400 && s.sayi[0] === 400 && s.sonra === false);
  t('/ayar: bildirim true/false kabul edilir', s.dogru[0] === 200 && s.dogru[1].bildirim === true && s.yanlis[0] === 200 && s.yanlis[1].bildirim === false);
  t('/ayar: sessizDk metin ya da eksi 400, sayı 200', s.dk[0] === 400 && s.eksi[0] === 400 && s.dkIyi[0] === 200 && s.dkIyi[1].sessizBitis > Date.now());
  t('/ayar: dene boolean değilse 400 ve bildirim de yazılmaz; nesne olmayan gövde 400', s.dene[0] === 400 && s.sonBildirim === false && s.dizi[0] === 400 && s.bos[0] === 400);
  t('durum yolu: durum/ içindeki dosya okunur; ".." ve mutlak yol okunmaz', s.durumlar.iyi === 'içerideki iş' && s.durumlar.kacak === null && s.durumlar.mutlak === null);
  t('durum yolu: dışarıyı gösteren kayıt sağlık şeridinde uyarılır', s.saglik.some(u => u.includes('durum/ klasörü dışını') && u.includes('Kaçak') && u.includes('Mutlak')));
  t('durum yolu: dışarıyı gösteren sembolik bağ okunmaz', !bagVar || (s.durumlar.bag === null && s.saglik.some(u => u.includes('Bağ'))));
  t('gelen/ yazımı: sembolik bağ izlenmez (400, dışarıdaki dosya değişmez); düz dosyaya yazılır', (!bagVar || (s.bagNot[0] === 400 &&
    fs.readFileSync(path.join(disari, 'gelen-hedef.md'), 'utf8') === '# dışarıdaki dosya\n')) && s.iyiNot[0] === 200 && fs.readFileSync(path.join(kok, 'gelen', 'iyi.md'), 'utf8').includes('içeri yazılsın'));
}

// --- Codex 2. tur, 2–7 ---
// 2. Durum şablonu aracı yalnız ortak dosyaları yazabilen bilgisayarda ve yalnız durum/ içine yazar
{
  const sablon = (makine, odalar, hazirla = () => {}) => {
    const kok = fs.mkdtempSync(path.join(GECICI, `sablon-${makine}-`));
    for (const f of ['makine.mjs', 'kisi.mjs', 'topla.mjs', 'bellek.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
    fs.mkdirSync(path.join(kok, 'araclar')); fs.copyFileSync(path.join(KAYNAK, 'araclar', 'durum-sablonlari.mjs'), path.join(kok, 'araclar', 'durum-sablonlari.mjs'));
    fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki' }));
    fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar }));
    hazirla(kok);
    const r = spawnSync(process.execPath, [path.join(kok, 'araclar', 'durum-sablonlari.mjs')], { encoding: 'utf8', timeout: 15_000,
      env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: makine, OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'), HOME: path.join(kok, 'ev') } });
    return { kok, kod: r.status, cikti: r.stdout + r.stderr };
  };
  const odalar = [{ ...oda, id: 'a', durumDosyasi: 'durum/a.md' }, { ...oda, id: 'kacak', ad: 'Kaçak', durumDosyasi: '../sablon-disari.md' }];
  const mac = sablon('mac', odalar);
  t('durum şablonu (Mac, iki kip): durum/ dosyası açılmaz, yazmama nedeni söylenir', !fs.existsSync(path.join(mac.kok, 'durum', 'a.md')) && mac.kod !== 0 && /yazmaz|yazılmaz/.test(mac.cikti));
  const win = sablon('windows', odalar);
  t('durum şablonu (Windows): durum/ içindeki dosya açılır, ".." yolu açılmaz ve uyarılır', fs.existsSync(path.join(win.kok, 'durum', 'a.md')) &&
    !fs.existsSync(path.join(path.dirname(win.kok), 'sablon-disari.md')) && /Kaçak/.test(win.cikti));
  const disari = fs.mkdtempSync(path.join(GECICI, 'sablon-hedef-'));
  let bagVar = false;
  const bagli = sablon('windows', [{ ...oda, id: 'a', durumDosyasi: 'durum/a.md' }], kok => { try { fs.symlinkSync(disari, path.join(kok, 'durum'), 'dir'); bagVar = true; } catch {} });
  t('durum şablonu: durum/ kökü dışarıyı gösteren sembolik bağsa dışarıya dosya açılmaz', !bagVar || (fs.readdirSync(disari).length === 0 && bagli.kod !== 0));
}

// 3. Kip değişince önceki kipten kalan, teslim edilmemiş notlar da teslim edilir
{
  const notDosyasi = (kok, h, ek = {}) => {
    const klasor = path.join(kok, 'paylasim', 'devir', 'mac'); fs.mkdirSync(klasor, { recursive: true });
    const id = `mac:local_00000000-0000-0000-0000-00000000000${h}:${String(h).repeat(8)}-0000-4000-8000-000000000000`;
    fs.writeFileSync(path.join(klasor, `00000${h}-00000000-${String(h).repeat(8)}.json`), JSON.stringify({ id, makine: 'mac', tur: 'devir', oda: oda.id, odaAd: oda.ad,
      oturum: `local_00000000-0000-0000-0000-00000000000${h}`, mesaj: `${String(h).repeat(8)}-0000-4000-8000-000000000000`, baslik: `iki kip notu ${h}`, ozet: `iki kipten kalan özet ${h}`,
      istekler: [], dosyalar: [], zaman: new Date().toISOString(), yazildi: new Date().toISOString(), ...ek }));
    return id;
  };
  const kur = kok => {
    const bekleyen = notDosyasi(kok, 1), teslimli = notDosyasi(kok, 2);
    fs.mkdirSync(path.join(kok, 'paylasim', 'islenen'), { recursive: true });
    fs.writeFileSync(path.join(kok, 'paylasim', 'islenen', 'windows.json'), JSON.stringify({ devirler: { [teslimli]: 'islendi' } }));
  };
  const oku = `d.devirTuru({ odalar: [] }); d.devirTuru({ odalar: [] }); const g = path.join(KOK, 'gelen', 'deneme.md');
    console.log(JSON.stringify(fs.existsSync(g) ? fs.readFileSync(g, 'utf8') : ''));`;
  const { sonuc: macG } = tekRol('darwin', oku, kur);
  t('tek kipe geçiş (Mac yazıcı): iki kipte bırakılıp Windows\'un teslim almadığı not bir kez teslim edilir, teslim edilmiş olan yinelenmez',
    macG.split('\n').filter(l => l.includes('iki kipten kalan özet 1')).length === 1 && !macG.includes('iki kipten kalan özet 2'));
  const { sonuc: winG } = tekRol('win32', oku, kok => { notDosyasi(kok, 3); });
  t('tek kipe geçiş (Windows yazıcı): Mac\'in iki kipte bıraktığı not da teslim edilir', winG.split('\n').filter(l => l.includes('iki kipten kalan özet 3')).length === 1);
  const { sonuc: onaysiz } = tekRol('darwin', oku, kok => { notDosyasi(kok, 4); });
  t('tek kipe geçiş (Mac yazıcı): Windows\'un teslim kaydı okunamıyorsa iki kip notu teslim edilmez (yinelenmesin)', !onaysiz.includes('iki kipten kalan özet 4'));
}

// 5. Gizlilik kipi değişince eski yönetici özetleri kalmaz
{
  const { sonuc: yz } = tekRol('darwin', `${yoneticiOku}
    const v = tp.topla();
    d._test.yoneticiOzetleri(v, Date.now(), 'tam'); const tamYazildi = fs.existsSync(yd) && fs.readFileSync(yd, 'utf8').includes(${JSON.stringify(UZUN_ISTEK)});
    d._test.yoneticiOzetleri({ odalar: [] }, Date.now(), 'tam'); const tamKaldi = fs.existsSync(yd);
    d._test.yoneticiOzetleri({ odalar: [] }, Date.now(), 'yok'); const yoktaKaldi = fs.existsSync(yd);
    const eski = path.join(KOK, 'paylasim', 'yonetici', 'eski.md');
    const eskiYaz = () => fs.writeFileSync(eski, '# Eski · Windows yöneticisinin son turları\\n<!-- eski sürüm, işaretsiz -->\\nİstek: gizli uzun metin\\n');
    eskiYaz(); d._test.yoneticiOzetleri({ odalar: [] }, Date.now(), 'tam'); const tamdaEskiKaldi = fs.existsSync(eski);
    d._test.yoneticiOzetleri({ odalar: [] }, Date.now(), 'kisa'); const eskiKaldi = fs.existsSync(eski);
    d._test.yoneticiOzetleri(v, Date.now(), 'kisa'); const kisaYeniden = fs.existsSync(yd) && !fs.readFileSync(yd, 'utf8').includes(${JSON.stringify(UZUN_ISTEK)});
    // Önbellek isabeti diskteki dosyayı doğrulamadan "güncel" saymaz: başkası daha geniş kiple yazarsa kaldırılır, sonra yeniden yazılır
    fs.writeFileSync(yd, fs.readFileSync(yd, 'utf8').replace('paylasimMetni: kisa', 'paylasimMetni: tam'));
    d._test.yoneticiOzetleri(v, Date.now(), 'kisa'); const genisKaldi = fs.existsSync(yd);
    d._test.yoneticiOzetleri(v, Date.now(), 'kisa'); const yenidenYazildi = fs.existsSync(yd) && fs.readFileSync(yd, 'utf8').includes('paylasimMetni: kisa');
    console.log(JSON.stringify({ tamYazildi, tamKaldi, yoktaKaldi, eskiKaldi, kisaYeniden, tamdaEskiKaldi, genisKaldi, yenidenYazildi }));`, kok => yoneticiDuzenegi(kok));
  t('yönetici özeti: yönetici yokken de "tam" özet "tam" kipte kalır', yz.tamYazildi && yz.tamKaldi);
  t('yönetici özeti: kip "yok"a geçince yeniden üretilemeyen eski "tam" özet kaldırılır', yz.yoktaKaldi === false);
  t('yönetici özeti: işaretsiz eski özet "tam" sayılır: "tam" kipte kalır, "kisa" kipte kaldırılır; etkin yöneticinin özeti yeni kiple yazılır', yz.tamdaEskiKaldi && yz.eskiKaldi === false && yz.kisaYeniden);
  t('yönetici özeti: önbellekteki dosya diskte daha geniş kipte bulunursa kaldırılır ve sonraki tur yeniden yazılır', yz.genisKaldi === false && yz.yenidenYazildi);
}

// 6. durum/ kökünün kendisi dışarıyı gösteren sembolik bağsa durum dosyası okunmaz
{
  const kok = fs.mkdtempSync(path.join(GECICI, 'durum-bag-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'topla.mjs', 'bellek.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki' }));
  const disari = fs.mkdtempSync(path.join(GECICI, 'durum-dis-'));
  fs.writeFileSync(path.join(disari, 'gizli.md'), 'sıradaki: DIS KOKTEKI GIZLI\n');
  let bagVar = false; try { fs.symlinkSync(disari, path.join(kok, 'durum'), 'dir'); bagVar = true; } catch {}
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ ...oda, id: 'g', ad: 'Gizli', durumDosyasi: 'durum/gizli.md' }] }));
  const r = bagVar ? JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `const t = await import(${JSON.stringify(pathToFileURL(path.join(kok, 'topla.mjs')).href)});
    const v = t.topla(); const o = v.odalar.find(x => x.id === 'g');
    console.log(JSON.stringify({ siradaki: o?.durum?.alanlar?.['sıradaki'] ?? null, guvenli: t.durumYoluGuvenli('durum/gizli.md'), yeni: t.durumYoluGuvenli('durum/yok.md'), saglik: v.saglik.uyarilar }))`],
    { encoding: 'utf8', timeout: 15_000, env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'), HOME: path.join(kok, 'ev'), LOCALAPPDATA: path.join(kok, 'lad') } }).trim().split('\n').at(-1)) : null;
  t('durum/ kökü dışarıyı gösteren bağ: dosya okunmaz, var olmayan dosya da güvenli sayılmaz, sağlık şeridi uyarır', !bagVar ||
    (r.siradaki === null && r.guvenli === false && r.yeni === false && r.saglik.some(u => u.includes('Gizli'))));
}

// 7. Notu geri alma eşzamanlı bir düzenlemeyi ezmez (yazmadan hemen önce içerik yeniden denetlenir)
{
  const kok = fs.mkdtempSync(path.join(GECICI, 'geri-al-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki' }));
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [oda] }));
  const gelen = path.join(kok, 'gelen', 'deneme.md');
  const betik = `import http from 'node:http';
    import fs from 'node:fs';
    import altSurec from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    import { Readable } from 'node:stream';
    let sunucu;
    http.Server.prototype.listen = function () { sunucu = this; return this; };
    altSurec.execFile = (_k, _a, _s, tamam) => queueMicrotask(() => tamam(new Error('kapalı')));
    altSurec.spawn = () => ({ unref() {} });
    syncBuiltinESMExports();
    const zamanla = setInterval; globalThis.setInterval = (...a) => zamanla(...a).unref();
    await import(${JSON.stringify(pathToFileURL(path.join(kok, 'sunucu.mjs')).href)});
    await new Promise(setImmediate);
    function istek(url, govde) {
      const g = Readable.from([JSON.stringify(govde)]);
      Object.assign(g, { url, method: 'POST', headers: { host: 'localhost:3737', origin: 'http://localhost:3737', 'content-type': 'application/json' } });
      return new Promise(coz => { let kod; sunucu.emit('request', g, { setHeader() {}, writeHead(k) { kod = k; }, end(ham) { coz([kod, ham ? JSON.parse(ham) : null]); } }); });
    }
    const GELEN = ${JSON.stringify(gelen)};
    const [, n1] = await istek('/not', { oda: 'deneme', metin: 'geri alınacak not' });
    // Eşzamanlı düzenleme: geri alma geçici dosyayı yazdıktan sonra, değiştirmeden önce dosyaya bir satır eklenir
    const asil = fs.writeFileSync; let bir = false;
    fs.writeFileSync = function (y, ...a) { const s = asil.call(this, y, ...a); if (!bir && String(y).endsWith('.tmp') && String(y).includes('deneme.md')) { bir = true; fs.appendFileSync(GELEN, '- [ ] eşzamanlı yönetici satırı\\n'); } return s; };
    const [kod1, c1] = await istek('/not-geri', { oda: 'deneme', satir: n1.satir });
    fs.writeFileSync = asil;
    const sonra1 = fs.readFileSync(GELEN, 'utf8');
    const kalanTmp = fs.readdirSync(${JSON.stringify(path.join(kok, 'gelen'))}).filter(f => f.endsWith('.tmp')).length;
    const [kod2] = await istek('/not-geri', { oda: 'deneme', satir: n1.satir });
    const sonra2 = fs.readFileSync(GELEN, 'utf8');
    console.log(JSON.stringify({ kod1, hata: c1?.hata, sonra1, kalanTmp, kod2, sonra2 }));`;
  const s = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'), OFIS_PORT: '3737',
      HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev'), LOCALAPPDATA: path.join(kok, 'lad') } }).trim().split('\n').at(-1));
  t('not geri alma: araya giren düzenleme varsa 409, eşzamanlı satır ve not yerinde, geçici dosya kalmaz', s.kod1 === 409 && /değişti/.test(s.hata ?? '') &&
    s.sonra1.includes('eşzamanlı yönetici satırı') && s.sonra1.includes('geri alınacak not') && s.kalanTmp === 0);
  t('not geri alma: dosya durgunken yeniden denenince not silinir, öbür satır kalır', s.kod2 === 200 && !s.sonra2.includes('geri alınacak not') && s.sonra2.includes('eşzamanlı yönetici satırı'));
}

// --- Bağımsız denetim bulguları (Codex 2. tur düzeltmelerinin denetimi) ---
{
  // D2: kisi.json'da iki kipe dönülünce tek kipte çalışan süreç yazmayı bırakır; iki kipe dönen Windows ilk nabzı hemen yazar
  const { sonuc: d2 } = tekRol('darwin', `const once = m.ortakYazabilir();
    fs.writeFileSync(path.join(KOK, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki', tekYazici: 'mac', not: 'iki kipe dönüldü' }));
    console.log(JSON.stringify({ once, sonra: m.ortakYazabilir(), uyari: m.tekKipUyarisi() }));`);
  t('kip dönüşü: kisi.json iki kipe dönünce tek kipteki çalışan süreç yazmaz', d2.once === true && d2.sonra === false);
  const eskiNabiz = new Date(Date.now() - 3 * 60_000).toISOString();
  const { sonuc: d2b } = tekRol('win32', `d.devirTuru({ odalar: [] }); console.log(JSON.stringify(JSON.parse(fs.readFileSync(path.join(KOK, 'paylasim', 'windows.json'), 'utf8'))));`,
    kok => fs.writeFileSync(path.join(kok, 'paylasim', 'windows.json'), JSON.stringify({ makine: 'windows', guncellendi: eskiNabiz, kip: 'tek', askida: true, odalar: [] })),
    { kisi: { bilgisayarlar: 'iki' }, ortam: kok => ({ OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel') }) });
  t('kip dönüşü: iki kipe dönen Windows, son nabzı tek kip işaretliyse ilk nabzı hemen (işaretsiz) yazar', d2b.guncellendi !== eskiNabiz && !('kip' in d2b) && !('askida' in d2b));
  // D3: elle devralma ve ileri tarihli nabız
  const macYazar = (nabiz, kisi = {}, mtimeOnce = null) => tekRol('darwin', `console.log(JSON.stringify(m.ortakYazabilir()))`, kok => {
    const f = path.join(kok, 'paylasim', 'windows.json'); fs.writeFileSync(f, JSON.stringify(nabiz));
    if (mtimeOnce !== null) { const z = new Date(Date.now() - mtimeOnce); fs.utimesSync(f, z, z); }
  }, { kisi }).sonuc;
  const simdiNabiz = dk => new Date(Date.now() - dk * 60_000).toISOString();
  t('elle devralma: tekDevral zamanından önceki "yazıyorum" nabzı yazıcıyı bekletmez, sonraki bekletir',
    macYazar({ guncellendi: simdiNabiz(30), odalar: [] }) === false &&
    macYazar({ guncellendi: simdiNabiz(30), odalar: [] }, { tekDevral: simdiNabiz(5) }) === true &&
    macYazar({ guncellendi: simdiNabiz(1), odalar: [] }, { tekDevral: simdiNabiz(5) }) === false);
  t('ileri tarihli "yazıyorum" nabzı: elle devralmada yazım zamanı dosyanın ulaştığı zamandır (saat farkı devralmayı engellemez)',
    macYazar({ guncellendi: simdiNabiz(-180), kip: 'tek', askida: false, odalar: [] }, { tekDevral: simdiNabiz(5) }, 3600_000) === true &&
    macYazar({ guncellendi: simdiNabiz(-180), kip: 'tek', askida: false, odalar: [] }, { tekDevral: simdiNabiz(5) }, 60_000) === false);
  t('elle devralma: saat dilimli ISO zaman doğru okunur', macYazar({ guncellendi: simdiNabiz(30), odalar: [] },
    { tekDevral: new Date(Date.now() - 5 * 60_000 + 3 * 3600_000).toISOString().slice(0, 19) + '+03:00' }) === true);
  // D4: tek → iki: Windows'un askıdayken bıraktığı oturum devir notu iki kipte Windows'ta teslim edilir
  const { sonuc: d4 } = tekRol('win32', `d.devirTuru({ odalar: [] }); d.devirTuru({ odalar: [] }); const g = path.join(KOK, 'gelen', 'deneme.md');
    console.log(JSON.stringify(fs.existsSync(g) ? fs.readFileSync(g, 'utf8') : ''));`, kok => {
    const klasor = path.join(kok, 'paylasim', 'devir', 'windows'); fs.mkdirSync(klasor, { recursive: true });
    const ot = 'local_00000000-0000-0000-0000-000000000009', ms = '00000000-0000-0000-0000-000000000101';
    fs.writeFileSync(path.join(klasor, '000001-00000000-00000000.json'), JSON.stringify({ id: `windows:${ot}:${ms}`, makine: 'windows', tur: 'devir', tekKip: true, oda: oda.id, odaAd: oda.ad,
      oturum: ot, mesaj: ms, baslik: 'askıdaki Windows oturumu', ozet: 'tek kipten kalan Windows özeti', istekler: [], dosyalar: [], zaman: new Date().toISOString(), yazildi: new Date().toISOString() }));
  }, { kisi: { bilgisayarlar: 'iki' }, ortam: kok => ({ OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel') }) });
  t('kip dönüşü (tek → iki): Windows\'un askıdayken bıraktığı oturum notu iki kipte bir kez teslim edilir', d4.split('\n').filter(l => l.includes('tek kipten kalan Windows özeti')).length === 1);
}

// --- Codex 3. denetim bulguları ---
{
  const winIki = { kisi: { bilgisayarlar: 'iki' }, ortam: kok => ({ OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel') }) };
  const macNabzi = ek => kok => fs.writeFileSync(path.join(kok, 'paylasim', 'mac.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: [], ...ek }));
  // C3-1: iki kipe dönen Windows, Mac'in son nabzı tek kip yazıcısıysa bekler; Mac askıya geçince ya da elle devralınca yazar
  const ikiYaz = (ek, kisi = {}) => tekRol('win32', `console.log(JSON.stringify({ yaz: m.ortakYazabilir(), uyari: m.yazmaEngeli() }))`, macNabzi(ek),
    { ...winIki, kisi: { ...winIki.kisi, ...kisi } }).sonuc;
  const yazan = ikiYaz({ kip: 'tek', askida: false, yazici: 'mac' }), duran = ikiYaz({ kip: 'tek', askida: true, yazici: 'mac' }), ikiMac = ikiYaz({});
  const devralan = ikiYaz({ kip: 'tek', askida: false, yazici: 'mac', guncellendi: new Date(Date.now() - 60 * 60_000).toISOString() }, { tekDevral: new Date().toISOString() });
  t('iki kipe dönüş: Mac\'in son nabzı tek kipte yazıcıysa Windows yazmaz ve nedenini söyler', yazan.yaz === false && /İki bilgisayar kipine dönüldü/.test(yazan.uyari ?? ''));
  t('iki kipe dönüş: Mac askıdaysa, nabzı iki kipteyse ya da elle devralındıysa Windows yazar', duran.yaz && ikiMac.yaz && devralan.yaz);

  // C3-3: birleşik satırın erken üyesi, öbürünün teslim kaydı geç eşitlense de yinelenmez; eski kayıt görülene dek beklenir
  const macNot = (kok, h, ek = {}) => {
    const klasor = path.join(kok, 'paylasim', 'devir', 'mac'); fs.mkdirSync(klasor, { recursive: true });
    const ot = 'local_00000000-0000-0000-0000-0000000000aa', ms = `${String(h).repeat(8)}-0000-4000-8000-000000000000`, id = `mac:${ot}:${ms}`;
    fs.writeFileSync(path.join(klasor, `00000${h}-00000000-${String(h).repeat(8)}.json`), JSON.stringify({ id, makine: 'mac', tur: 'devir', oda: oda.id, odaAd: oda.ad,
      oturum: ot, mesaj: ms, baslik: 'birleşik', ozet: `birleşik özet ${h}`, istekler: [], dosyalar: [], zaman: new Date().toISOString(), yazildi: new Date().toISOString(), ...ek }));
    return id;
  };
  const gelenOku = `const g = path.join(KOK, 'gelen', 'deneme.md'); const gelen = fs.existsSync(g) ? fs.readFileSync(g, 'utf8') : '';`;
  const birlesik = tekRol('win32', `d.devirTuru({ odalar: [] }); ${gelenOku} console.log(JSON.stringify(gelen));`, kok => { macNot(kok, 1); macNot(kok, 2); }, winIki);
  const satirlar = birlesik.sonuc.split('\n').filter(l => l.includes('birleşik'));
  // Mac yazıcı olur: gelen/ dosyası ve Windows'un nabzı eşitlendi, ama islenen/windows.json eski (boş)
  const devral = (islenenEk, nabizEk = {}) => tekRol('darwin', `d.devirTuru({ odalar: [] }); d.devirTuru({ odalar: [] }); ${gelenOku}
    console.log(JSON.stringify(gelen.split('\\n').filter(l => l.includes('birleşik')).length));`, kok => {
    macNot(kok, 1); macNot(kok, 2);
    fs.mkdirSync(path.join(kok, 'gelen'), { recursive: true }); fs.writeFileSync(path.join(kok, 'gelen', 'deneme.md'), birlesik.sonuc);
    fs.mkdirSync(path.join(kok, 'paylasim', 'islenen'), { recursive: true });
    fs.writeFileSync(path.join(kok, 'paylasim', 'islenen', 'windows.json'), JSON.stringify({ guncellendi: new Date(Date.now() - 10 * 60_000).toISOString(), ...islenenEk }));
    fs.writeFileSync(path.join(kok, 'paylasim', 'windows.json'), JSON.stringify({ guncellendi: new Date().toISOString(), kip: 'tek', askida: true, yazici: 'mac', odalar: [], ...nabizEk }));
  }).sonuc;
  t('birleşik satır: iki not tek satırda teslim edilir (düzenek)', satirlar.length === 1);
  t('rol değişimi: teslim kaydı eskiyken birleşik satırın erken üyesi yeniden eklenmez', devral({ devirler: {} }) === 1);
  t('rol değişimi: eski yazıcının nabzındaki teslim kaydı görülmeden aktarım başlamaz', devral({ devirler: {} }, { islenen: new Date().toISOString() }) === 1);
  t('teslim kaydı { devirler: null } geçersiz sayılır (kendi iki kip notları alınmaz)', devral({ devirler: null }) === 1);

  // C3-6: öbürünün "aktarıldı" kaydı izlemeye devralınır: yönetici [x] yapınca yeni yazıcının kaydı "işlendi" der
  const { sonuc: izle } = tekRol('darwin', `d.devirTuru({ odalar: [] });
    const g = path.join(KOK, 'gelen', 'deneme.md'); fs.writeFileSync(g, fs.readFileSync(g, 'utf8').replace('- [ ]', '- [x]'));
    d.devirTuru({ odalar: [] }); const isl = JSON.parse(fs.readFileSync(path.join(KOK, 'paylasim', 'islenen', 'mac.json'), 'utf8'));
    console.log(JSON.stringify({ isl, liste: d.devirDurumu()?.notlar?.map(n => n.durum) ?? [] }));`, kok => {
    const id = macNot(kok, 3);
    const etk = execFileSync(process.execPath, ['--input-type=module', '-e', `const d = await import(${JSON.stringify(pathToFileURL(path.join(kok, 'devir.mjs')).href)}); console.log(d._test.etiket(${JSON.stringify(id)}))`],
      { encoding: 'utf8', env: { ...process.env, OFIS_KISI: undefined, HOME: path.join(kok, 'ev') } }).trim();
    fs.mkdirSync(path.join(kok, 'gelen'), { recursive: true }); fs.writeFileSync(path.join(kok, 'gelen', 'deneme.md'), `- [ ] 2026-11-29 10:00 · 💻 Mac'te çalışıldı: birleşik özet 3 ${etk}\n`);
    fs.mkdirSync(path.join(kok, 'paylasim', 'islenen'), { recursive: true });
    fs.writeFileSync(path.join(kok, 'paylasim', 'islenen', 'windows.json'), JSON.stringify({ guncellendi: new Date().toISOString(), devirler: { [id]: 'aktarildi' }, dosyalar: { [id]: 'gelen/deneme.md' } }));
    fs.writeFileSync(path.join(kok, 'paylasim', 'windows.json'), JSON.stringify({ guncellendi: new Date().toISOString(), kip: 'tek', askida: true, yazici: 'mac', odalar: [] }));
  });
  t('rol değişimi: öbürünün "aktarıldı" kaydı devralınır, yönetici [x] yapınca "işlendi" olur; önceki kipten kalan not listede görünür',
    Object.values(izle.isl.devirler).includes('islendi') && izle.liste.includes('islendi'));

  // C3-4: mutlak durum yolu reddedilir (okuma ve şablon aracı)
  const { sonuc: mutlak } = tekRol('darwin', `console.log(JSON.stringify([tp.durumYoluGuvenli(path.join(KOK, 'durum', 'a.md')), tp.durumYoluGuvenli('/durum/a.md'), tp.durumYoluGuvenli('C:durum/a.md'), tp.durumYoluGuvenli('durum/a.md')]))`,
    kok => fs.mkdirSync(path.join(kok, 'durum')));
  t('durum yolu: mutlak ve sürücü önekli yol reddedilir, göreli yol kabul edilir', JSON.stringify(mutlak) === '[false,false,false,true]');

  // C3-5: telefon özeti askıdaki/iki kipteki Mac'te yazılmaz; "yok" kipinde çalışma adı genel ad olur
  const telKok = (makine, kip) => {
    const kok = fs.mkdtempSync(path.join(GECICI, `tel-${makine}-`));
    for (const f of ['makine.mjs', 'kisi.mjs', 'topla.mjs', 'bellek.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
    fs.mkdirSync(path.join(kok, 'araclar')); fs.copyFileSync(path.join(KAYNAK, 'araclar', 'telefon-verisi.mjs'), path.join(kok, 'araclar', 'telefon-verisi.mjs'));
    fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki', paylasimMetni: kip }));
    fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [{ ...oda, kat: '03' }] }));
    fs.mkdirSync(path.join(kok, 'durum')); fs.writeFileSync(path.join(kok, 'durum', 'deneme.md'), 'evre · Gizli çalışma adı: meyve\nevre: filiz\n');
    const r = spawnSync(process.execPath, [path.join(kok, 'araclar', 'telefon-verisi.mjs')], { encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: makine, OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'), HOME: path.join(kok, 'ev'), LOCALAPPDATA: path.join(kok, 'lad') } });
    const f = path.join(kok, 'telefon', 'veri.json');
    return { kod: r.status, veri: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null };
  };
  const telMac = telKok('mac', 'tam'), telYok = telKok('windows', 'yok'), telTam = telKok('windows', 'tam');
  t('telefon özeti: iki kipte Mac ortak telefon/veri.json yazmaz', telMac.kod !== 0 && telMac.veri === null);
  t('telefon özeti: "yok" kipinde çalışma adı genel ad olur, "tam" kipinde kalır', !JSON.stringify(telYok.veri?.agac ?? []).includes('Gizli') &&
    telYok.veri?.agac?.some(a => /^Çalışma \d/.test(a.ad)) && telTam.veri?.agac?.some(a => a.ad === 'Gizli çalışma adı'));

  // C3-7: aynı istek kimliğiyle yeniden gönderilen not, arada rol değişse de bir kez yazılır
  const kok7 = fs.mkdtempSync(path.join(GECICI, 'istek-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok7, f));
  fs.writeFileSync(path.join(kok7, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac' }));
  fs.writeFileSync(path.join(kok7, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [oda] }));
  const betik7 = `import http from 'node:http'; import fs from 'node:fs'; import altSurec from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module'; import { Readable } from 'node:stream';
    Object.defineProperty(process, 'platform', { value: 'win32' });
    let sunucu; http.Server.prototype.listen = function () { sunucu = this; return this; };
    altSurec.execFile = (_k, _a, _s, tamam) => queueMicrotask(() => tamam(new Error('kapalı'))); altSurec.spawn = () => ({ unref() {} }); syncBuiltinESMExports();
    const zamanla = setInterval; globalThis.setInterval = (...a) => zamanla(...a).unref();
    await import(${JSON.stringify(pathToFileURL(path.join(kok7, 'sunucu.mjs')).href)}); await new Promise(setImmediate);
    const d = await import(${JSON.stringify(pathToFileURL(path.join(kok7, 'devir.mjs')).href)});
    function istek(url, govde) { const g = Readable.from([JSON.stringify(govde)]);
      Object.assign(g, { url, method: 'POST', headers: { host: 'localhost:3737', origin: 'http://localhost:3737', 'content-type': 'application/json' } });
      return new Promise(coz => { let kod; sunucu.emit('request', g, { setHeader() {}, writeHead(k) { kod = k; }, end(ham) { coz([kod, ham ? JSON.parse(ham) : null]); } }); }); }
    const govde = { oda: 'deneme', metin: 'yinelenmesin', kimlik: '00000000-0000-0000-0000-000000000103' };
    const [k1, c1] = await istek('/not', govde); // Windows askıda: devir kuyruğuna
    fs.writeFileSync(${JSON.stringify(path.join(kok7, 'kisi.json'))}, JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'windows', not: 'yazıcı oldu' }));
    const [k2, c2] = await istek('/not', govde); // yanıt ulaşmadı, yeniden gönderildi; Windows artık yazıcı
    for (let i = 0; i < 3; i++) d.devirTuru({ odalar: [] });
    const [k3] = await istek('/not', govde); // bir kez daha
    const g = ${JSON.stringify(path.join(kok7, 'gelen', 'deneme.md'))};
    console.log(JSON.stringify({ k1, k2, k3, devir1: c1.devir === true, ayni: c1.satir === c2.satir, sayi: (fs.existsSync(g) ? fs.readFileSync(g, 'utf8') : '').split('\\n').filter(l => l.includes('yinelenmesin')).length }));`;
  const s7 = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik7], { encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: undefined, OFIS_YEREL: undefined, OFIS_PAYLASIM: undefined, OFIS_NOT_BEKLE_MS: '0', OFIS_PORT: '3737',
      HOME: path.join(kok7, 'ev'), USERPROFILE: path.join(kok7, 'ev'), LOCALAPPDATA: path.join(kok7, 'lad') } }).trim().split('\n').at(-1));
  t('istek kimliği: askıdayken kuyruğa bırakılan not, yazıcı olunca yeniden gönderilse de gelen/\'e bir kez yazılır', s7.k1 === 200 && s7.devir1 && s7.k2 === 200 && s7.ayni && s7.k3 === 200 && s7.sayi === 1);
}

// --- Codex 4. denetim bulguları ---
{
  const winIki = { kisi: { bilgisayarlar: 'iki' }, ortam: kok => ({ OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel'), OFIS_NOT_BEKLE_MS: '0' }) };
  const dk = n => new Date(Date.now() - n * 60_000).toISOString();
  const yaz = (kok, ad, j) => { const f = path.join(kok, ...ad); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof j === 'string' ? j : JSON.stringify(j)); };
  const gelenOku = `const g = path.join(KOK, 'gelen', 'deneme.md'); const gelen = fs.existsSync(g) ? fs.readFileSync(g, 'utf8') : '';`;
  // C4-1: eski bırakma onayı yeniden kullanılmaz; okunamayan nabız ve (bıraktıktan sonra) kayıp nabız yazdırmaz
  const winYazar = (hazirla) => tekRol('win32', `console.log(JSON.stringify(m.ortakYazabilir()))`, kok => hazirla(kok)).sonuc;
  const birakti = kok => yaz(kok, ['ev', 'Library', 'Application Support', 'Ofis', 'veri', 'yazici-durum.json'], { yaziyor: false, birakti: Date.now() - 60_000 }); // win32'de YEREL = KOK
  const birakti2 = kok => { birakti(kok); yaz(kok, ['veri', 'yazici-durum.json'], { yaziyor: false, birakti: Date.now() - 60_000 }); };
  const onay = (kok, z) => yaz(kok, ['paylasim', 'mac.json'], { guncellendi: z, kip: 'tek', askida: true, yazici: 'windows', odalar: [] });
  t('bırakma onayı: bu bilgisayar bıraktıktan ÖNCE yazılmış eski onay sayılmaz, sonra yazılmış onay sayılır',
    winYazar(kok => { birakti2(kok); onay(kok, dk(10)); }) === false && winYazar(kok => { birakti2(kok); onay(kok, dk(0)); }) === true);
  t('bırakma onayı: okunamayan nabız yazdırmaz; nabız yoksa yalnız daha önce bırakılmadıysa yazılır',
    winYazar(kok => yaz(kok, ['paylasim', 'mac.json'], '{"yarım')) === false && winYazar(kok => birakti2(kok)) === false && winYazar(() => {}) === true);
  // C4-2: iki kipte bekleyen Windows yönetici özeti ve teslim kaydı yazmaz; kisi.json tek kipe (yazıcı Mac) çevrilince durur
  const { sonuc: bek } = tekRol('win32', `${yoneticiOku}
    d.devirTuru(tp.topla());
    const once = m.ortakYazabilir();
    fs.writeFileSync(path.join(KOK, 'paylasim', 'mac.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: [] }));
    const izin = m.ortakYazabilir();
    fs.writeFileSync(path.join(KOK, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac' }));
    console.log(JSON.stringify({ ozet: fs.existsSync(yd), islenen: fs.existsSync(path.join(KOK, 'paylasim', 'islenen', 'windows.json')), once, izin, sonra: m.ortakYazabilir() }));`,
    kok => { yoneticiDuzenegi(kok); yaz(kok, ['paylasim', 'mac.json'], { guncellendi: dk(1), kip: 'tek', askida: false, yazici: 'mac', odalar: [] }); }, winIki);
  t('iki kipte bekleyen Windows: yönetici özeti ve teslim kaydı yazılmaz', bek.once === false && bek.ozet === false && bek.islenen === false);
  t('iki kipte başlamış Windows: kisi.json tek kipe (yazıcı Mac) çevrilince yazmayı bırakır', bek.izin === true && bek.sonra === false);
  // C4-3: tek başına teslim edilmiş sonraki not, geç gelen önceki notu "teslim edildi" saydırmaz
  const macNot = (kok, h) => { const ot = 'local_00000000-0000-0000-0000-0000000000bb', ms = `${String(h).repeat(8)}-0000-4000-8000-000000000000`;
    yaz(kok, ['paylasim', 'devir', 'mac', `00000${h}-00000000-${String(h).repeat(8)}.json`], { id: `mac:${ot}:${ms}`, makine: 'mac', tur: 'devir', oda: oda.id, odaAd: oda.ad,
      oturum: ot, mesaj: ms, baslik: 'geç gelen', ozet: `geç gelen özet ${h}`, istekler: [], dosyalar: [], zaman: new Date().toISOString(), yazildi: new Date().toISOString() }); };
  const { sonuc: gec } = tekRol('win32', `d.devirTuru({ odalar: [] });
    const klasor = path.join(KOK, 'paylasim', 'devir', 'mac'); fs.renameSync(path.join(KOK, 'bekleyen.json'), path.join(klasor, '000001-00000000-11111111.json'));
    d.devirTuru({ odalar: [] }); ${gelenOku} console.log(JSON.stringify(gelen));`, kok => { macNot(kok, 2); macNot(kok, 1); fs.renameSync(path.join(kok, 'paylasim', 'devir', 'mac', '000001-00000000-11111111.json'), path.join(kok, 'bekleyen.json')); }, winIki);
  t('birleşik satır: geç eşitlenen önceki not, tek başına teslim edilmiş sonraki notun etiketiyle "teslim edildi" sayılmaz', gec.includes('geç gelen özet 1') && gec.includes('geç gelen özet 2'));
  // C4-4: iki kipte beklerken Windows'un kuyruğa bıraktığı not işaretli ve sonra teslim edilir
  const { sonuc: kuy } = tekRol('win32', `const oda = JSON.parse(fs.readFileSync(path.join(KOK, 'odalar.json'), 'utf8')).odalar[0];
    const [kod, c] = d.macNotuDus(oda, 'beklerken düşülen not');
    const not = JSON.parse(fs.readFileSync(path.join(KOK, 'paylasim', 'devir', 'windows', fs.readdirSync(path.join(KOK, 'paylasim', 'devir', 'windows'))[0]), 'utf8'));
    fs.writeFileSync(path.join(KOK, 'paylasim', 'mac.json'), JSON.stringify({ guncellendi: new Date().toISOString(), odalar: [] }));
    for (let i = 0; i < 3; i++) d.devirTuru({ odalar: [] }); ${gelenOku}
    console.log(JSON.stringify({ kod, tekKip: not.tekKip, sayi: gelen.split('\\n').filter(l => l.includes('beklerken düşülen not')).length }));`,
    kok => yaz(kok, ['paylasim', 'mac.json'], { guncellendi: dk(1), kip: 'tek', askida: false, yazici: 'mac', odalar: [] }), winIki);
  t('iki kipte bekleyen Windows: panodan not kuyruğa işaretli bırakılır, Mac durunca bir kez teslim edilir', kuy.kod === 200 && kuy.tekKip === true && kuy.sayi === 1);
  // C4-5: nabız her kipte son teslim kaydının zamanını taşır; biçimi bozuk ama tarihli kayıt aktarımı süresiz bekletmez
  const { sonuc: ikiNabiz } = tekRol('win32', `d.devirTuru({ odalar: [] }); console.log(JSON.stringify(JSON.parse(fs.readFileSync(path.join(KOK, 'paylasim', 'windows.json'), 'utf8')).islenen ?? null));`,
    kok => yaz(kok, ['paylasim', 'islenen', 'windows.json'], { guncellendi: '2026-11-29T10:00:00.000Z', devirler: {} }), winIki);
  t('iki kip nabzı da son teslim kaydının zamanını taşır', ikiNabiz === '2026-11-29T10:00:00.000Z');
  const kayitZ = dk(2);
  const { sonuc: bozukKayit } = tekRol('darwin', `d.devirTuru({ odalar: [] }); d.devirTuru({ odalar: [] }); ${gelenOku} console.log(JSON.stringify(gelen));`, kok => {
    const ot = 'local_00000000-0000-0000-0000-0000000000cc', ms = '00000000-0000-0000-0000-000000000104';
    yaz(kok, ['paylasim', 'devir', 'windows', '000001-00000000-00000000.json'], { id: `windows:${ot}:${ms}`, makine: 'windows', tur: 'devir', tekKip: true, oda: oda.id, odaAd: oda.ad,
      oturum: ot, mesaj: ms, baslik: 'w', ozet: 'bozuk kayıtta da teslim', istekler: [], dosyalar: [], zaman: new Date().toISOString(), yazildi: new Date().toISOString() });
    yaz(kok, ['paylasim', 'islenen', 'windows.json'], { guncellendi: kayitZ, devirler: null });
    yaz(kok, ['paylasim', 'windows.json'], { guncellendi: new Date().toISOString(), kip: 'tek', askida: true, yazici: 'mac', islenen: kayitZ, odalar: [] });
  });
  t('teslim kaydı biçimi bozuk ama nabızdaki zamana ulaşmış: aktarım süresiz beklemez', bozukKayit.includes('bozuk kayıtta da teslim'));
  // C4-6: iki teslim kaydı ayrışınca daha ileri durum gösterilir; bizde "bekliyor" kalan not öbürünün "aktarıldı" kaydını devralır
  const { sonuc: sira } = tekRol('darwin', `console.log(JSON.stringify(d.devirDurumu()?.notlar?.map(n => n.durum) ?? []))`, kok => {
    const id = 'mac:local_00000000-0000-0000-0000-000000000000:00000000-0000-0000-0000-000000000105';
    yaz(kok, ['paylasim', 'devir', 'mac', '000001-00000000-00000000.json'], { id, makine: 'mac', tur: 'not', tekKip: true, oda: oda.id, ozet: 'x', yazildi: new Date().toISOString() });
    yaz(kok, ['paylasim', 'islenen', 'mac.json'], { devirler: { [id]: 'aktarildi' } });
    yaz(kok, ['paylasim', 'islenen', 'windows.json'], { devirler: { [id]: 'islendi' } });
    yaz(kok, ['paylasim', 'windows.json'], { guncellendi: new Date().toISOString(), kip: 'tek', askida: true, yazici: 'mac', odalar: [] });
  });
  t('giden not durumu: iki kayıttan daha ileri olan ("işlendi") gösterilir', sira[0] === 'islendi');
  const { sonuc: devralBek } = tekRol('win32', `d.devirTuru({ odalar: [] }); console.log(JSON.stringify(JSON.parse(fs.readFileSync(path.join(KOK, 'veri', 'devir-alinan.json'), 'utf8'))));`, kok => {
    const ot = 'local_00000000-0000-0000-0000-0000000000ee', ms = '00000000-0000-0000-0000-000000000106', id = `mac:${ot}:${ms}`;
    yaz(kok, ['paylasim', 'devir', 'mac', '000001-00000000-00000000.json'], { id, makine: 'mac', tur: 'not', tekKip: true, oda: oda.id, oturum: ot, mesaj: ms, ozet: 'x', yazildi: new Date().toISOString() });
    yaz(kok, ['veri', 'devir-alinan.json'], { [id]: { durum: 'bekliyor', ilk: Date.now(), t: Date.now() } });
    yaz(kok, ['paylasim', 'islenen', 'mac.json'], { devirler: { [id]: 'aktarildi' }, dosyalar: { [id]: 'gelen/deneme.md' } });
    yaz(kok, ['paylasim', 'mac.json'], { guncellendi: new Date().toISOString(), kip: 'tek', askida: true, yazici: 'windows', odalar: [] });
  });
  t('rol geri dönünce: bizde "bekliyor" kalan not öbürünün "aktarıldı" kaydını devralır (yeniden teslim edilmez)', Object.values(devralBek).some(a => a.durum === 'aktarildi' && a.devralindi));
  // C4-7: okunamayan kisi.json paylaşılan metni kapatır; saat dilimsiz tekDevral sayılmaz
  const ayarDene = (icerik) => tekRol('darwin', `const { pathToFileURL } = await import('node:url'); const k = await import(pathToFileURL(path.join(KOK, 'kisi.mjs')).href);
    fs.writeFileSync(path.join(KOK, 'kisi.json'), ${JSON.stringify(icerik)}); console.log(JSON.stringify({ pm: k.paylasimMetniOku(), devral: k.tekDevralOku(), yazici: k.tekYaziciOku() }));`).sonuc;
  const bozuk = ayarDene('{"paylasimMetni": "yok", "bilgisayarlar": "te'), dilimsiz = ayarDene(JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac', tekDevral: '2026-11-29T15:30' }));
  const dilimli = ayarDene(JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac', tekDevral: '2026-11-29T15:30:00+03:00' }));
  t('okunamayan kisi.json: paylaşılan metin "yok", yazıcı yok', bozuk.pm === 'yok' && bozuk.yazici === null);
  t('tekDevral: saat dilimsiz değer sayılmaz, saat dilimli sayılır', dilimsiz.devral === null && dilimli.devral === Date.parse('2026-11-29T15:30:00+03:00'));
  // C4-8: doğrudan yazılan notun istek kimliği kalıcıdır: sunucu yeniden başlasa da aynı istek ikinci kez yazılmaz
  const kok8 = fs.mkdtempSync(path.join(GECICI, 'istek8-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok8, f));
  fs.writeFileSync(path.join(kok8, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki' }));
  fs.writeFileSync(path.join(kok8, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [oda] }));
  const gonder = () => execFileSync(process.execPath, ['--input-type=module', '-e', `import http from 'node:http'; import altSurec from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module'; import { Readable } from 'node:stream';
    let sunucu; http.Server.prototype.listen = function () { sunucu = this; return this; };
    altSurec.execFile = (_k, _a, _s, tamam) => queueMicrotask(() => tamam(new Error('kapalı'))); altSurec.spawn = () => ({ unref() {} }); syncBuiltinESMExports();
    const zamanla = setInterval; globalThis.setInterval = (...a) => zamanla(...a).unref();
    await import(${JSON.stringify(pathToFileURL(path.join(kok8, 'sunucu.mjs')).href)}); await new Promise(setImmediate);
    const g = Readable.from([JSON.stringify({ oda: 'deneme', metin: 'kalıcı kimlik', kimlik: '00000000-0000-0000-0000-000000000107' })]);
    Object.assign(g, { url: '/not', method: 'POST', headers: { host: 'localhost:3737', origin: 'http://localhost:3737', 'content-type': 'application/json' } });
    const kod = await new Promise(coz => { let k; sunucu.emit('request', g, { setHeader() {}, writeHead(x) { k = x; }, end() { coz(k); } }); }); console.log(kod);`],
    { encoding: 'utf8', timeout: 15_000, env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok8, 'yerel'), OFIS_PAYLASIM: path.join(kok8, 'paylasim'), OFIS_PORT: '3737',
      HOME: path.join(kok8, 'ev'), USERPROFILE: path.join(kok8, 'ev'), LOCALAPPDATA: path.join(kok8, 'lad') } }).trim().split('\n').at(-1);
  const g1 = gonder(), g2 = gonder();
  const satir8 = fs.readFileSync(path.join(kok8, 'gelen', 'deneme.md'), 'utf8').split('\n').filter(l => l.includes('kalıcı kimlik')).length;
  t('istek kimliği kalıcı: sunucu yeniden başlasa da aynı istek gelen/\'e bir kez yazılır', g1 === '200' && g2 === '200' && satir8 === 1);
  // C5-7: istek kaydı not metnini tutmaz (Windows'ta YEREL Ofis klasörüdür, OneDrive'a eşitlenir)
  const istekKaydi = fs.readFileSync(path.join(kok8, 'yerel', 'veri', 'istekler.json'), 'utf8');
  t('istek kaydı not metnini ve satırı taşımaz (yalnız kimlik ve özet karması)', !istekKaydi.includes('kalıcı kimlik') && istekKaydi.includes('00000000-0000-0000-0000-000000000107'));
}

// --- Codex 5. denetim bulguları (1, 5, 7, 9, 11) ---
{
  const winIki = { kisi: { bilgisayarlar: 'iki' }, ortam: kok => ({ OFIS_MAKINE: 'windows', OFIS_YEREL: path.join(kok, 'yerel'), OFIS_NOT_BEKLE_MS: '0' }) };
  const yaz = (kok, ad, j) => { const f = path.join(kok, ...ad); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof j === 'string' ? j : JSON.stringify(j)); };
  const simdiTz = () => new Date(Date.now() + 1000).toISOString();
  // C5-1: iki kipte Windows, okunamayan ya da tarihi bozuk Mac nabzını "yazmıyor" saymaz (Mac tek kipte yazıyor olabilir);
  // elle devralma (tekDevral) bekleyişi çözer. Nabız yoksa ya da sağlam iki kip nabzıysa eskisi gibi yazar.
  const ikiYazar = (hazirla, kisi = {}) => tekRol('win32', `console.log(JSON.stringify(m.ortakYazabilir()))`, hazirla, { ...winIki, kisi: { ...winIki.kisi, ...kisi } }).sonuc;
  t('iki kip (Windows): okunamayan ya da tarihi bozuk Mac nabzı yazdırmaz',
    ikiYazar(kok => yaz(kok, ['paylasim', 'mac.json'], '{"yarım')) === false && ikiYazar(kok => yaz(kok, ['paylasim', 'mac.json'], { guncellendi: 'dün', kip: 'tek', odalar: [] })) === false);
  t('iki kip (Windows): okunamayan Mac nabzında elle devralma (tekDevral) yazdırır',
    ikiYazar(kok => yaz(kok, ['paylasim', 'mac.json'], '{"yarım'), { tekDevral: simdiTz() }) === true);
  t('iki kip (Windows): Mac nabzı yoksa ya da sağlam iki kip nabzıysa yazar (Hoca\'nın kurulumu)',
    ikiYazar(() => {}) === true && ikiYazar(kok => yaz(kok, ['paylasim', 'mac.json'], { guncellendi: new Date().toISOString(), odalar: [] })) === true);
  t('iki kip (Windows): daha önce bırakmışsa (tek kipten dönüş) Mac nabzı yokken beklenir, elle devralınca yazar',
    ikiYazar(kok => yaz(kok, ['yerel', 'veri', 'yazici-durum.json'], { yaziyor: false, birakti: Date.now() - 60_000 })) === false &&
    ikiYazar(kok => yaz(kok, ['yerel', 'veri', 'yazici-durum.json'], { yaziyor: false, birakti: Date.now() - 60_000 }), { tekDevral: simdiTz() }) === true);
  // C5 denetimi, Yüksek 1: iki kipte geçici yazma engeli (kisi.json bir tur okunamadı) "bıraktım" sayılmaz: ayar düzelince
  // Mac nabzı hiç yokken de Windows yazar
  const { sonuc: gecici } = tekRol('win32', `const f = path.join(KOK, 'kisi.json'), sag = fs.readFileSync(f, 'utf8');
    d.devirTuru({ odalar: [] }); fs.writeFileSync(f, '{"bilgisayarlar": "ik'); d.devirTuru({ odalar: [] }); const bozukken = m.ortakYazabilir();
    fs.writeFileSync(f, sag); d.devirTuru({ odalar: [] }); console.log(JSON.stringify({ bozukken, sonra: m.ortakYazabilir() }));`, () => {}, winIki);
  t('iki kip (Windows): kisi.json bir tur okunamadıysa bekler, düzelince Mac nabzı yokken de yazar (kalıcı bekleme yok)', gecici.bozukken === false && gecici.sonra === true);
  // Son dar denetim, Yüksek: iki kipteki Windows yazıcılığı kisi.json ile açıkça Mac'e bırakırsa (tek kip, tekYazici: "mac")
  // bırakma kaydedilir: iki kipe dönülünce Mac nabzı yokken Mac'in onayı beklenir
  const { sonuc: acikDevir } = tekRol('win32', `const f = path.join(KOK, 'kisi.json'), sag = fs.readFileSync(f, 'utf8');
    d.devirTuru({ odalar: [] }); fs.writeFileSync(f, JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac' })); d.devirTuru({ odalar: [] });
    fs.writeFileSync(f, sag); console.log(JSON.stringify({ sonra: m.ortakYazabilir() }));`, () => {}, winIki);
  t('iki kip (Windows): yazıcılık kisi.json ile Mac\'e açıkça bırakılınca kaydedilir; iki kipe dönüşte Mac nabzı yokken beklenir', acikDevir.sonra === false);
  // C5 denetimi, Yüksek 2: Mac nabzına erişim hatası (dosya yok dışında) yokluk sayılmaz, Windows bekler
  const { sonuc: erisimNabiz } = tekRol('win32', `let kod = null; try { fs.statSync(path.join(KOK, 'engel', 'mac.json')); } catch (h) { kod = h.code; }
    console.log(JSON.stringify({ kod, yazar: m.ortakYazabilir() }));`, kok => fs.writeFileSync(path.join(kok, 'engel'), 'dosya'),
    { ...winIki, ortam: kok => ({ ...winIki.ortam(kok), OFIS_PAYLASIM: path.join(kok, 'engel') }) });
  t('iki kip (Windows): Mac nabzına erişim hatası (ENOENT dışında) yazdırmaz', erisimNabiz.kod === 'ENOENT' || erisimNabiz.yazar === false);
  // C5-5: kisi.json'a erişim hatası (dosya yok dışında) örnek ayara düşmez; başarısız okuma önbellekte kalmaz
  const kisiDene = kod => tekRol('darwin', `const { pathToFileURL } = await import('node:url'); const k = await import(pathToFileURL(path.join(KOK, 'kisi.mjs')).href); ${kod}`,
    kok => fs.writeFileSync(path.join(kok, 'engel'), 'dosya'), { ortam: kok => ({ OFIS_KISI: path.join(kok, 'engel', 'kisi.json') }) }).sonuc;
  const erisim = kisiDene(`let kod = null; try { fs.statSync(path.join(KOK, 'engel', 'kisi.json')); } catch (h) { kod = h.code; } console.log(JSON.stringify({ kod, pm: k.paylasimMetniOku(), okunamadi: !!k.canliAyar().okunamadi }));`);
  t('kisi.json erişim hatası (ENOENT dışında): örnek ayara düşülmez, okunamadı sayılır', erisim.kod === 'ENOENT' || (erisim.pm === 'yok' && erisim.okunamadi));
  const { sonuc: onbellek } = tekRol('darwin', `const { pathToFileURL } = await import('node:url'); const k = await import(pathToFileURL(path.join(KOK, 'kisi.mjs')).href);
    const f = path.join(KOK, 'kisi.json'), z = new Date('2026-11-01T00:00:00Z');
    const sagMetin = JSON.stringify({ bilgisayarlar: 'tek', tekYazici: 'mac', paylasimMetni: 'tam' });
    fs.writeFileSync(f, 'x'.repeat(sagMetin.length)); fs.utimesSync(f, z, z); const bozuk = k.paylasimMetniOku();
    fs.writeFileSync(f, sagMetin); fs.utimesSync(f, z, z); console.log(JSON.stringify({ bozuk, sonra: k.paylasimMetniOku(), yazici: k.tekYaziciOku() }));`);
  t('kisi.json: başarısız okuma önbellekte kalmaz (aynı değişme zamanı ve boyutla düzelen dosya yeniden okunur)', onbellek.bozuk === 'yok' && onbellek.sonra === 'tam' && onbellek.yazici === 'mac');
  // C5-9: eski "silindi" kaydı, satır geri gelince yazılan daha yeni "aktarıldı" kaydını ezmez; yeniden gönderme reddedilir
  const notId = 'mac:local_00000000-0000-0000-0000-000000000000:00000000-0000-0000-0000-000000000102';
  const ayrisik = (macZ, winZ) => tekRol('darwin', `const n = d.devirDurumu()?.notlar?.[0]; const [kod] = d.macNotuYenidenGonder(${JSON.stringify(notId)});
    console.log(JSON.stringify({ durum: n?.durum, kod }));`, kok => {
    yaz(kok, ['paylasim', 'devir', 'mac', '000001-00000000-00000000.json'], { id: notId, makine: 'mac', tur: 'not', tekKip: true, oda: oda.id, oturum: 'local_00000000-0000-0000-0000-000000000000', mesaj: '00000000-0000-0000-0000-000000000102', ozet: 'x', yazildi: new Date().toISOString() });
    yaz(kok, ['paylasim', 'islenen', 'mac.json'], { guncellendi: macZ, devirler: { [notId]: 'aktarildi' } });
    yaz(kok, ['paylasim', 'islenen', 'windows.json'], { guncellendi: winZ, devirler: { [notId]: 'silindi' } });
    yaz(kok, ['paylasim', 'windows.json'], { guncellendi: new Date().toISOString(), kip: 'tek', askida: true, yazici: 'mac', odalar: [] });
  }).sonuc;
  const yeniAkt = ayrisik(new Date().toISOString(), new Date(Date.now() - 3600e3).toISOString());
  const yeniSil = ayrisik(new Date(Date.now() - 3600e3).toISOString(), new Date().toISOString());
  t('giden not durumu: daha yeni "aktarıldı" kaydı eski "silindi" kaydını ezer; yeniden gönderme reddedilir', yeniAkt.durum === 'aktarildi' && yeniAkt.kod === 409);
  t('giden not durumu: daha yeni "silindi" kaydı gösterilir ve yeniden gönderilebilir', yeniSil.durum === 'silindi' && yeniSil.kod === 200);
  // C5-11: teslim kaydı yazılamasa da (devirAl hata verir) gizlilik süpürmesi çalışır: eski "tam" özet kaldırılır
  const { sonuc: sup } = tekRol('win32', `${yoneticiOku}
    try { d.devirTuru({ odalar: [] }); } catch {} console.log(JSON.stringify({ ozet: fs.existsSync(yd) }));`, kok => {
    yaz(kok, ['paylasim', 'yonetici', 'deneme.md'], '# eski\n<!-- paylasimMetni: tam -->\n\nÖzel metin\n');
    fs.mkdirSync(path.join(kok, 'paylasim', 'islenen', 'windows.json'), { recursive: true }); // teslim kaydı yazılamaz (klasör)
    yaz(kok, ['yerel', 'veri', 'devir-alinan.json'], {}); // yerel kayıt sağlam: devirAl teslim kaydını yazmaya çalışır ve hata verir
  }, { ...winIki, kisi: { bilgisayarlar: 'iki', paylasimMetni: 'yok' } });
  t('gizlilik süpürmesi: teslim kaydı yazılamasa da eski "tam" yönetici özeti kaldırılır', sup.ozet === false);
}

// Port doluyken: orada Ofis yoksa "port dolu" deyip 0'dan farklı kodla çıkar; Ofis varsa 0 ile çıkar
{
  const http = await import('node:http');
  const { spawn } = await import('node:child_process');
  const kok = fs.mkdtempSync(path.join(GECICI, 'port-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs', 'takvim.mjs', 'yolda.mjs', 'gunluk.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'iki' }));
  fs.writeFileSync(path.join(kok, 'odalar.json'), JSON.stringify({ katlar: {}, odalar: [] }));
  const dene = async yanitla => {
    const sunucu = http.createServer(yanitla);
    await new Promise(coz => sunucu.listen(0, '127.0.0.1', coz));
    const port = sunucu.address().port;
    // Sahte sunucu bu süreçte çalışır: olay döngüsü dursun diye eşzamanlı (Sync) çağrı kullanılmaz
    const r = await new Promise(coz => {
      const c = spawn(process.execPath, [path.join(kok, 'sunucu.mjs')], { env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: 'windows', OFIS_PORT: String(port),
        OFIS_YEREL: path.join(kok, 'yerel'), OFIS_PAYLASIM: path.join(kok, 'paylasim'), LOCALAPPDATA: path.join(kok, 'lad'), HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev') } });
      let cikti = ''; c.stdout.on('data', p => cikti += p); c.stderr.on('data', p => cikti += p);
      const sure = setTimeout(() => c.kill(), 20_000);
      c.on('exit', kod => { clearTimeout(sure); coz({ kod, cikti }); });
    });
    sunucu.close();
    return r;
  };
  const yabanci = await dene((_, y) => { y.writeHead(200, { 'content-type': 'text/html' }); y.end('<p>başka program</p>'); });
  t('port dolu, Ofis değil: 0\'dan farklı kod, iletide "port dolu" ve OFIS_PORT', yabanci.kod !== 0 && /dolu/.test(yabanci.cikti) && /OFIS_PORT/.test(yabanci.cikti));
  const ofis = await dene((_, y) => { y.writeHead(200, { 'content-type': 'application/json' }); y.end(JSON.stringify({ olusturuldu: new Date().toISOString(), odalar: [] })); });
  t('port dolu, Ofis zaten açık: 0 ile çıkar', ofis.kod === 0 && /zaten açık/.test(ofis.cikti));
}

console.log(`\n${gecti} geçti, ${kaldi} kaldı`);
fs.rmSync(GECICI, { recursive: true, force: true });
process.exit(kaldi ? 1 : 0);
