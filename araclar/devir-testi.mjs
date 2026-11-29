// Ofis · devir düzeninin testleri (gerçek dosyalara dokunmaz; geçici bir kopyada çalışır).
// Kullanım: node araclar/devir-testi.mjs   (Mac'te ya da Windows'ta; iki makinenin rolünü OFIS_MAKINE ile canlandırır)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KAYNAK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GECICI = fs.mkdtempSync(path.join(os.tmpdir(), 'ofis-devir-'));
// Test yarıda kesilse de (hata, Ctrl+C) geçici klasör silinsin.
const temizle = () => { try { fs.rmSync(GECICI, { recursive: true, force: true }); } catch {} };
process.on('exit', temizle);
for (const sinyal of ['SIGINT', 'SIGTERM']) process.on(sinyal, () => { temizle(); process.exit(130); });
const KOK = path.join(GECICI, 'Ofis');
fs.mkdirSync(KOK);
for (const f of ['makine.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(KOK, f));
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
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K3, f));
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
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'devir.mjs', 'kisi.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K4, f));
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
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K2, f));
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
function panodaNot(kip, makine, { nabizYasi = kip === 'tek' && !makine ? null : 0, platform = 'darwin', agacDenemesi = false, nabziEskit = false, acilisBekle = 0, kendiNabizYasi = null, karsiEk = {} } = {}) {
  const kok = fs.mkdtempSync(path.join(GECICI, `${kip}-`));
  const ev = path.join(kok, 'ev'), paylasim = path.join(kok, 'paylasim');
  const yerelMakine = makine ?? (platform === 'darwin' ? 'mac' : 'windows');
  const karsi = yerelMakine === 'mac' ? 'windows' : 'mac';
  fs.mkdirSync(paylasim, { recursive: true });
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs']) {
    fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  }
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: kip }));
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
    if (${nabziEskit}) {
      fs.writeFileSync(${JSON.stringify(karsiDosya)}, JSON.stringify({ guncellendi: new Date(Date.now() - 61 * 60_000).toISOString(), odalar: [] }));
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
    console.log(JSON.stringify({ kod, cevap, evreKod, gelen, gelenVardi, geriKod, geriAlindi, asildi, aktarilan, devir: JSON.parse(veri).devir, yerel: m.YEREL, nesneKod, htmlKod, bagKod }));`;
  const sonuc = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: makine, OFIS_YEREL: undefined, OFIS_PAYLASIM: paylasim,
      OFIS_NOT_BEKLE_MS: '0', OFIS_ACILIS_BEKLE_MS: String(acilisBekle), OFIS_PORT: '3737', HOME: ev, USERPROFILE: ev } }).trim().split('\n').at(-1));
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
  const tek = panodaNot('tek');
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

// --- Tek kipte karşı bilgisayarın nabzı ve devir önizlemesi ---
{
  // İki bilgisayar da tek kipte ve açık: askıda iki bilgisayar düzenine dönülür (Windows ana kalır, Mac yazmaz).
  const macTaze = panodaNot('tek', undefined, { nabizYasi: 1, platform: 'darwin', agacDenemesi: true });
  t('tek kip (Mac): taze Windows nabzında gelen/ yazılmaz, devir notu oluşur', macTaze.kod === 200 && !macTaze.gelenVardi &&
    macTaze.notlar[0]?.ozet === yeniNot && macTaze.ozetYazildi && macTaze.devir?.uyari?.startsWith('Windows da açık') && macTaze.geriKod === 200);
  t('tek kip (Mac): taze nabızda evre ve aşıldı kaydı yazılmaz', macTaze.evreKod === 409 && macTaze.asildi === false);
  const winTaze = panodaNot('tek', undefined, { nabizYasi: 1, platform: 'win32', agacDenemesi: true });
  t('tek kip (Windows): taze Mac nabzında askı karşılıklı değil, Windows ana kalır ve gelen/ yazar', winTaze.kod === 200 &&
    winTaze.gelen.includes(yeniNot) && !winTaze.notlar.length && winTaze.devir?.uyari?.startsWith('Mac de açık') && winTaze.geriKod === 200 && winTaze.geriAlindi);
  t('tek kip (Windows): taze Mac nabzında evre ve aşıldı kaydı yazılır', winTaze.evreKod === 200 && winTaze.asildi === true);
  t('tek kip (Windows): uyarı Windows\'un ana olduğunu söyler', /Ana bilgisayar Windows \(bu bilgisayar\)/.test(winTaze.devir?.uyari ?? ''));
  // "İki ana" penceresi: Mac Windows'u görmüyor (nabzında ana ve askıda değil) → Windows durur, notu devir notu olur
  const winDur = panodaNot('tek', undefined, { nabizYasi: 1, platform: 'win32', agacDenemesi: true, karsiEk: { kip: 'tek', ana: true, askida: false } });
  t('tek kip (Windows): Mac ana ve askıda değilse Windows durur (gelen/ ve evre yazılmaz, not devir notu olur)', winDur.kod === 200 && !winDur.gelenVardi &&
    winDur.notlar[0]?.ozet === yeniNot && winDur.notlar[0]?.tekKip === true && winDur.evreKod === 409 && winDur.asildi === false);
  t('tek kip (Windows): durunca uyarı ve nabız bunu söyler', winDur.devir?.askida === true && /Mac de açık ve ana bilgisayar/.test(winDur.devir?.uyari ?? '') &&
    winDur.kendiNabizJson?.askida === true && winDur.kendiNabizJson?.ana === true);
  const winAna = panodaNot('tek', undefined, { nabizYasi: 1, platform: 'win32', karsiEk: { kip: 'tek', ana: true, askida: true } });
  t('tek kip (Windows): Mac askıdaysa Windows ana kalır ve yazar', winAna.kod === 200 && winAna.gelen.includes(yeniNot) && !winAna.notlar.length &&
    winAna.devir?.askida === false && winAna.kendiNabizJson?.askida === false);
  t('tek kip (Mac): Windows açıkken nabzına askida:true yazar, uyarı Windows\'u ana gösterir', macTaze.kendiNabizJson?.askida === true &&
    macTaze.kendiNabizJson?.ana === true && /Ana bilgisayar Windows:/.test(macTaze.devir?.uyari ?? ''));
  const eski = panodaNot('tek', undefined, { nabizYasi: 61, agacDenemesi: true });
  t('tek kip: 60 dk\'dan eski nabızda gelen/ ve aşıldı kaydı yazılır', eski.kod === 200 && eski.gelen.includes(yeniNot) &&
    !eski.notlar.length && !eski.devir?.uyari && eski.evreKod === 200 && eski.asildi === true);
  const gecis = panodaNot('tek', undefined, { nabizYasi: 1, nabziEskit: true });
  t('tek kip: nabız eskidiğinde bekleyen devir notu bir kez aktarılır', !gecis.gelen &&
    gecis.aktarilan.split('\n').filter(satir => satir.includes(yeniNot)).length === 1);
  const onizleme = (ham, sinir) => rol('mac', `console.log(d._test.devirOnizleme(${JSON.stringify(ham)}, ${sinir}))`);
  t('devir önizlemesi: Markdown temizlendikten sonra kısaltılır', onizleme('**kalın metin uzun**', 10) === 'kalın met…');
  t('devir önizlemesi: başlık, liste, eğik, kod ve bağlantı düz metin olur',
    onizleme('## Başlık ##\n- **Kalın ve *eğik***\n1. `a_b` [Bağlantı](https://ornek.test/(yol))', 120) === 'Başlık Kalın ve eğik a_b Bağlantı');
  t('devir önizlemesi: alıntı, çizili, çok satırlı kod/kalın/eğik ve başvuru bağlantısı düz metin olur',
    onizleme('> alıntı satırı\n> ikinci\n\n~~eski~~ yeni `çok\nsatırlı` **kalın\nsürer** ve *eğik\nde* [Metin][r1] ile [Boş][]\n\n[r1]: https://ornek.test/x "Başlık"', 200)
      === 'alıntı satırı ikinci eski yeni çok satırlı kalın sürer ve eğik de Metin ile Boş');
  t('devir önizlemesi: işaretler boş satırı aşmaz; temizlik kısaltmadan önce', onizleme('**a\n\nb** `x\n\ny`', 200) === '**a b** `x y`' &&
    onizleme('~~çok uzun çizili~~', 8) === 'çok uzu…' && onizleme('> [uzun bağlantı metni][r]\n\n[r]: https://ornek.test/', 10) === 'uzun bağl…');

  // Nabız tazelik eşiği yazma aralığının (30 dk) iki katı: 45 dk'lık nabız hâlâ taze
  const orta = panodaNot('tek', undefined, { nabizYasi: 45 });
  t('tek kip: 45 dk\'lık Windows nabzı taze sayılır (eşik 60 dk), Mac gelen/ yazmaz', !orta.gelenVardi && orta.notlar[0]?.ozet === yeniNot);
  // Açılış beklemesi: ilk nabız hemen yazılır, bekleme bitene dek ortak dosyalara yazılmaz
  for (const platform of ['darwin', 'win32']) {
    const acilis = panodaNot('tek', undefined, { platform, acilisBekle: 10 * 60_000, kendiNabizYasi: 3 });
    t(`tek kip açılışı (${platform === 'darwin' ? 'Mac' : 'Windows'}): ilk nabız hemen yazılır, beklemede gelen/ ve evre yazılmaz`,
      Date.parse(acilis.kendiNabiz) > Date.parse(acilis.kendiOnceki) && !acilis.gelenVardi && acilis.notlar[0]?.ozet === yeniNot &&
      acilis.evreKod === 409 && acilis.devir?.uyari?.startsWith('Ofis yeni açıldı'));
  }
  const ikiAcilis = panodaNot('iki', 'windows', { acilisBekle: 10 * 60_000, kendiNabizYasi: 3 });
  t('iki bilgisayar kipi (Windows): açılış beklemesi yok, nabız eski düzende', ikiAcilis.kod === 200 && ikiAcilis.cevap.dosya === 'gelen/deneme.md' && ikiAcilis.evreKod === 200 && ikiAcilis.kendiNabiz === ikiAcilis.kendiOnceki);
}

// Tek kipte bir rolü (gerçek platform yollarıyla) ayrı süreçte çalıştırır: kisi.json → bilgisayarlar: "tek"
function tekRol(platform, kod, hazirla = () => {}) {
  const kok = fs.mkdtempSync(path.join(GECICI, 'tekrol-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
  fs.writeFileSync(path.join(kok, 'kisi.json'), JSON.stringify({ bilgisayarlar: 'tek' }));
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
    env: { ...process.env, OFIS_KISI: undefined, OFIS_MAKINE: undefined, OFIS_YEREL: undefined, OFIS_PAYLASIM: undefined, HOME: path.join(kok, 'ev'), USERPROFILE: path.join(kok, 'ev') } });
  return { kok, sonuc: JSON.parse(cikti.trim().split('\n').at(-1)) };
}

// Aşıldı işareti yazılamazken bellekte bekler: A→B→A dönüşünde eski elle seçim geri gelmez; izin gelince yazılır
{
  const { sonuc } = tekRol('darwin', `
    const nabiz = dk => fs.writeFileSync(path.join(KOK, 'paylasim', 'windows.json'), JSON.stringify({ guncellendi: new Date(Date.now() - dk * 60_000).toISOString(), odalar: [] }));
    const durum = e => fs.writeFileSync(path.join(KOK, 'durum', 'deneme.md'), 'evre: ' + e + '\\n');
    const agacYolu = path.join(KOK, 'veri', 'agac.json');
    const evre = () => tp.topla().odalar.find(o => o.id === 'deneme')?.evre;
    const kayit = () => JSON.parse(fs.readFileSync(agacYolu, 'utf8')).deneme;
    nabiz(1);
    durum('meyve'); const b = evre();
    durum('cicek'); const a = evre();
    const yazilmadi = kayit().asildi === false;
    nabiz(61); const izinli = evre();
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
  for (const f of ['makine.mjs', 'topla.mjs', 'bellek.mjs', 'kisi.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(K5, f));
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

// Uyku dönüşü: iki tur arası 5 dk'dan uzunsa açılış beklemesi yeniden başlar ve nabız hemen yazılır
{
  const { sonuc } = tekRol('darwin', `
    const nabizDosya = path.join(KOK, 'paylasim', 'mac.json');
    const eskit = () => { const j = JSON.parse(fs.readFileSync(nabizDosya, 'utf8')); j.guncellendi = new Date(Date.now() - 10 * 60_000).toISOString(); fs.writeFileSync(nabizDosya, JSON.stringify(j)); return j.guncellendi; };
    const t0 = Date.now() - 10 * 60_000;
    const u1 = m.turNabzi(t0), u2 = m.turNabzi(t0 + 60_000), bekle1 = m.acilisBekleniyor();
    d.devirTuru({ odalar: [] }); const eski = eskit(); d.devirTuru({ odalar: [] });
    const yazilmadi = JSON.parse(fs.readFileSync(nabizDosya, 'utf8')).guncellendi === eski;
    const u3 = m.turNabzi(Date.now() + 1), bekle2 = m.acilisBekleniyor();
    d.devirTuru({ odalar: [] });
    const tazelendi = Date.parse(JSON.parse(fs.readFileSync(nabizDosya, 'utf8')).guncellendi) > Date.parse(eski);
    console.log(JSON.stringify({ u1, u2, bekle1, u3, bekle2, yazilmadi, tazelendi, yazamaz: !m.ortakYazabilir() }));`);
  t('uyku: kısa aralık uyku sayılmaz', sonuc.u1 === false && sonuc.u2 === false && sonuc.bekle1 === false && sonuc.yazilmadi);
  t('uyku: 5 dk\'dan uzun aralıkta açılış beklemesi yeniden başlar, nabız hemen yazılır', sonuc.u3 === true && sonuc.bekle2 && sonuc.yazamaz && sonuc.tazelendi);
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
  });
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

// Port doluyken: orada Ofis yoksa "port dolu" deyip 0'dan farklı kodla çıkar; Ofis varsa 0 ile çıkar
{
  const http = await import('node:http');
  const { spawn } = await import('node:child_process');
  const kok = fs.mkdtempSync(path.join(GECICI, 'port-'));
  for (const f of ['makine.mjs', 'kisi.mjs', 'devir.mjs', 'topla.mjs', 'bellek.mjs', 'sunucu.mjs', 'vekil.mjs', 'kitaplik.mjs']) fs.copyFileSync(path.join(KAYNAK, f), path.join(kok, f));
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
