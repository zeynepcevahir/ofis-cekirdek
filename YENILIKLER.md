# Yenilikler

Her sürümde ne değişti, kendi Ofis'inize uygularken nelere dikkat etmeniz gerekir? En yeni sürüm en üstte.

## 0.1.0 · 2026-11-28 · İlk açık sürüm

- Kişiye özel her şey tek dosyada: `kisi.json` (ad, hitap, yollar, puanlama başlığı, kat adları, vekil odaları, tarama sözcükleri). Örneği: `kisi.ornek.json`.
- Ağaçta elle seçilen evrenin kaynağı artık `'kullanici'` olarak kaydedilir; eski kayıtlar da okunmaya devam eder.
- Kitaplıktaki puanlama kutusunun başlığı ve açıklaması `kisi.json` → `puanlama` alanından gelir.
- `araclar/mac-dock-ofis.sh`, başlatma ayarını `~/Library/LaunchAgents/*.ofis.plist` içinde arar; Mac'te etiketi `<ad>.ofis` biçiminde verin.
- `araclar/cekirdege-aktar.mjs`: kendi Ofis'inizden genel sürüm çıkarmak isterseniz izin listesiyle kopyalar ve kişisel bilgi taraması yapar.
- Uydurma örnek veriler: `ornek/`.

**Kendi Ofis'inize uygularken:** `kisi.ornek.json`'u `kisi.json` olarak kopyalayıp doldurun. Daha önce kodun içine yazdığınız adınızı ve yollarınızı oraya taşıyın.
