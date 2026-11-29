# Ofis

[![Testler](https://github.com/zeynepcevahir/ofis-cekirdek/actions/workflows/test.yml/badge.svg)](https://github.com/zeynepcevahir/ofis-cekirdek/actions/workflows/test.yml)

Claude Code oturumlarını bir **ofis binası** gibi gösteren yerel pano. Claude masaüstü uygulamasındaki her kenar çubuğu grubu bir **oda**, her açık oturum bir **masa**. Hangi masada şu an çalışıldığını, hangisinin sizden cevap beklediğini, son tarihleri ve projelerin evrelerini tek bakışta görürsünüz.

- **Yerel ve neredeyse salt okunur:** yalnız `http://localhost:3737` adresinde, yalnız sizin bilgisayarınızdan açılır. Oturumları değiştirmez; istediğinizde klasör açar ya da odanın yöneticisine not düşer.
- **Claude kotası harcamaz:** yalnız diskteki kayıtları okur.
- **Bağımlılık yok:** Node.js 20+ yeter; `npm install` gerekmez. 3B görünüm için three.js `arayuz/vendor/` içinde gelir.
- **Görünümler:** 2B kat planı, 3B bina, akademik ağaç (evreler: filiz → yaprak → çiçek → meyve → olgun), proje ağacı, kitaplık (yayınlar BibTeX'ten; İlahiyat temel alanı doçentlik tablosuyla, ÜAK Tablo 6, 28.02.2025, hazır gelir), telefon özeti.
- **İki bilgisayar:** Ofis klasörü OneDrive gibi eşitlenen bir yerdeyse Windows ve Mac aynı panoyu kullanır; her dosyayı tek bilgisayar yazar.

## Kurulum

En kolayı: [`KURULUM.md`](KURULUM.md) dosyasının içeriğini kendi Claude Code oturumunuza verin; Claude sizin için kurar.

Elle denemek için iki seçenek var:

- **Git ile:** `git clone https://github.com/zeynepcevahir/ofis-cekirdek ofis` çalıştırın ve `cd ofis` ile klasöre girin.
- **Git yoksa:** GitHub'da `https://github.com/zeynepcevahir/ofis-cekirdek` sayfasında **Code → Download ZIP** ile indirin, ZIP'i açın ve çıkan klasöre girin. Mac'te terminalde `unzip` yerine `ditto -x -k <zip> .` kullanın. Güncellemek için ZIP'i yeniden indirin.

Ofis klasöründe:

```bash
cp kisi.ornek.json kisi.json
cp ornek/odalar.json odalar.json
cp ornek/kitaplik.json kitaplik.json
cp ornek/docentlik.json docentlik.json
cp -r ornek/durum durum
node sunucu.mjs
```

Sonra tarayıcıda `http://localhost:3737` adresini açın. Port doluysa: `OFIS_PORT=3838 node sunucu.mjs`.

## Kaldırma

Açılış ayarını ve varsa kısayolları kaldırın, sunucuyu durdurun. Kişisel verilerinizi yedekledikten sonra Ofis ve depo klasörlerini silebilirsiniz. Ayrıntılar [KURULUM.md](KURULUM.md#kaldırma) dosyasında.

## Kişisel ayarlar: `kisi.json`

Adınız, hitap, masaüstü ve web sitesi yolları, kitaplıktaki puanlama başlığı, kat adları ve vekil odaları tek dosyada durur: `kisi.json`. Örneği: [`kisi.ornek.json`](kisi.ornek.json). `kisi.json` ve bütün kişisel veriler (`odalar.json`, `kitaplik.json`, `docentlik.json`, `durum/`, `gelen/`, `veri/` …) `.gitignore` ile depodan uzak tutulur.

## Testler

Git indeksi testi için Git gerekir. Her push'ta ve PR'da GitHub Actions bu testleri Ubuntu, macOS ve Windows'ta, Node 20 ve 22 ile çalıştırır (`.github/workflows/test.yml`). Aynı iş akışı dosyaları, commit'lerin eklediği satırları, iletileri ve yazar e-postalarını genel kalıplarla kişisel bilgiye karşı tarar; yazar e-postası GitHub noreply olmalı.

```bash
npm test
```

`npm` yoksa: `araclar/` içindeki `devir-testi.mjs`, `aktarim-testi.mjs`, `kitaplik-testi.mjs` ve `arayuz-testi.mjs` dosyalarını `node` ile çalıştırın.

## Yenilikler

Sürüm notları: [`YENILIKLER.md`](YENILIKLER.md). Güncellemeyi kendi Ofis'inize uygulatmak için Claude'a "ofis-cekirdek'teki YENILIKLER.md'ye bak, benim Ofis'ime uygula" demeniz yeter.

## Bilinen riskler

- **Belgelenmemiş dosyalar:** `topla.mjs`, Claude masaüstü uygulamasının belgelenmemiş oturum dosyalarını okur (Windows'ta `%LOCALAPPDATA%\Claude-Data\…\claude-code-sessions`, Mac'te `~/Library/Application Support/Claude/…/claude-code-sessions`, ayrıca `~/.claude/projects`). **Uygulama güncellenince bozulabilir.** Pano bu durumda sessizce boş görünmez; üstte "Ofis'in kendisi:" uyarı şeridi çıkar.
- **Klasör düzeni varsayımı:** `yollar.masaustu` ayarlanırsa kat adları ve renkleri buradaki `NN Ad` biçimli klasörlerden ve OneDrive klasör renklerinden (`desktop.ini`) okunur. Ayar boşsa kat klasörleri taranmaz ve varsayılan renkler kullanılır.
- **Eşitleme klasörüne git koymayın:** Bu depo (`.git`) OneDrive/Dropbox gibi eşitlenen bir klasörün içinde tutulmamalı; eşitlemeyi tıkar. Ofis'in kendisi eşitlenen klasörde durabilir, depo dışarıda kalır.

## Lisans

MIT. Ayrıntı: [`LICENSE`](LICENSE). three.js kendi MIT lisansıyla gelir: [`arayuz/vendor/three@0.160.0/LICENSE`](arayuz/vendor/three@0.160.0/LICENSE).
