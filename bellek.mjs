// Ofis · bellek ölçümü (yalnız okur). Her açık Claude oturumunun süreci (claude-code\…\claude.exe) ve onun alt süreçleri
// (MCP sunucuları, kabuklar) toplanır. Süreç → oturum eşlemesi:
//   1. komut satırındaki --resume=<kayıt kimliği>  (oturumun cliSessionId'si)
//   2. yoksa sürecin başlama zamanı ≈ oturumun oluşturulma zamanı (en yakın, 2 dakika içinde)
// Ayrıca Claude uygulamasının toplamı ve bilgisayarın boş belleği. Ölçüm ~1 sn sürer; sunucu dakikada bir arka planda çağırır.
import { execFile } from 'node:child_process';
import os from 'node:os';
import { MAC } from './makine.mjs';

const BETIK = `
$ErrorActionPreference = 'SilentlyContinue'
$p = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, WorkingSetSize, CreationDate, ExecutablePath,
  @{n='Resume';e={ if ($_.CommandLine -match '--resume[= ]"?([0-9a-f-]{36})') { $Matches[1] } }}
$o = Get-CimInstance Win32_OperatingSystem
[pscustomobject]@{
  surecler = @($p | ForEach-Object { [pscustomobject]@{ pid=$_.ProcessId; ust=$_.ParentProcessId; ad=$_.Name; b=[int64]$_.WorkingSetSize;
    t=if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } else { 0 };
    yol=$_.ExecutablePath; resume=$_.Resume } })
  toplamKB = [int64]$o.TotalVisibleMemorySize; bosKB = [int64]$o.FreePhysicalMemory
} | ConvertTo-Json -Depth 3 -Compress
`;

// Özel çalışma kümesi (Görev Yöneticisi'nin "Bellek" sütunu; paylaşılan sayfaları iki kez saymaz) yavaş ölçülür
// (~10–15 sn, WMI performans sınıfı). Bu yüzden 10 dakikada bir, arka planda ve beklemeden alınır; arada son ölçüm
// kullanılır. Hiç yoksa çalışma kümesi (paylaşılan dahil, biraz yüksek) kullanılır ve "yaklaşık" diye işaretlenir.
const OZEL_ARALIK = 10 * 60 * 1000;
let ozel = { t: 0, harita: null, suruyor: false };
function ozelBellekTazele() {
  if (ozel.suruyor || Date.now() - ozel.t < OZEL_ARALIK) return;
  ozel.suruyor = true;
  const betik = "Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property IDProcess,WorkingSetPrivate | Where-Object IDProcess -gt 0 | ForEach-Object { '{0} {1}' -f $_.IDProcess, $_.WorkingSetPrivate }";
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', betik],
    { windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 90_000 }, (h, cikti) => {
      ozel.suruyor = false;
      if (h) return;
      const harita = new Map();
      for (const satir of cikti.split(String.fromCharCode(10))) { const [p, b] = satir.trim().split(' '); if (p && b) harita.set(Number(p), Number(b)); }
      if (harita.size) ozel = { t: Date.now(), harita, suruyor: false };
    });
}

export function bellekOlc() {
  if (MAC) return macBellekOlc();
  ozelBellekTazele();
  return new Promise(coz => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', BETIK],
      { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 30_000 }, (h, cikti) => {
        if (h) return coz(null);
        try { coz(cozumle(JSON.parse(cikti))); } catch { coz(null); }
      });
  });
}

// Mac: ps (yerleşik; RSS ≈ çalışma kümesi, paylaşılan dahil → "yaklaşık"). Oturum süreci:
//   ~/Library/Application Support/Claude/claude-code/<sürüm>/…/claude.app/Contents/MacOS/claude ; ana uygulama /Applications/Claude.app
// Boş bellek: vm_stat (boş + etkin olmayan + ön bellek sayfaları; macOS'un "kullanılabilir"e yakın).
const etimeMs = e => { const m = String(e).trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/); if (!m) return 0;
  return ((((+m[1] || 0) * 24 + (+m[2] || 0)) * 60 + +m[3]) * 60 + +m[4]) * 1000; };
const calistir = (k, a) => new Promise(coz => execFile(k, a, { maxBuffer: 32 * 1024 * 1024, timeout: 30_000 }, (h, c) => coz(h ? null : c)));
async function macBellekOlc() {
  const [yollar, komutlar, vm] = await Promise.all([
    calistir('ps', ['-axww', '-o', 'pid=,ppid=,rss=,etime=,comm=']), calistir('ps', ['-axww', '-o', 'pid=,command=']), calistir('vm_stat', [])]);
  if (!yollar || !komutlar) return null;
  const simdi = Date.now();
  const resume = new Map();
  for (const l of komutlar.split('\n')) { const m = l.match(/^\s*(\d+)\s+.*--resume[= ]"?([0-9a-f-]{36})/); if (m) resume.set(+m[1], m[2]); }
  const surecler = [];
  for (const l of yollar.split('\n')) {
    const m = l.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/); if (!m) continue;
    surecler.push({ pid: +m[1], ust: +m[2], b: +m[3] * 1024, t: simdi - etimeMs(m[4]), yol: m[5].trim(), resume: resume.get(+m[1]) ?? null });
  }
  const sayfa = Number(vm?.match(/page size of (\d+)/)?.[1] ?? 16384);
  const say = ad => Number(vm?.match(new RegExp(`Pages ${ad}:\\s+(\\d+)`))?.[1] ?? 0);
  const bosKB = vm ? (say('free') + say('inactive') + say('speculative')) * sayfa / 1024 : 0;
  try { return cozumle({ surecler, toplamKB: os.totalmem() / 1024, bosKB }); } catch { return null; }
}

const MB = 1024 * 1024;
// Süreç yolu desenleri: oturum süreci ve Claude uygulamasının ana süreci
const OTURUM_YOLU = MAC ? /\/claude-code\/.*\/claude$/ : /\\claude-code\\.*claude\.exe$/i;
const ANA_YOL = MAC ? /^\/Applications\/Claude\.app\/Contents\/MacOS\/Claude$/ : /\\WindowsApps\\Claude_/i;
function cozumle(j) {
  const s = j.surecler;
  let ozelVar = ozel.harita && Date.now() - ozel.t < 2 * OZEL_ARALIK;
  // Son özel ölçümden sonra açılan Claude süreçleri haritada yoktur; onlar için çalışma kümesi kullanılır.
  // Uygulama kısa ömürlü yardımcı süreçleri sık açar: bunların payı Claude toplamının %5'ini geçmedikçe sonuç kesin
  // sayılır. Geçerse "yaklaşık" (~) olur ve özel ölçüm erkenden (en çok 2 dakikada bir) yenilenir.
  if (ozelVar) {
    let eksik = 0, claude = 0;
    for (const x of s) {
      const p = ozel.harita.get(x.pid), cl = /claude/i.test(x.yol ?? '');
      if (p != null) x.b = p; else if (cl) eksik += x.b;
      if (cl) claude += x.b;
    }
    if (eksik > 0.05 * claude) { ozelVar = false; if (Date.now() - ozel.t > 2 * 60 * 1000) ozel.t = 0; }
  }
  const cocuk = new Map();
  for (const x of s) (cocuk.get(x.ust) ?? cocuk.set(x.ust, []).get(x.ust)).push(x);
  const agac = kok => { let t = 0; const yigin = [kok]; const gor = new Set();
    while (yigin.length) { const x = yigin.pop(); if (gor.has(x.pid)) continue; gor.add(x.pid); t += x.b; yigin.push(...(cocuk.get(x.pid) ?? [])); }
    return t; };
  const oturumSurecleri = s.filter(x => MAC ? OTURUM_YOLU.test(x.yol ?? '') : /\\claude-code\\/i.test(x.yol ?? '') && /claude\.exe$/i.test(x.yol ?? ''))
    .map(x => ({ pid: x.pid, t: x.t, resume: typeof x.resume === 'string' ? x.resume : null, mb: Math.round(agac(x) / MB) }));
  // Claude uygulamasının bütünü: ana Claude.exe (WindowsApps) ağacı; oturum süreçleri de onun altında.
  const anaUyg = s.filter(x => ANA_YOL.test(x.yol ?? '') && !s.some(u => u.pid === x.ust && ANA_YOL.test(u.yol ?? '')));
  const claudeMB = Math.round(anaUyg.reduce((t, x) => t + agac(x), 0) / MB);
  return {
    olculdu: Date.now(),
    ozel: !!ozelVar, // true: özel çalışma kümesi (Görev Yöneticisi gibi); false: çalışma kümesi (paylaşılan dahil, yaklaşık)
    oturumSurecleri,
    claudeMB,
    toplamMB: Math.round(j.toplamKB / 1024),
    bosMB: Math.round(j.bosKB / 1024),
  };
}

// Oturum listesine bellek bilgisini ekler: s.bellekMB (süreç yoksa null → "bellekte değil").
export function bellekEsle(oturumlar, olcum) {
  if (!olcum) return;
  const resume = new Map(olcum.oturumSurecleri.filter(p => p.resume).map(p => [p.resume, p]));
  const kalan = olcum.oturumSurecleri.filter(p => !p.resume);
  const kullanildi = new Set();
  for (const o of oturumlar) {
    let p = o.cli ? resume.get(o.cli) : null;
    if (!p && o.olusturma) {
      let en = null, fark = 2 * 60 * 1000;
      for (const q of kalan) { if (kullanildi.has(q.pid)) continue; const f = Math.abs(q.t - o.olusturma); if (f < fark) { fark = f; en = q; } }
      if (en) { p = en; kullanildi.add(en.pid); }
    }
    o.bellekMB = p ? p.mb : null;
  }
}
