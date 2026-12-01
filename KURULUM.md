# Ofis kurulumu (Claude'a verilecek talimat)

> Bu dosyanın tamamını kendi Claude Code oturumunuza (Claude masaüstü uygulaması → Code sekmesi) yapıştırın ya da "KURULUM.md'yi oku ve beni kur" deyin. Claude adımları sizinle konuşarak yürütür.

---

Sen bir akademisyenin bilgisayarına **Ofis** panosunu kuruyorsun. Ofis, Claude Code oturumlarını oda/masa olarak gösteren yerel bir Node.js sunucusudur (`sunucu.mjs`, bağımlılık yok, port 3737). Adım adım ilerle, her adımdan sonra kısaca ne yaptığını söyle. Kullanıcının dosyalarını silme; var olan bir şeyin üzerine yazmadan önce sor.

## 1. Ön koşullar
- İşletim sistemini öğren: Windows mu, Mac mi?
- **Windows:** Git'i https://git-scm.com/download/win adresinden ya da `winget install Git.Git` ile kur. Node.js LTS için `winget install OpenJS.NodeJS.LTS` komutunu ya da https://nodejs.org adresini kullan.
- **Mac:** Git için `xcode-select --install` çalıştır. Node.js için https://nodejs.org adresinden LTS sürümünü kur ya da `brew install node` çalıştır.
- Kurulumdan sonra yeni bir terminalde `node -v` (20 ya da üstü) ve `git --version` ile denetle. Git yoksa aşağıdaki ZIP seçeneğini kullan.

## 2. İki klasör: depo ve Ofis
- **Depo** (güncellemeler için): Mac'te `~/Projeler`, Windows'ta `C:\Projeler` içinden `git clone https://github.com/zeynepcevahir/ofis-cekirdek` çalıştır.
  **Depoyu asla OneDrive/Dropbox/iCloud gibi eşitlenen bir klasöre koyma**; `.git` eşitlemeyi tıkar.
- **Git yoksa:** GitHub'da `https://github.com/zeynepcevahir/ofis-cekirdek` sayfasından **Code → Download ZIP** ile indir, ZIP'i aç ve çıkan klasörü kullan. Mac'te terminalden açacaksan `unzip` yerine `ditto -x -k ofis-cekirdek-main.zip .` kullan; `unzip` Türkçe karakterli dosya adlarını bozabilir. Finder'da çift tıklamak da olur.
- **Ofis klasörü** (çalışan kopya, kişisel verilerle): kullanıcıya sor. Tek bilgisayar kullanıyorsa depo klasörünün kendisi de olabilir. O zaman `araclar/cekirdege-aktar.mjs` çalışmaz; bu betik yalnız genel sürümü yayımlayanlar içindir. Windows ile Mac'i birlikte kullanıyorsa OneDrive'daki bir klasör olsun (ör. `<OneDrive>/<Masaüstü>/06 Yazılım/Ofis`); o zaman depodaki dosyaları (`.git` hariç) oraya kopyala.

## 3. Kişisel ayarlar
- `kisi.ornek.json` dosyasını Ofis klasöründe `kisi.json` adıyla kopyala. Kullanıcıya sor ve doldur:
  - `ad` (selamda görünür), `hitap` (ör. "Ayşe Hoca"),
  - `yollar.masaustu` boş gelir. “Masaüstünüzde 01 …, 02 … gibi numaralı klasörler var mı, varsa hangi klasörde?” diye sor. Varsa onları içeren klasörün tam yolunu yaz, yoksa boş bırak,
  - `yollar.site`: kitaplık için `yayinlar.bib` (BibTeX yayın listesi) ve `images/kapak/` bulunan klasör; yoksa `ornek/site` kalsın,
  - `puanlama`: kitaplıktaki puan kutusunun başlığı ve açıklaması (ör. doçentlik puanlama tablosunun adı ve tarihi),
  - Kitaplık İlahiyat temel alanı doçentlik tablosuyla (ÜAK Tablo 6, 28.02.2025) hazır gelir: kurallar `kitaplik.json` → `uakKurallari` içinde (`ornek/kitaplik.json`'dan kopyalanır). Kullanıcı başka bir alandaysa bu alanı onun tablosuna göre doldur. Ofis eşikleri ve zorunlu koşulları denetlemez; kullanıcıya başvurudan önce resmî tabloyla karşılaştırmasını söyle. Resmî PDF depoda yok, bağlantısı `kaynak` alanında.
  - **Doçentlik takibi (isteğe bağlı):** yayın dışı kalemler (atıf, ders, proje …) ve zorunlu koşullar `docentlik.json`'da durur; Kitaplık'ın puan kutusu bunları yayınlarla birlikte sayar. Örneği `ornek/docentlik.json`. Yayın maddeleri (1, 2, 3, 4, 8, 12) bu dosyaya yazılmaz, çünkü Kitaplık onları zaten sayar. Dosya yoksa Kitaplık yalnız yayınları sayar.
  - `katAdlari`, `genelOnAdlar`: kullanıcının kenar çubuğu gruplarına göre,
  - `tarama.yasak`: soyadı, kurum alan adı, her bilgisayardaki kullanıcı adı gibi açık depoya asla girmemesi gereken sözcükler.

## 3a. Bir bilgisayar mı, iki bilgisayar mı?
Kullanıcıya sor: Ofis'i yalnız bu bilgisayarda mı kullanacak, yoksa Windows ve Mac'te aynı (OneDrive'daki) Ofis klasörünü mü açacak?
- **Yalnız bir bilgisayar** (yalnız Mac ya da yalnız Windows): `kisi.json` içine `"bilgisayarlar": "tek"` ve `"tekYazici": "mac"` (ya da `"windows"`) yaz. Ortak dosyaları yalnız `tekYazici` ile seçilen bilgisayar yazar: Mac'te de yöneticiye notlar doğrudan `gelen/` klasörüne yazılır, devir notu ve "öbür bilgisayar" şeridi çıkmaz. `tekYazici` yoksa hiçbir bilgisayar ortak dosyalara yazmaz ve pano uyarır. Seçimi değiştirirsen yeni yazıcı, eskisi yeni seçimi okuyup nabzında durduğunu onaylayınca yazmaya başlar; nabız ne kadar eski olursa olsun kendiliğinden devralınmaz. Eski yazıcı bozuk ya da kapalıysa (orada Ofis'in çalışmadığından emin olunca) `"tekDevral"` alanına saat dilimiyle şimdiki zamanı yaz (ör. `"2026-11-29T15:30:00+03:00"`): bu zamandan önceki nabzı yok sayılır. Tek kipten iki kipe dönerken de Windows, Mac'in son nabzı tek kip yazıcısıysa Mac durana dek (ya da `tekDevral` ile) bekler.
  Güvenlik için: aynı Ofis klasörü başka bir bilgisayarda da açılırsa ve o bilgisayar son 60 dakika içinde çalışmışsa, bu kip kendini askıya alır. Sunucu açılışta da 3 dakika bekler ve öbür bilgisayarın izi görünürse yazmaz. Ortak dosyalara (`odalar.json`, `durum/`, `gelen/` …) yazma durur ve panoda uyarı çıkar. Böylece iki bilgisayar aynı dosyayı yazmaz.
- **İki bilgisayar** (varsayılan, `"bilgisayarlar": "iki"`): Windows ana bilgisayardır, Mac acil durum bilgisayarı. Mac'teki notlar devir notu olarak Windows'a geçer. Her dosyayı tek bilgisayar yazar.

## 4. Odalar
- Claude masaüstü uygulamasında oturumları kenar çubuğunda **gruplara** ayırmasını öner; grup adları `NN Ad` biçiminde olsun (ör. `03 Akademik · Tez Kitabı`). Her grup bir oda, `NN` kat numarasıdır.
- Oturum listesini al (`list_sessions` aracıyla, JSON olarak bir dosyaya yaz) ve `node araclar/eslemeyi-uret.mjs <dosya.json>` ile `odalar.json` üret. Araç yoksa önce `ornek/odalar.json`'u kopyalayıp panoyu deneyin.
- **Claude Code'u yalnız terminalde (CLI) kullananlar:** `list_sessions` aracı ve kenar çubuğu grupları yalnız Claude masaüstü uygulamasında var. Ofis oturumları da bu uygulamanın dosyalarından okur. CLI'da `ornek/odalar.json`'u `odalar.json` olarak kopyala ve odaları elle yaz (`id` benzersiz olsun; `ad`, `kat`, `klasorler`, `durumDosyasi`). Masalar (oturumlar) görünmez; durum dosyaları, son tarihler, ağaçlar ve kitaplık çalışır.
- `node araclar/durum-sablonlari.mjs` her oda için boş bir `durum/<oda>.md` açar. Odanın yöneticisi (başlığında 👑 olan oturum) bu dosyayı güncel tutar: `sıradaki:`, `bekleyen:`, `son tarih:`, `evre:`, `- [ ] iş`.

## 5. Çalıştır ve dene
- Ofis klasöründe `node sunucu.mjs` (ya da `npm start`), sonra `http://localhost:3737`. Sayfada bir uyarı şeridi ("Ofis'in kendisi:") varsa oku ve kullanıcıya açıkla.
- **Port:** 3737 başka bir programdaysa sunucu "Ofis zaten açık" yazıp kapanır. O zaman başka bir port seç: Mac'te `OFIS_PORT=3838 node sunucu.mjs`, Windows PowerShell'de `$env:OFIS_PORT=3838; node sunucu.mjs`. Adres de `http://localhost:3838` olur. Açılışta başlatmada portu plist'e `EnvironmentVariables` ile yaz (şablonda örnek var). Dock betiği 3737'yi varsayar (6. adım).
- Git kuruluysa `npm test` (ya da `araclar/` içindeki `devir-testi.mjs`, `aktarim-testi.mjs`, `kitaplik-testi.mjs` ve `arayuz-testi.mjs`) çalıştır. Bütün testler geçmeli.

## 6. Açılışta kendiliğinden başlasın (isteğe bağlı, kullanıcıya sor)
- **Windows:** `shell:startup` klasörüne `araclar\arka-planda-baslat.vbs` dosyasını çalıştıran bir kısayol (`Ofis.lnk`) koy.
- **Mac:** `araclar/mac-ofis.ornek.plist` şablonundaki `{{ETIKET}}` (ör. `ayse.ofis`; sonu `.ofis` olmalı), `{{NODE}}` (`which node`), `{{OFIS}}`, `{{EV}}` alanlarını doldurup `~/Library/LaunchAgents/<ETIKET>.plist` olarak kaydet; `launchctl bootstrap gui/$(id -u) <dosya>` ile yükle. Yenilemek: `launchctl kickstart -k gui/$(id -u)/<ETIKET>`. Günlük: `~/Library/Logs/Ofis.log`.
- **Mac Dock simgesi:** `araclar/mac-dock-ofis.sh`, sunucu kapalıysa `~/Library/LaunchAgents/*.ofis.plist` işini yeniden başlatır. Sonra Ofis'i Google Chrome'da ayrı bir uygulama penceresi olarak açar; pencere zaten açıksa öne getirir. Varsayımları: Google Chrome kurulu, port 3737, etiket `.ofis` ile biter. Başka tarayıcı ya da port için betikteki `URL` satırını ve `Google Chrome` adlarını değiştir. Dock'a koymak için Automator'da yeni bir **Uygulama** aç, **Kabuk Betiği Çalıştır** adımına `/bin/zsh "<Ofis>/araclar/mac-dock-ofis.sh"` yaz, `Ofis.app` adıyla kaydet. Bilgi Al penceresinde simgeyi `araclar/ofis.icns` ile değiştir ve uygulamayı Dock'a sürükle.

## 7. Güncellemeler
- Depoda `git pull` çalıştır. ZIP ile kurduysan güncel ZIP'i yeniden indirip aç. `YENILIKLER.md`'yi oku, yeni sürümün notlarını kullanıcıya özetle ve onay alınca değişen dosyaları Ofis klasörüne uygula. `kisi.json`, `odalar.json`, `durum/`, `gelen/`, `veri/` gibi kişisel dosyalara dokunma.

## Kaldırma
- **Mac:** Açılışta başlatma kurulduysa `launchctl bootout gui/$(id -u)/<ETIKET>` ile sunucuyu durdur ve `~/Library/LaunchAgents/<ETIKET>.plist` dosyasını sil. Elle başlattıysan çalıştığı terminalde Ctrl+C ile durdur. Ofis simgesi varsa Dock'tan kaldır, bunun için oluşturulmuş `.app` varsa sil. Mac'e özgü yerel dosyaları da sil: `~/Library/Application Support/Ofis` (bu bilgisayarın ayarları, yerel kayıtlar) ve `~/Library/Logs/Ofis.log`.
- **Windows:** `shell:startup` klasöründeki `Ofis.lnk` dosyasını ve varsa görev çubuğu kısayolunu kaldır. Görev Yöneticisi'nin **Komut satırı** sütununda `sunucu.mjs` çalıştıran `node.exe` sürecini bul. Yalnız o süreci Görev Yöneticisi'nden ya da PowerShell'de `Stop-Process -Id <PID>` ile durdur.
- Kişisel veriler (`kisi.json`, `odalar.json`, `durum/` …) Ofis klasöründe. Silmeden önce kullanıcıya yedek isteyip istemediğini sor. Son olarak kullanıcının onayıyla depo ve Ofis klasörlerini sil.

## Katkı verenler için: kişisel bilgi kancası
- Depoda değişiklikleri commit edecekseniz `git config core.hooksPath .githooks` ile pre-commit kancasını açın. Kanca her commit'ten önce `node araclar/cekirdege-aktar.mjs --indeks <depo>` ile commit'e girecek içeriği tarar.
- `.git/ofis-kaynak` dosyasına kendi Ofis klasörünüzün tam yolunu yazın. Yasak sözcükler bu klasördeki `kisi.json`, `odalar.json` ve yayın bilgilerinden okunur. `tarama.depoAdresi` alanına deponun tam adresini yazarsanız yalnız bu adres sözcük taramasından muaf olur.
- `--no-verify` kancayı atlar, kullanmayın. Atlansa da GitHub Actions'taki gizlilik taraması genel kalıpları (e-posta, telefon, anahtar, kullanıcı yolu, kimlik) yakalar ve noreply olmayan yazar e-postasında durur. PR'larda tarayıcı taban commit'ten alınır; ama bir PR iş akışı dosyasının kendisini de değiştirebilir, bu yüzden `.github/` değişikliklerini birleştirmeden önce elle inceleyin. Ofis'ten depoya aktarım `node araclar/cekirdege-aktar.mjs` ile yapılır. Betik kancayı ve kaynak yolunu kendisi ayarlar. Ofis'te süren başka işler varken yalnız bazı dosyaları göndermek için `--yalniz <depodaki yol> …` kullanın.

## Bilmen gerekenler
- Ofis, Claude uygulamasının **belgelenmemiş** oturum dosyalarını okur; uygulama güncellenince bozulabilir. Bozulursa `topla.mjs`'teki okuma yollarına bak.
- Kişisel veriler (`kisi.json`, `odalar.json`, `kitaplik.json`, `docentlik.json`, `ayarlar.json`, `durum/`, `gelen/`, `agac/`, `paylasim/`, `veri/`) hiçbir zaman bir git deposuna ya da açık bir yere gönderilmemeli.
