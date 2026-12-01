# Yenilikler

Her sürümde ne değişti, kendi Ofis'inize uygularken nelere dikkat etmeniz gerekir? En yeni sürüm en üstte.

## 0.3.2 · 2026-11-29 · Codex denetimi, 2. tur

- **Tek kipte yazıcı seçimi zorunlu:** `"bilgisayarlar": "tek"` ise `kisi.json` → `tekYazici` (`"windows"` ya da `"mac"`) yazılmalı. Seçilmemişse hiçbir bilgisayar ortak dosyalara yazmaz; notlar devir notu olarak bekler, sağlık şeridi uyarır. Nabızla rol seçimi ve açılış beklemesi kalktı: iki bilgisayar birbirini göremese de ikisi birden yazmaz.
- **Rol değişimi (bırakma onayı):** Çalışan Ofis `kisi.json` ayarlarını (`bilgisayarlar`, `tekYazici`, `tekDevral`, `paylasimMetni`) her turda yeniden okur. Yeni yazıcı, eskisinin nabzında bu seçimi okuyup durduğunu (`askida` ve `yazici` = yeni yazıcı) görmeden yazmaz; nabız ne kadar eski olursa olsun kendiliğinden devralınmaz. Eski yazıcı bozuksa `tekDevral` (saat dilimli ISO zaman) ile elle devralınır. Eski yazıcı nabzına son teslim kaydının zamanını yazar; yeni yazıcı o kaydı görmeden teslime başlamaz. İki kipe dönüşte Windows da Mac'in tek kip yazıcı nabzını bekler.
- **Kip değişimi:** Bir kipte bırakılıp teslim edilmemiş devir notları (iki → tek ve tek → iki) öbür kipte de teslim edilir; öbür bilgisayarın teslim ettikleri yinelenmez, onun "aktarıldı" kayıtları izlemeye devralınır. Birleşik satırın erken notları da satırdaki etiketten tanınır. Aynı istek kimliğiyle yeniden gönderilen pano notu, arada rol değişse de bir kez yazılır.
- **Gizlilik:** Telefon özetinde `ilerleme` ve çalışma adları da `paylasimMetni` ayarına uyar. Bu ayar daraltılınca eski yönetici özetleri kaldırılır (kip işareti olmayan eski özet "tam" sayılır). `telefon/veri.json` yalnız ortak dosyaları yazabilen bilgisayarda yazılır (iki kipte Windows).
- **Yol güvenliği:** `durum/` kökünün kendisi sembolik bağ olamaz; mutlak durum yolu reddedilir. `araclar/durum-sablonlari.mjs` yalnız ortak dosyaları yazabilen bilgisayarda ve yalnız `durum/` içine yazar.
- **Not geri alma:** Değiştirmeden hemen önce dosya içeriği yeniden karşılaştırılır; araya bir düzenleme girdiyse geri alınmaz, pano "değişti" der.

**Kendi Ofis'inize uygularken:** Tek kip kullanıyorsanız `kisi.json` dosyasına `tekYazici` ekleyin; yoksa güncellemeden sonra pano ortak dosyalara yazmaz.

**Bilinen sınırlar:** Tek bilgisayar kipinde iki bilgisayar arasında yazıcı devri bazı uç durumlarda elle müdahale gerektirebilir. Bu durumlar disk hatası, eşitleme gecikmesi ve okunamayan ya da bozuk nabızdır.
- Bırakma ya da teslim kaydı diske yazılamazsa bir not yeniden teslim edilebilir.
- Nabız okunamıyorsa, tarihi bozuksa ya da kaybolduysa bekleme sürebilir; `tekDevral` her durumda çözmez.
- Doğrudan notlarda ve not geri almada küçük yarış pencereleri kalıyor.
- İki kipe dönünce, askıdayken kuyruğa bırakılmış notlar panoda görünmeyebilir.

Rol değişimini kalıcı kayda ve tek bir devralma kararına bağlayacak protokol tasarımı sonraki sürümde ele alınacak. İki bilgisayar kipinin (`"iki"`) günlük kullanımı bu sınırlardan etkilenmez.

## 0.3.1 · 2026-11-29 · Codex denetimi düzeltmeleri

- **CI'da gizlilik taraması:** Her push'ta ve PR'da dosyalar, commit'lerin eklediği satırlar, iletiler ve yazar/commit'leyen bilgisi genel kalıplarla taranır (`cekirdege-aktar.mjs --ci`). Yazar e-postası GitHub noreply olmalı. Birleştirme commit'leri, ikili dosyalar ve sonradan silinen dosyaların adları da geçmişte taranır. PR'larda tarayıcı taban commit'ten alınır. Kişisel yasak liste CI'da yoktur; o iş yerel kancada kalır.
- **`--yalniz` commit'i:** Yalnız verilen yollar stage edilir ve commit'e girer; `--zorla` ile birlikte kullanılsa da hedefteki başka değişiklikler commit dışında kalır. Hedefte sembolik bağ ya da depo dışına çıkan yol, `.git` bağı ya da süren bir birleştirme varsa aktarım durur. Yollar desen değil, düz ad sayılır.

## 0.3.0 · 2026-11-29 · Kitaplık doçentlik takibine bağlandı, hasat dalı, yardım paneli

- **Kitaplık doçentlik takibine bağlandı** (`docentlik.json`, isteğe bağlı; örneği `ornek/docentlik.json`):
  - Yayın dışı kalemler (atıf, ders, proje …) yayınlarla aynı madde gruplarında sayılır.
  - Zorunlu koşullar listesi görünür: tamam, eksik, belirsiz.
  - Puanlar kesin, koşullu ve bekleyen olarak ayrılır. Bekleyen puan da madde tavanına göre kırpılır.
  - Yayın maddeleri bu dosyadan gelirse çift sayılmasın diye atlanır.
- **Ağaç:** 30 günlük hasat dalı ve oradan "Kitaplıkta gör".
- **Pano:** "?" yardım paneli (`arayuz/yardim.css`).
- **Tek ortak kitaplık yükleyicisi;** pano ve Kitaplık aynı veriyi kullanır.
- **Erişilebilirlik düzeltmeleri.**
- **Testler:** yeni `araclar/arayuz-testi.mjs`; CI'da da çalışır.

**Kendi Ofis'inize uygularken:** Doçentlik takibi tutuyorsanız `ornek/docentlik.json`'u örnek alıp `docentlik.json` yazın. Bu dosya kişiseldir ve `.gitignore`'dadır; açık depoya girmez.

## 0.2.3 · 2026-11-29 · İlahiyat kuralları hazır, otomatik testler

- **Kitaplık İlahiyat temel alanı doçentlik tablosuyla hazır gelir:**
  - `ornek/kitaplik.json` → `uakKurallari` içinde ÜAK Tablo 6'nın (yürürlük 28.02.2025) sınırları, koşullu maddeleri, toplantı maddeleri ve doktora sonrası eşiği var.
  - Resmî PDF depoda yok; bağlantısı `kaynak` alanında.
  - Ofis eşikleri ve zorunlu koşulları denetlemez. Başvurudan önce resmî tabloyla karşılaştırın.
- **Otomatik testler:** Her push'ta ve PR'da GitHub Actions üç test dosyasını Ubuntu, macOS ve Windows'ta, Node 20 ve 22 ile çalıştırır. README'de durum rozeti var.
- **Tarama:** `tarama.depoAdresi`, deponun CI rozeti yolunu da (`/actions/workflows/<ad>.yml`) muaf tutar. CI'daki `runner` gibi genel hesap adları yasak sayılmaz.
- **Aktarım:** `--yalniz <yol…>` yalnız verilen dosyaları gönderir; Ofis'te süren yarım işler depoya gitmez.

**Kendi Ofis'inize uygularken:** İlahiyat alanındaysanız `ornek/kitaplik.json`'daki `uakKurallari`'nı kendi `kitaplik.json`'unuza kopyalayın. Başka bir alandaysanız değerleri kendi tablonuza göre değiştirin.

## 0.2.2 · 2026-11-29 · İkinci hakem turu düzeltmeleri

- **Pano daha dayanıklı:** Türleri bozuk tek bir oturum dosyası artık panoyu düşürmüyor. Kayıt atlanır ve sağlık şeridinde sayılır.
- **Tek kipte iki ana olmaz:**
  - İki bilgisayar birbirinin taze nabzını görünce durur.
  - Uykudan uyanınca açılış beklemesi yeniden başlar.
  - Kip askıdayken de devir notu çıkar.
  - OneDrive çakışma kopyaları panoda uyarı olarak görünür.
- **Port dolu mesajı:** Port başka bir programdaysa sunucu bunu açıkça söyler.
- **Devir özeti:** Önizleme kelimenin ortasından başlamaz.
- **Kitaplık:**
  - Kesin, koşullu ve bekleyen puanlar ayrı gösterilir.
  - "Eşik ve zorunlu koşullar denetlenmez" uyarısı her zaman görünür.
  - Kurallar dosyasında kaynak, yürürlük ve son denetim alanları var; madde kodları ve eşik koddan kurallara taşındı.
  - `ornek/kitaplik.json`'da `uakKurallari` şablonu var.
- **Telefon:** Dokunma hedefleri en az 44 px. Ağaç dal listesi olarak gösterilir.
- **Aktarım daha güvenli** (`araclar/cekirdege-aktar.mjs`):
  - Hedef Ofis klasörünün kendisiyse ya da onunla iç içeyse durur.
  - Hedefte `kisi.json`, `odalar.json`, `veri/`, `durum/` gibi kişisel veriler varsa ya da hedef git'siz ve doluysa `--zorla` ile de durur.
  - "Kaydedilmemiş değişiklik" denetimi `.gitignore`'daki dosyaları da sayar.
- **Tarama atlatılamıyor:**
  - JSON'da kaçışlı Windows yolları, `/home/<ad>`, `[at]` ile gizlenmiş e-postalar, sıfır genişlikli karakterler, tam genişlikli harfler ve `\u` kaçışları yakalanır.
  - Oda klasörlerinin yollarındaki kullanıcı adları da (öbür bilgisayarınki dahil) aranır.
  - Commit iletisi de taranır (yeni `commit-msg` kancası).
  - `OFIS_TARAMA_KISISIZ=1` artık yalnız geçici klasördeki deneme depolarında geçer.
- **Kurulum:**
  - Örnek dosya adları ASCII; Mac'te `unzip` yerine `ditto -x -k` önerilir.
  - Tek kip eşiği 60 dakika olarak düzeltildi.
  - `OFIS_PORT`, Dock simgesi, yalnız CLI kullananlar ve Mac'teki `~/Library` kaldırma adımları belgelendi.
  - `package.json` eklendi: `npm start`, `npm test`, Node 20+.
- **Lisans:** three.js lisansı `arayuz/vendor/three@0.160.0/LICENSE` içinde.
- **Testler:** yeni `araclar/aktarim-testi.mjs` ve `araclar/kitaplik-testi.mjs`; hepsi `npm test` ile çalışır.

**Kendi Ofis'inize uygularken:**
- Depoya katkı veriyorsanız kancaları yeniden açın: `git config core.hooksPath .githooks`.
- Öbür bilgisayarınızdaki kullanıcı adını `tarama.yasak`'a ekleyin.
- Kendi puan kurallarınızı `kitaplik.json` → `uakKurallari` alanına yazın.

## 0.2.1 · 2026-11-29 · Daha güvenli tek kip, not önizlemeleri, erişilebilirlik

- **Tek kipte daha güvenli geçiş:**
  - Öbür bilgisayarın "çalışıyor" sayılma eşiği 60 dakikaya çıktı.
  - Sunucu açılışta 3 dakika bekler. Öbür bilgisayarın izi bu sürede görünürse ortak dosyalara yazmaz.
  - Kip askıdayken Windows ana bilgisayar olarak kalır.
  - Tek kipte sonuçlanmış eski notlar budanır.
  - Bir not geri alınırken, dosya bu sırada değiştiyse işlem durur.
- **Not önizlemeleri:** Panodaki not önizlemelerinden Markdown işaretleri temizlenir. Uzun satırlar bir düğmeyle açılır.
- **Erişilebilirlik:** Durum iletileri kalıcı bir `role=status` alanında okunur.
- **Kitaplık:** Bekleyen, doğrulanmamış ve temkinli sayılan kalemler puanda ayrı gösterilir. Toplam olduğundan yüksek görünmez.

**Kendi Ofis'inize uygularken:** Ayar değişikliği gerekmez. Değişen dosyalar: `makine.mjs`, `devir.mjs`, `topla.mjs`, `sunucu.mjs`, `kitaplik.mjs`, `arayuz/`.

## 0.2.0 · 2026-11-29 · Tek bilgisayar kipi, kolay kurulum, sıkı tarama

- **Tek bilgisayar kipi:** `kisi.json` → `"bilgisayarlar": "tek"`. Yalnız Mac ya da yalnız Windows kullananlar için: bu bilgisayar ana bilgisayar olur, notlar doğrudan `gelen/`'e yazılır. Öbür bilgisayar son 30 dakikada çalışmışsa kip askıya alınır, ortak dosyalara yazma durur ve panoda uyarı çıkar. Varsayılan `"iki"` (Windows ana, Mac acil durum); eski kurulumlar değişmez.
- **Sabah ekranı** düzeltmeleri ve ÜAK toplam puanı (kurallar `kitaplik.json` → `uakKurallari`).
- **Kurulum:** README ve KURULUM'da gerçek depo adresi, git ya da ZIP ile indirme, Windows ve Mac ön koşulları, kaldırma adımları. Temiz klonda ilk açılış için örnek veriler (`ornek/`) artık depoda.
- **Windows başlatıcısı** (`araclar/arka-planda-baslat.vbs`) Node'u PATH'te, sonra standart kurulum yerlerinde arar; sabit yol yok.
- **`yollar.masaustu`** örnekte boş gelir; boşsa kat klasörleri taranmaz (eskiden ev dizinine çıkabiliyordu).
- **Kişisel bilgi taraması** (`araclar/cekirdege-aktar.mjs`): telefon, API anahtarı ve token kalıpları; yayın başlıkları ve farklı yazımları (şapkasız, bitişik, LaTeX aksanlı); dosya adlarında da kalıp araması. `tarama.depoAdresi` yalnız tam depo adresini muaf tutar. Pre-commit kancası artık commit'e girecek (staged) içeriği tarar ve `kisi.json` bulamazsa durur. Aktarım önce geçici klasörde tarar; hedefte kaydedilmemiş değişiklik varsa ya da hedef git'siz dolu bir klasörse durur (`--zorla`).

**Kendi Ofis'inize uygularken:** Yalnız bir bilgisayar kullanıyorsanız `kisi.json`'a `"bilgisayarlar": "tek"` ekleyin. `yollar.masaustu`'yu daha önce boş bırakmadıysanız değişiklik gerekmez. Depoya katkı veriyorsanız `.git/ofis-kaynak` dosyasında Ofis klasörünüzün yolu olsun.

## 0.1.0 · 2026-11-28 · İlk açık sürüm

- Kişiye özel her şey tek dosyada: `kisi.json` (ad, hitap, yollar, puanlama başlığı, kat adları, vekil odaları, tarama sözcükleri). Örneği: `kisi.ornek.json`.
- Ağaçta elle seçilen evrenin kaynağı artık `'kullanici'` olarak kaydedilir; eski kayıtlar da okunmaya devam eder.
- Kitaplıktaki puanlama kutusunun başlığı ve açıklaması `kisi.json` → `puanlama` alanından gelir.
- `araclar/mac-dock-ofis.sh`, başlatma ayarını `~/Library/LaunchAgents/*.ofis.plist` içinde arar; Mac'te etiketi `<ad>.ofis` biçiminde verin.
- `araclar/cekirdege-aktar.mjs`: kendi Ofis'inizden genel sürüm çıkarmak isterseniz izin listesiyle kopyalar ve kişisel bilgi taraması yapar.
- Uydurma örnek veriler: `ornek/`.

**Kendi Ofis'inize uygularken:** `kisi.ornek.json`'u `kisi.json` olarak kopyalayıp doldurun. Daha önce kodun içine yazdığınız adınızı ve yollarınızı oraya taşıyın.
