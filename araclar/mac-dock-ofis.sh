#!/bin/zsh
# Ofis · Dock simgesi (Windows'taki görev çubuğu kısayolunun karşılığı).
# Sunucu kapalıysa başlangıç ayarını (~/Library/LaunchAgents/*.ofis.plist) yeniden başlatır. Ofis penceresi zaten açıksa onu öne getirir;
# yoksa Ofis'i Chrome'da ayrı pencere (uygulama penceresi) olarak açar. Böylece her tıklamada yeni pencere açılmaz.
URL="http://localhost:3737"
if ! curl -s -o /dev/null --max-time 2 "$URL/"; then
  ETIKET=$(basename "$(ls ~/Library/LaunchAgents/*.ofis.plist 2>/dev/null | head -1)" .plist)
  [ -n "$ETIKET" ] && launchctl kickstart -k "gui/$(id -u)/$ETIKET" 2>/dev/null
  for i in {1..20}; do curl -s -o /dev/null --max-time 1 "$URL/" && break; sleep 0.5; done
fi
BULDU=$(osascript <<'OSA' 2>/dev/null
if application "Google Chrome" is not running then return "yok"
tell application "Google Chrome"
  repeat with w in windows
    try
      if (URL of active tab of w) starts with "http://localhost:3737" then
        set index of w to 1
        activate
        return "var"
      end if
    end try
  end repeat
end tell
return "yok"
OSA
)
[ "$BULDU" = "var" ] || open -na "Google Chrome" --args --app="$URL"
