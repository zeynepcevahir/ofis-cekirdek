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
- **Git yoksa:** GitHub'da `https://github.com/zeynepcevahir/ofis-cekirdek` sayfasından **Code → Download ZIP** ile indir, ZIP'i aç ve çıkan klasörü kullan.
- **Ofis klasörü** (çalışan kopya, kişisel verilerle): kullanıcıya sor. Tek bilgisayar kullanıyorsa depo klasörünün kendisi de olabilir. Windows ile Mac'i birlikte kullanıyorsa OneDrive'daki bir klasör olsun (ör. `<OneDrive>/<Masaüstü>/06 Kod Projeleri/Ofis`); o zaman depodaki dosyaları (`.git` hariç) oraya kopyala.

## 3. Kişisel ayarlar
- `kisi.ornek.json` dosyasını Ofis klasöründe `kisi.json` adıyla kopyala. Kullanıcıya sor ve doldur:
  - `ad` (selamda görünür), `hitap` (ör. "Ayşe Hoca"),
  - `yollar.masaustu` boş gelir. “Masaüstünüzde 01 …, 02 … gibi numaralı klasörler var mı, varsa hangi klasörde?” diye sor. Varsa onları içeren klasörün tam yolunu yaz, yoksa boş bırak,
  - `yollar.site`: kitaplık için `yayinlar.bib` (BibTeX yayın listesi) ve `images/kapak/` bulunan klasör; yoksa `ornek/site` kalsın,
  - `puanlama`: kitaplıktaki puan kutusunun başlığı ve açıklaması (ör. doçentlik puanlama tablosunun adı ve tarihi),
  - `katAdlari`, `genelOnAdlar`: kullanıcının kenar çubuğu gruplarına göre,
  - `tarama.yasak`: soyadı, kurum alan adı gibi açık depoya asla girmemesi gereken sözcükler.

## 3a. Bir bilgisayar mı, iki bilgisayar mı?
Kullanıcıya sor: Ofis'i yalnız bu bilgisayarda mı kullanacak, yoksa Windows ve Mac'te aynı (OneDrive'daki) Ofis klasörünü mü açacak?
- **Yalnız bir bilgisayar** (yalnız Mac ya da yalnız Windows): `kisi.json` içine `"bilgisayarlar": "tek"` yaz. Bu bilgisayar ana bilgisayar olur: Mac'te de yöneticiye notlar doğrudan `gelen/` klasörüne yazılır, devir notu ve "öbür bilgisayar" şeridi çıkmaz.
  Güvenlik için: aynı Ofis klasörü başka bir bilgisayarda da açılırsa ve o bilgisayar son 30 dakika içinde çalışmışsa, bu kip kendini askıya alır. Ortak dosyalara (`odalar.json`, `durum/`, `gelen/` …) yazma durur ve panoda uyarı çıkar. Böylece iki bilgisayar aynı dosyayı yazmaz.
- **İki bilgisayar** (varsayılan, `"bilgisayarlar": "iki"`): Windows ana bilgisayardır, Mac acil durum bilgisayarı. Mac'teki notlar devir notu olarak Windows'a geçer. Her dosyayı tek bilgisayar yazar.

## 4. Odalar
- Claude masaüstü uygulamasında oturumları kenar çubuğunda **gruplara** ayırmasını öner; grup adları `NN Ad` biçiminde olsun (ör. `03 Akademik · Tez Kitabı`). Her grup bir oda, `NN` kat numarasıdır.
- Oturum listesini al (`list_sessions` aracıyla, JSON olarak bir dosyaya yaz) ve `node araclar/eslemeyi-uret.mjs <dosya.json>` ile `odalar.json` üret. Araç yoksa önce `ornek/odalar.json`'u kopyalayıp panoyu deneyin.
- `node araclar/durum-sablonlari.mjs` her oda için boş bir `durum/<oda>.md` açar. Odanın yöneticisi (başlığında 👑 olan oturum) bu dosyayı güncel tutar: `sıradaki:`, `bekleyen:`, `son tarih:`, `evre:`, `- [ ] iş`.

## 5. Çalıştır ve dene
- Ofis klasöründe `node sunucu.mjs`, sonra `http://localhost:3737`. Sayfada bir uyarı şeridi ("Ofis'in kendisi:") varsa oku ve kullanıcıya açıkla.
- Git kuruluysa `node araclar/devir-testi.mjs` çalıştır. Bütün testler geçmeli.

## 6. Açılışta kendiliğinden başlasın (isteğe bağlı, kullanıcıya sor)
- **Windows:** `shell:startup` klasörüne `araclar\arka-planda-baslat.vbs` dosyasını çalıştıran bir kısayol (`Ofis.lnk`) koy.
- **Mac:** `araclar/mac-ofis.ornek.plist` şablonundaki `{{ETIKET}}` (ör. `ayse.ofis`; sonu `.ofis` olmalı), `{{NODE}}` (`which node`), `{{OFIS}}`, `{{EV}}` alanlarını doldurup `~/Library/LaunchAgents/<ETIKET>.plist` olarak kaydet; `launchctl bootstrap gui/$(id -u) <dosya>` ile yükle. Yenilemek: `launchctl kickstart -k gui/$(id -u)/<ETIKET>`.

## 7. Güncellemeler
- Depoda `git pull` çalıştır. ZIP ile kurduysan güncel ZIP'i yeniden indirip aç. `YENILIKLER.md`'yi oku, yeni sürümün notlarını kullanıcıya özetle ve onay alınca değişen dosyaları Ofis klasörüne uygula. `kisi.json`, `odalar.json`, `durum/`, `gelen/`, `veri/` gibi kişisel dosyalara dokunma.

## Kaldırma
- **Mac:** Açılışta başlatma kurulduysa `launchctl bootout gui/$(id -u)/<ETIKET>` ile sunucuyu durdur ve `~/Library/LaunchAgents/<ETIKET>.plist` dosyasını sil. Elle başlattıysan çalıştığı terminalde Ctrl+C ile durdur. Ofis simgesi varsa Dock'tan kaldır, bunun için oluşturulmuş `.app` varsa sil.
- **Windows:** `shell:startup` klasöründeki `Ofis.lnk` dosyasını ve varsa görev çubuğu kısayolunu kaldır. Görev Yöneticisi'nin **Komut satırı** sütununda `sunucu.mjs` çalıştıran `node.exe` sürecini bul. Yalnız o süreci Görev Yöneticisi'nden ya da PowerShell'de `Stop-Process -Id <PID>` ile durdur.
- Kişisel veriler (`kisi.json`, `odalar.json`, `durum/` …) Ofis klasöründe. Silmeden önce kullanıcıya yedek isteyip istemediğini sor. Son olarak kullanıcının onayıyla depo ve Ofis klasörlerini sil.

## Katkı verenler için: kişisel bilgi kancası
- Depoda değişiklikleri commit edecekseniz `git config core.hooksPath .githooks` ile pre-commit kancasını açın. Kanca her commit'ten önce `node araclar/cekirdege-aktar.mjs --indeks <depo>` ile commit'e girecek içeriği tarar.
- `.git/ofis-kaynak` dosyasına kendi Ofis klasörünüzün tam yolunu yazın. Yasak sözcükler bu klasördeki `kisi.json`, `odalar.json` ve yayın bilgilerinden okunur. `tarama.depoAdresi` alanına deponun tam adresini yazarsanız yalnız bu adres sözcük taramasından muaf olur.
- `--no-verify` kancayı atlar, kullanmayın. Ofis'ten depoya aktarım `node araclar/cekirdege-aktar.mjs` ile yapılır. Betik kancayı ve kaynak yolunu kendisi ayarlar.

## Bilmen gerekenler
- Ofis, Claude uygulamasının **belgelenmemiş** oturum dosyalarını okur; uygulama güncellenince bozulabilir. Bozulursa `topla.mjs`'teki okuma yollarına bak.
- Kişisel veriler (`kisi.json`, `odalar.json`, `kitaplik.json`, `ayarlar.json`, `durum/`, `gelen/`, `agac/`, `paylasim/`, `veri/`) hiçbir zaman bir git deposuna ya da açık bir yere gönderilmemeli.
