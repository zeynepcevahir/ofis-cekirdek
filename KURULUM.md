# Ofis kurulumu (Claude'a verilecek talimat)

> Bu dosyanın tamamını kendi Claude Code oturumunuza (Claude masaüstü uygulaması → Code sekmesi) yapıştırın ya da "KURULUM.md'yi oku ve beni kur" deyin. Claude adımları sizinle konuşarak yürütür.

---

Sen bir akademisyenin bilgisayarına **Ofis** panosunu kuruyorsun. Ofis, Claude Code oturumlarını oda/masa olarak gösteren yerel bir Node.js sunucusudur (`sunucu.mjs`, bağımlılık yok, port 3737). Adım adım ilerle, her adımdan sonra kısaca ne yaptığını söyle. Kullanıcının dosyalarını silme; var olan bir şeyin üzerine yazmadan önce sor.

## 1. Ön koşullar
- `node -v` ile Node.js 20 ya da üstünü denetle. Yoksa kullanıcıya https://nodejs.org adresinden LTS sürümünü kurmasını söyle ve bekle.
- İşletim sistemini öğren: Windows mu, Mac mi?

## 2. İki klasör: depo ve Ofis
- **Depo** (güncellemeler için, git'li): Mac'te `~/Projeler/ofis-cekirdek`, Windows'ta `C:\Projeler\ofis-cekirdek`. Buraya `git clone` yap.
  **Depoyu asla OneDrive/Dropbox/iCloud gibi eşitlenen bir klasöre koyma**; `.git` eşitlemeyi tıkar.
- **Ofis klasörü** (çalışan kopya, kişisel verilerle): kullanıcıya sor. Tek bilgisayar kullanıyorsa depo klasörünün kendisi de olabilir. Windows ile Mac'i birlikte kullanıyorsa OneDrive'daki bir klasör olsun (ör. `<OneDrive>/<Masaüstü>/06 Kod Projeleri/Ofis`); o zaman depodaki dosyaları (`.git` hariç) oraya kopyala.

## 3. Kişisel ayarlar
- `kisi.ornek.json` dosyasını Ofis klasöründe `kisi.json` adıyla kopyala. Kullanıcıya sor ve doldur:
  - `ad` (selamda görünür), `hitap` (ör. "Ayşe Hoca"),
  - `yollar.masaustu`: masaüstünde `NN Ad` biçimli kat klasörleri (ör. `03 Akademik Çalışmalar`) varsa onların bulunduğu klasör (Ofis'e göre göreli ya da tam yol),
  - `yollar.site`: kitaplık için `yayinlar.bib` (BibTeX yayın listesi) ve `images/kapak/` bulunan klasör; yoksa `ornek/site` kalsın,
  - `puanlama`: kitaplıktaki puan kutusunun başlığı ve açıklaması (ör. doçentlik puanlama tablosunun adı ve tarihi),
  - `katAdlari`, `genelOnAdlar`: kullanıcının kenar çubuğu gruplarına göre,
  - `tarama.yasak`: soyadı, kurum alan adı gibi açık depoya asla girmemesi gereken sözcükler.

## 4. Odalar
- Claude masaüstü uygulamasında oturumları kenar çubuğunda **gruplara** ayırmasını öner; grup adları `NN Ad` biçiminde olsun (ör. `03 Akademik · Tez Kitabı`). Her grup bir oda, `NN` kat numarasıdır.
- Oturum listesini al (`list_sessions` aracıyla, JSON olarak bir dosyaya yaz) ve `node araclar/eslemeyi-uret.mjs <dosya.json>` ile `odalar.json` üret. Araç yoksa önce `ornek/odalar.json`'u kopyalayıp panoyu deneyin.
- `node araclar/durum-sablonlari.mjs` her oda için boş bir `durum/<oda>.md` açar. Odanın yöneticisi (başlığında 👑 olan oturum) bu dosyayı güncel tutar: `sıradaki:`, `bekleyen:`, `son tarih:`, `evre:`, `- [ ] iş`.

## 5. Çalıştır ve dene
- Ofis klasöründe `node sunucu.mjs`, sonra `http://localhost:3737`. Sayfada bir uyarı şeridi ("Ofis'in kendisi:") varsa oku ve kullanıcıya açıkla.
- `node araclar/devir-testi.mjs`: bütün testler geçmeli.

## 6. Açılışta kendiliğinden başlasın (isteğe bağlı, kullanıcıya sor)
- **Windows:** `shell:startup` klasörüne `araclar\arka-planda-baslat.vbs` dosyasını çalıştıran bir kısayol (`Ofis.lnk`) koy.
- **Mac:** `araclar/mac-ofis.ornek.plist` şablonundaki `{{ETIKET}}` (ör. `ayse.ofis`; sonu `.ofis` olmalı), `{{NODE}}` (`which node`), `{{OFIS}}`, `{{EV}}` alanlarını doldurup `~/Library/LaunchAgents/<ETIKET>.plist` olarak kaydet; `launchctl bootstrap gui/$(id -u) <dosya>` ile yükle. Yenilemek: `launchctl kickstart -k gui/$(id -u)/<ETIKET>`.

## 7. Güncellemeler
- Depoda `git pull`, sonra `YENILIKLER.md`'yi oku; yeni sürümün notlarını kullanıcıya özetle ve onay alınca Ofis klasörüne uygula (Ofis ayrı klasördeyse değişen dosyaları kopyala; `kisi.json`, `odalar.json`, `durum/`, `gelen/`, `veri/` gibi kişisel dosyalara dokunma).

## Bilmen gerekenler
- Ofis, Claude uygulamasının **belgelenmemiş** oturum dosyalarını okur; uygulama güncellenince bozulabilir. Bozulursa `topla.mjs`'teki okuma yollarına bak.
- Kişisel veriler (`kisi.json`, `odalar.json`, `kitaplik.json`, `ayarlar.json`, `durum/`, `gelen/`, `agac/`, `paylasim/`, `veri/`) hiçbir zaman bir git deposuna ya da açık bir yere gönderilmemeli.
