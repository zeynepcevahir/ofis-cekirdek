# Ofis · Windows bildirimi gösterir. sunucu.mjs çağırır; elle de denenebilir:
#   powershell -NoProfile -ExecutionPolicy Bypass -File bildirim.ps1 -Baslik "Sıra sende" -Metin "Deneme" -Bag "claude://claude.ai/epitaxy/local_..."
# Bildirime tıklamak -Bag adresini açar (claude:// → Claude uygulamasında o oturum).
param([string]$Baslik = 'Ofis', [string]$Metin = '', [string]$Bag = 'http://localhost:3737/')
# Sunucu metinleri ortam değişkeniyle verir (komut satırı kaçış sorunları olmasın); varsa onlar kullanılır.
if ($env:OFIS_BASLIK) { $Baslik = $env:OFIS_BASLIK }
if ($env:OFIS_METIN) { $Metin = $env:OFIS_METIN }
if ($env:OFIS_BAG) { $Bag = $env:OFIS_BAG }

[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null

function Kacir([string]$s) { [System.Security.SecurityElement]::Escape($s) }

$xml = @"
<toast activationType="protocol" launch="$(Kacir $Bag)" scenario="default">
  <visual><binding template="ToastGeneric">
    <text>$(Kacir $Baslik)</text>
    <text>$(Kacir $Metin)</text>
  </binding></visual>
  <actions><action content="Aç" activationType="protocol" arguments="$(Kacir $Bag)"/></actions>
</toast>
"@
$belge = New-Object Windows.Data.Xml.Dom.XmlDocument
$belge.LoadXml($xml)
$bildirim = New-Object Windows.UI.Notifications.ToastNotification $belge
# Windows PowerShell'in kendi uygulama kimliğiyle gösterilir (ayrı kayıt gerekmez); başlıkta "Windows PowerShell" yazar.
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe').Show($bildirim)
