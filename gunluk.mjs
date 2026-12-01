// Danışmanlık izi ve "Bugün 3 iş" (30.11.2026). Token harcamaz; durum dosyalarından ve toplanmış veriden hesaplar.
//
// Danışmanlık izi: öğrencisi olan odanın 👑 yöneticisi durum dosyasına yazar (tek öğrenci için ad verilmeyebilir):
//   son temas · <Ad>: 2026-11-19 · WhatsApp, taslak geldi
//   sonraki görüşme · <Ad>: 2026-12-05
// Değerin ilk tarihi okunur (ISO ya da "19.11.2026", "5 Aralık"); kalanı not. Durum:
//   planlı    — ileri tarihli görüşme var
//   geçti     — görüşme günü geçti, ondan sonra temas yazılmadı
//   sessiz    — son temastan bu yana 14+ gün (ileri görüşme yok)
//   tamam     — son 14 günde temas var
//   bilinmiyor — satır var ama tarihi okunamadı
// Adlar yalnız yerelde kalır: telefon sayfasına baş harf gider, dış modele hiç gitmez.
//
// Bugün 3 iş: bütün odalardaki adaylardan puanla seçilen kısa liste (bugünkü/geciken tarihler, yaklaşan teslimler,
// karar satırları, editöre yazılacak yolda çalışmaları, sessiz öğrenciler, odaktaki odaların sıradaki işi).
// Aynı odadan bir, aynı türden en çok iki iş üste çıkar; panoda "geç" denen iş yerini sıradakine bırakır (8 aday gider).
import { ilkTarih, gunDizisi } from './takvim.mjs';
export { ilkTarih };

const GUN = 864e5;
export const SESSIZ_TEMAS_GUN = 14;
const TEMAS = /^(son temas|sonraki görüşme)(?: · (.+))?$/;

function gunFarkiYap(simdi) {
  const bugun = new Date(simdi); bugun.setHours(0, 0, 0, 0);
  return s => { const [y, a, g] = s.split('-').map(Number); return Math.round((bugun - new Date(y, a - 1, g)) / GUN); };
}

// Bir odanın temas satırları → öğrenci başına kayıt
export function temasOku(alanlar, simdi = Date.now()) {
  const kisiler = new Map();
  for (const [anahtar, deger] of Object.entries(alanlar ?? {})) {
    const m = anahtar.match(TEMAS); if (!m) continue;
    const ad = (m[2] ?? '').trim();
    if (!kisiler.has(ad)) kisiler.set(ad, { ad, sonTemas: null, sonraki: null, not: null, hatali: false });
    const k = kisiler.get(ad);
    const gecmis = m[1] === 'son temas';
    const t = ilkTarih(deger, simdi, { gecmis });
    if (!t) { k.hatali = true; continue; }
    if (gecmis) {
      k.sonTemas = t;
      // Not: tarihi taşıyan ilk parça dışındakiler ("2026-11-19 · WhatsApp, taslak geldi" → "WhatsApp, taslak geldi")
      const parcalar = String(deger).split(/\s*·\s*/).filter(Boolean);
      const ilk = parcalar.findIndex(p => ilkTarih(p, simdi, { gecmis }) === t);
      k.not = parcalar.filter((_, i) => i !== ilk).join(' · ') || null;
    } else k.sonraki = t;
  }
  return [...kisiler.values()];
}

export function temasTopla(odalar, simdi = Date.now()) {
  const gunOnce = gunFarkiYap(simdi);
  const liste = [];
  for (const o of odalar ?? []) {
    if (!o.durum) continue;
    for (const k of temasOku(o.durum.alanlar, simdi)) {
      // İleri tarihli "son temas" yanlış yazılmıştır: temas sayılmaz, satır hatalı gösterilir.
      const ileri = k.sonTemas && gunOnce(k.sonTemas) < 0;
      const sessizGun = k.sonTemas && !ileri ? gunOnce(k.sonTemas) : null;
      if (ileri) k.hatali = true;
      let durum;
      if (k.sonraki && gunOnce(k.sonraki) <= 0) durum = 'planli';
      else if (k.sonraki && (sessizGun == null || k.sonTemas < k.sonraki)) durum = 'gecti';
      else if (sessizGun == null) durum = 'bilinmiyor';
      else durum = sessizGun >= SESSIZ_TEMAS_GUN ? 'sessiz' : 'tamam';
      liste.push({ oda: o.id, ad: k.ad, sonTemas: ileri ? null : k.sonTemas, sonraki: k.sonraki, sessizGun, durum, hatali: k.hatali,
        sonrakiGun: k.sonraki ? -gunOnce(k.sonraki) : null });
    }
  }
  const SIRA = { gecti: 0, sessiz: 1, bilinmiyor: 2, planli: 3, tamam: 4 };
  return liste.sort((a, b) => SIRA[a.durum] - SIRA[b.durum] || (b.sessizGun ?? -1) - (a.sessizGun ?? -1));
}

// --- Bugün 3 iş ---
const kisalt = (s, n = 140) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// "Geç" anahtarı: iki ayrı 32 bitlik özet (FNV-1a ve 31 tabanlı) yan yana; tek özetteki çakışma ("Aa"/"BB") olmaz
function anahtarYap(s) {
  let a = 0x811c9dc5, b = 0;
  for (const c of s) { const k = c.codePointAt(0); a = Math.imul(a ^ k, 0x01000193); b = (Math.imul(b, 31) + k) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function bugunAdaylari(v, { odak = [], simdi = Date.now() } = {}) {
  const gunOnce = gunFarkiYap(simdi);
  const bugunD = gunDizisi(new Date(simdi));
  const odalar = (v.odalar ?? []).filter(o => !o.gizli);
  const odaVar = new Set(odalar.map(o => o.id));
  const aday = [];
  const ekle = (tur, oda, metin, neden, puan) => { if (!metin) return; aday.push({ tur, oda, metin: kisalt(metin), neden, puan, anahtar: anahtarYap(`${tur}|${oda ?? ''}|${metin}`) }); };
  // 1. Bugünkü ve geciken kesin tarihler (takvim.md, tarihli iş); 2. yaklaşan son tarih
  for (const k of v.takvim ?? []) {
    if (k.kaynak === 'tahmin' || (k.oda && !odaVar.has(k.oda))) continue;
    const bas = gunOnce(k.tarih), son = gunOnce(k.bitis ?? k.tarih);
    if (k.kaynak === 'sontarih') {
      const kalan = -bas; // gün
      if (kalan < -14 || kalan > 3) continue;
      const o = odalar.find(x => x.id === k.oda);
      ekle('teslim', k.oda, o?.durum?.alanlar?.['sıradaki'] || k.metin, kalan < 0 ? `teslim ${-kalan} gün geçti` : kalan === 0 ? 'bugün teslim' : `teslime ${kalan} gün`, kalan < 0 ? 88 : 92 - kalan * 4);
    } else if (bas >= 0 && son <= 0) ekle('bugun', k.oda, k.metin, k.bitis ? 'bu aralıkta' : 'bugün', 100);
    else if (son > 0 && son <= 14 && k.kaynak === 'is') ekle('geciken', k.oda, k.metin, `${son} gün gecikti`, 90 - Math.min(son, 10));
  }
  // 3. Karar satırları: odada en çok bir (bir işi bekleten, kısa olan önce)
  for (const o of odalar) {
    const kararlar = (o.durum?.isler ?? []).filter(i => !i.bitti && i.karar);
    if (!kararlar.length) {
      // Karar satırı yazılmamış odada eski serbest satırlardan tahmin (Karar kutusundaki soluk satırlar): düşük puan
      const tahmin = (o.durum?.isler ?? []).filter(i => !i.bitti && i.seniBekler);
      if (tahmin.length) ekle('karar', o.id, tahmin[0].metin, `seni bekliyor olabilir${tahmin.length > 1 ? ` · odada ${tahmin.length} iş` : ''}`, 50 + Math.min(tahmin.length, 5));
      continue;
    }
    const puanla = i => 70 + (i.karar.engel ? 8 : 0) + (i.karar.dk && i.karar.dk <= 15 ? 4 : 0);
    const i = kararlar.sort((a, b) => puanla(b) - puanla(a))[0];
    ekle('karar', o.id, `Karar: ${i.karar.soru || i.metin}`, [i.karar.dk ? `≈ ${i.karar.dk} dk` : null, i.karar.engel ? `bekleyen: ${i.karar.engel}` : null, kararlar.length > 1 ? `odada ${kararlar.length} karar` : null].filter(Boolean).join(' · ') || 'karar bekliyor', puanla(i));
  }
  // 4. Yolda: 60 gündür haber yok
  for (const y of v.yolda ?? []) if (y.uyari && odaVar.has(y.oda))
    ekle('yolda', y.oda, `${y.uyari === 'editöre yaz' ? 'Editöre yaz' : 'Düzeltmeyi gönder'}: ${y.ad}${y.yer ? ` (${y.yer})` : ''}`, `${y.sessiz} gündür ses yok`, 66 + Math.min(y.sessiz - 60, 30) / 3);
  // 5. Danışmanlık: sessiz ya da görüşmesi geçmiş öğrenci
  for (const t of v.temas ?? []) if (['sessiz', 'gecti'].includes(t.durum) && odaVar.has(t.oda)) {
    ekle('temas', t.oda, `${t.ad || 'Öğrenci'} ile temas kur`, t.durum === 'gecti' ? `görüşme günü (${t.sonraki}) geçti, temas yazılmadı` : `${t.sessizGun} gündür temas yok`, 62 + Math.min((t.sessizGun ?? 14) - 14, 30) / 2);
    aday.at(-1).kisi = t.ad || null; // telefon adı baş harfe indirir
  }
  // 6. Odaktaki odaların sıradaki işi
  for (const id of odak) { const o = odalar.find(x => x.id === id); if (o?.durum?.alanlar?.['sıradaki']) ekle('odak', o.id, o.durum.alanlar['sıradaki'], 'bugünün odağında', 58); }
  // 7. Kaldığın yerden: son 3 günde (bugün değil) senin yazdığın odaların sıradaki işi, en yenisi önce
  for (const o of odalar) {
    const s = o.sonSendenKesin ? o.sonSenden : null, sira = o.durum?.alanlar?.['sıradaki'];
    if (!s || !sira || odak.includes(o.id)) continue;
    const gun = gunOnce(gunDizisi(new Date(s))); // takvim günü: dün 23.00 "dün", bugün 01.00 "bugün" (sayılmaz)
    if (gun < 1 || gun > 3) continue;
    ekle('devam', o.id, sira, gun === 1 ? 'dün burada çalıştın' : `${gun} gün önce burada çalıştın`, 57 - gun);
  }
  // Aynı görüşme iki yoldan gelmesin: temas adayı olan öğrencinin takvimdeki "Görüşme · Ad" kaydı düşer
  const temasli = new Set(aday.filter(a => a.tur === 'temas').map(a => `${a.oda}|Görüşme${a.kisi ? ` · ${a.kisi}` : ''}`));
  for (let i = aday.length - 1; i >= 0; i--) if (['bugun', 'geciken'].includes(aday[i].tur) && temasli.has(`${aday[i].oda}|${aday[i].metin}`)) aday.splice(i, 1);
  // Aynı metin iki yoldan geldiyse yükseği kalır
  const tek = new Map(); for (const a of aday) { const k = `${a.oda}|${a.metin}`; if (!tek.has(k) || tek.get(k).puan < a.puan) tek.set(k, a); }
  const sirali = [...tek.values()].sort((a, b) => b.puan - a.puan);
  // Çeşitlilik: her adımda kalanların en yükseği seçilir; önce oda tekrarı yok ve türden en çok iki, sonra yalnız oda
  // tekrarı yok, en son kural yok. Böylece ilk üçte aynı odadan ikinci iş, başka odanın işi varken çıkmaz.
  const kalan = [...sirali], secilen = [], odaSay = new Map(), turSay = new Map();
  const kurallar = [a => (a.oda == null || !odaSay.get(a.oda)) && (turSay.get(a.tur) ?? 0) < 2, a => a.oda == null || !odaSay.get(a.oda), () => true];
  while (kalan.length && secilen.length < 8) {
    let i = -1;
    for (const k of kurallar) { i = kalan.findIndex(k); if (i >= 0) break; }
    const [a] = kalan.splice(i, 1);
    secilen.push(a); if (a.oda != null) odaSay.set(a.oda, (odaSay.get(a.oda) ?? 0) + 1); turSay.set(a.tur, (turSay.get(a.tur) ?? 0) + 1);
  }
  return secilen.slice(0, 8).map(a => ({ ...a, puan: Math.round(a.puan) }));
}
