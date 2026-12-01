// Takvim (30.11.2026): odaların tarihli işleri, son tarihleri ve ortak takvim.md tek listede.
// Kaynaklar (kesinden tahmine):
//   1. takvim.md (Ofis klasörü): "- 2026-12-03 · toplantı · Örnek Oda ortak toplantısı"
//      ya da aralık "- 2026-12-01..2026-12-05 · sınav haftası". Ofis yöneticisi ve Hoca yazar.
//   2. Durum dosyasındaki "son tarih:" alanı.
//   3. Durum dosyasındaki tarihli iş: "- [ ] 2026-12-03 · <iş>" (tarih başta).
//   4. Tahmin: sıradaki / bekleyen / açık işlerin metninde geçen "3 Aralık", "6 Ara", "01.12" gibi tarihler.
// Tarihler yerel gün olarak "YYYY-AA-GG" tutulur.
import fs from 'node:fs';

const AYLAR = { oca: 1, şub: 2, sub: 2, mar: 3, nis: 4, may: 5, haz: 6, tem: 7, ağu: 8, agu: 8, eyl: 9, eki: 10, kas: 11, ara: 12 };
const iki = n => String(n).padStart(2, '0');
export const gunDizisi = d => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
const gecerliMi = (y, a, g) => { const d = new Date(y, a - 1, g); return d.getFullYear() === y && d.getMonth() === a - 1 && d.getDate() === g; };

// Yılı verilmemiş gün/ay: bugünden en çok 60 gün geride ya da 300 gün ileride kalan yıl seçilir.
function yilSec(a, g, simdi) {
  const bugun = new Date(simdi); bugun.setHours(0, 0, 0, 0);
  for (const y of [bugun.getFullYear(), bugun.getFullYear() + 1, bugun.getFullYear() - 1]) {
    if (!gecerliMi(y, a, g)) continue;
    const fark = (new Date(y, a - 1, g) - bugun) / 864e5;
    if (fark >= -60 && fark <= 300) return y;
  }
  return null;
}

// Serbest metindeki tarihler (tahmin). Saat ("23.59"), ölçü ("2.700"), bölüm numarası ("1.2") karışmasın diye
// nokta biçimi yalnız iki haneli gün ve ay iken ("01.12", "19.11"; "3.1", "v3.3" bölüm numarasıdır), öncesi harf, rakam
// ya da nokta değilken alınır.
export function tarihleriBul(metin, simdi = Date.now()) {
  const t = String(metin ?? ''), bulunan = new Set();
  for (const m of t.matchAll(/(?<![\d.])(\d{4})-(\d{2})-(\d{2})(?![\d])/g)) {
    const [y, a, g] = [+m[1], +m[2], +m[3]]; if (gecerliMi(y, a, g)) bulunan.add(`${y}-${iki(a)}-${iki(g)}`);
  }
  // Ay adı: tam ad ("Aralık'ta" olur, ardından harf gelmez) ya da üç harf kısaltması. Kısaltma ("Ara", "Kas", "May")
  // günlük sözcükle karışmasın diye ("3 ara rapor") ardından yalnız nokta, kapanan ayraç, virgül, noktalı virgül, satır
  // sonu ya da yıl gelebilir ("(6 Ara)", "6 Ara.", "6 Ara 2026"). Büyük harfli yazım ("5 EKİM") için metin Türkçe kurala
  // göre küçültülerek aranır. "3-5 Aralık" aralığının iki ucu da alınır.
  const k = t.toLocaleLowerCase('tr');
  const TAM = 'ocak|şubat|subat|mart|nisan|mayıs|mayis|haziran|temmuz|ağustos|agustos|eylül|eylul|ekim|kasım|kasim|aralık|aralik';
  const KISA = 'oca|şub|sub|mar|nis|may|haz|tem|ağu|agu|eyl|eki|kas|ara';
  const ayRe = new RegExp(`(?<![\\d.:])(\\d{1,2})(?:\\s*[-–]\\s*(\\d{1,2}))?\\s+(?:(${TAM})(?!\\p{L})|(${KISA})(?=\\.|\\)|,|;|$|\\s+\\d{4}))\\.?(?:\\s+(\\d{4}))?`, 'gu');
  for (const m of k.matchAll(ayRe)) {
    const a = AYLAR[(m[3] ?? m[4]).slice(0, 3)];
    for (const gs of [m[1], m[2]].filter(Boolean)) {
      const g = +gs; const y = m[5] ? +m[5] : yilSec(a, g, simdi);
      if (y && gecerliMi(y, a, g)) bulunan.add(`${y}-${iki(a)}-${iki(g)}`);
    }
  }
  // "saat 10.12" saattir, tarih değil.
  for (const m of k.matchAll(/(?<![\p{L}\d.:,])(?<!saat\s*:?\s*)(\d{2})\.(\d{2})(?:\.(\d{4}))?(?![\d]|\.\d)/gu)) {
    const g = +m[1], a = +m[2]; if (a < 1 || a > 12 || g < 1 || g > 31) continue;
    const y = m[3] ? +m[3] : yilSec(a, g, simdi);
    if (y && gecerliMi(y, a, g)) bulunan.add(`${y}-${iki(a)}-${iki(g)}`);
  }
  return [...bulunan];
}

// Değerdeki ilk tarih, "·" parçalarının sırasıyla (danışmanlık satırları; gunluk.mjs de bunu kullanır).
// gecmis: "son temas" geçmişi anlatır; yılı yazılmamış günün yılı bugünden geriye seçilir ("1 Ocak" → bu yılın 1 Ocak'ı,
// "30 Eylül" → geçen Eylül). Görüşme ileriye dönüktür: olağan yıl seçimi.
const YIL_VAR = /\d{4}/;
export function ilkTarih(deger, simdi = Date.now(), { gecmis = false } = {}) {
  for (const parca of String(deger ?? '').split(/\s*·\s*/)) {
    const bul = tarihleriBul(parca, gecmis ? simdi - 240 * 864e5 : simdi);
    if (!bul.length) continue;
    let t = bul[0];
    if (gecmis && !YIL_VAR.test(parca.replace(/\b\d{1,2}[./-]\d{1,2}\b/g, ''))) {
      if (t > gunDizisi(new Date(simdi))) t = `${Number(t.slice(0, 4)) - 1}${t.slice(4)}`;
    }
    return t;
  }
  return null;
}

// "- 2026-12-03 · …" ya da "- 2026-12-01..2026-12-05 · …"
export function takvimSatiri(satir) {
  const m = String(satir).trim().match(/^[-*]\s+(?:\[( |x|X)\]\s+)?(\d{4}-\d{2}-\d{2})(?:\s*\.\.\s*(\d{4}-\d{2}-\d{2}))?\s*·\s*(.+)$/);
  if (!m) return null;
  const gecerli = s => { const [y, a, g] = s.split('-').map(Number); return gecerliMi(y, a, g); };
  if (!gecerli(m[2]) || (m[3] && !gecerli(m[3]))) return null; // 2026-02-30 gibi geçersiz tarih okunmaz
  let [tarih, bitis] = [m[2], m[3] ?? null];
  if (bitis && bitis < tarih) [tarih, bitis] = [bitis, tarih]; // ters yazılmış aralık
  return { bitti: !!m[1] && m[1] !== ' ', tarih, bitis, metin: m[4].trim() };
}

export function takvimDosyasiOku(dosya) {
  let ham; try { ham = fs.readFileSync(dosya, 'utf8'); } catch { return []; }
  ham = ham.replace(/<!--[\s\S]*?-->/g, ''); // açıklamadaki örnek satırlar okunmaz
  return ham.split(/\r?\n/).map(takvimSatiri).filter(x => x && !x.bitti);
}

// Bütün kaynaklardan [simdi - geri, simdi + ileri] gün aralığındaki kayıtlar.
export function takvimTopla(odalar, takvimDosyasi, simdi = Date.now(), { geri = 14, ileri = 45 } = {}) {
  const bugun = new Date(simdi); bugun.setHours(0, 0, 0, 0);
  // Takvim günü ekleme setDate ile (yaz saati geçişinde sabit milisaniye bir gün kaydırır).
  const gunEkle = n => { const x = new Date(bugun); x.setDate(x.getDate() + n); return gunDizisi(x); };
  const alt = gunEkle(-geri), ust = gunEkle(ileri);
  const icinde = (t, b) => (b ?? t) >= alt && t <= ust;
  const kayit = [];
  for (const k of takvimDosyasiOku(takvimDosyasi)) if (icinde(k.tarih, k.bitis)) kayit.push({ ...k, kaynak: 'takvim', oda: null });
  for (const o of odalar) {
    const d = o.durum; if (!d) continue;
    const gecerliT = s => { const [y, a, g] = s.split('-').map(Number); return gecerliMi(y, a, g); };
    const ekle = (tarih, metin, kaynak) => { if (gecerliT(tarih) && icinde(tarih)) kayit.push({ tarih, bitis: null, metin, kaynak, oda: o.id }); };
    if (d.sonTarih && /^\d{4}-\d{2}-\d{2}$/.test(d.sonTarih)) ekle(d.sonTarih, d.alanlar?.['sıradaki'] ?? 'son tarih', 'sontarih');
    const kesin = new Set();
    // Danışmanlık: "sonraki görüşme · Ad: 2026-12-05" kesin kayıttır (gunluk.mjs)
    for (const [a, deger] of Object.entries(d.alanlar ?? {})) {
      const g = a.match(/^sonraki görüşme(?: · (.+))?$/); if (!g) continue;
      const t = ilkTarih(deger, simdi); if (!t) continue;
      // Görüşmeden sonra temas yazılmışsa görüşme yapılmıştır: "geciken" sayılmasın. İleri tarihli (yanlış) temas sayılmaz
      // (danışmanlık izindeki kuralla aynı: gunluk.mjs → temasTopla).
      const temas = ilkTarih(d.alanlar[`son temas${g[1] ? ` · ${g[1]}` : ''}`], simdi, { gecmis: true });
      if (temas && temas >= t && temas <= gunDizisi(bugun)) continue;
      ekle(t, `Görüşme${g[1] ? ` · ${g[1]}` : ''}`, 'is'); kesin.add(t);
    }
    for (const is of d.isler ?? []) {
      if (is.bitti) continue;
      const m = String(is.metin).match(/^(\d{4}-\d{2}-\d{2})\s*·\s*(.+)$/);
      if (m) { ekle(m[1], m[2], 'is'); kesin.add(m[1]); continue; }
    }
    // Tahmin: yalnız bugün ve sonrası (metindeki geçmiş tarih çoğu kez kaydın yazıldığı gündür: "(29.11, Hoca)");
    // aynı odada aynı güne kesin kayıt varsa yazılmaz.
    const bugunD = gunDizisi(bugun);
    const metinler = [['sıradaki', d.alanlar?.['sıradaki']], ['bekleyen', d.alanlar?.bekleyen], ...(d.isler ?? []).filter(i => !i.bitti && !i.yolda && !/^\d{4}-\d{2}-\d{2}\s*·/.test(i.metin)).map(i => ['iş', i.metin])];
    const gorulen = new Set([...kesin, d.sonTarih]);
    for (const [, m] of metinler) for (const t of tarihleriBul(m, simdi)) {
      if (t < bugunD || gorulen.has(t)) continue; gorulen.add(t);
      ekle(t, m, 'tahmin');
    }
  }
  return kayit.sort((a, b) => a.tarih.localeCompare(b.tarih) || (a.kaynak === 'tahmin') - (b.kaynak === 'tahmin'));
}
