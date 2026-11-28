# Claude uygulamasının ana penceresini öne getirir (panodan oturum açılınca).
# Windows arka plandaki bir sürecin başka pencereyi öne almasına izin vermez (yalnız yanıp söndürür).
# Sağlam yol: öndeki pencerenin iş parçacığına girdi bağlanır (AttachThreadInput), sahte bir tuş (F24) basılır, pencere
# geri açılıp öne alınır; Claude öne gelene dek 4 kez denenir. Her deneme veri/one-getir.log'a yazılır.
param([int]$BekleMs = 500)
$log = Join-Path (Split-Path $PSScriptRoot) 'veri\one-getir.log'
function Yaz($m) { try { Add-Content -Encoding utf8 $log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff') $m" } catch {} }
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class OG {
  public delegate bool E(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(E f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int p);
}
'@
Start-Sleep -Milliseconds $BekleMs
$idler = @(Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\WindowsApps\Claude_*' } | ForEach-Object { [uint32]$_.Id })
if (-not $idler.Count) { Yaz 'Claude süreci yok'; exit 0 }
# Ana pencere: Claude süreçlerinin görünür, başlığı tam "Claude" olan penceresi (yoksa başlıklı ilk pencere)
$aday = New-Object System.Collections.ArrayList
[OG]::EnumWindows({ param($h, $l)
  if ([OG]::IsWindowVisible($h)) { $p = 0; [void][OG]::GetWindowThreadProcessId($h, [ref]$p)
    if ($idler -contains $p) { $s = New-Object Text.StringBuilder 256; [void][OG]::GetWindowText($h, $s, 256); if ($s.Length) { [void]$aday.Add(@{ h = $h; t = $s.ToString() }) } } }
  $true }, [IntPtr]::Zero) | Out-Null
$hedef = ($aday | Where-Object { $_.t -eq 'Claude' } | Select-Object -First 1); if (-not $hedef) { $hedef = $aday | Select-Object -First 1 }
if (-not $hedef) { Yaz 'Claude penceresi bulunamadı'; exit 0 }
$h = $hedef.h
for ($i = 1; $i -le 4; $i++) {
  $on = [OG]::GetForegroundWindow(); $onPid = 0; $onTid = [OG]::GetWindowThreadProcessId($on, [ref]$onPid)
  if ($idler -contains $onPid) {
    # Başka bir pencere bir an sonra geri alıyor mu? 1,2 sn sonra yeniden bak; aldıysa döngü sürer
    Start-Sleep -Milliseconds 1200
    $on2 = [OG]::GetForegroundWindow(); $p2 = 0; [void][OG]::GetWindowThreadProcessId($on2, [ref]$p2)
    if ($idler -contains $p2) { Yaz "tamam (deneme $i, pencere '$($hedef.t)')"; exit 0 }
    Yaz "deneme $i: öne geldi ama $((Get-Process -Id $p2 -ErrorAction SilentlyContinue).ProcessName) geri aldı"; continue
  }
  $ben = [OG]::GetCurrentThreadId()
  [void][OG]::AttachThreadInput($ben, $onTid, $true)
  # Kilidi açan sahte tuş: F24 (hiçbir programın kullanmadığı tuş). Alt, Chrome'a ulaşıp onu yeniden öne alıyordu (28.11)
  [OG]::keybd_event(0x87, 0, 0, [UIntPtr]::Zero); [OG]::keybd_event(0x87, 0, 2, [UIntPtr]::Zero)
  if ([OG]::IsIconic($h)) { [void][OG]::ShowWindow($h, 9) } else { [void][OG]::ShowWindow($h, 5) }
  [void][OG]::BringWindowToTop($h); [void][OG]::SetForegroundWindow($h)
  [void][OG]::AttachThreadInput($ben, $onTid, $false)
  Start-Sleep -Milliseconds (250 * $i)
}
$on = [OG]::GetForegroundWindow(); $onPid = 0; [void][OG]::GetWindowThreadProcessId($on, [ref]$onPid)
Yaz ("sonuç: öndeki süreç " + $(if ($idler -contains $onPid) { 'Claude (tamam)' } else { (Get-Process -Id $onPid -ErrorAction SilentlyContinue).ProcessName + ' (OLMADI)' }))
