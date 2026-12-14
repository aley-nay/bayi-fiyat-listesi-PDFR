# Bayi Fiyat Listesi PDFR

PDF kataloglarındaki stok kodlarını, model adlarını ve liste fiyatlarını Excel’e aktarın. Peşin, indirimli ve taksitli fiyatları da ayrı sütunlara ekleyebilirsiniz.

---

## Kullanım

1. [Node.js 24 veya üzerini](https://nodejs.org/) kurun ve **StokFiyat-Baslat.bat** dosyasına çift tıklayın.
2. [StokFiyat’ta](http://127.0.0.1:4174/) markayı seçin, PDF’i yükleyin ve **Hızlı taramayı başlat** düğmesine tıklayın.
3. **Kontrol et** işaretli satırları katalogla karşılaştırın. Fiyatı doğrudan tabloda düzeltebilirsiniz.
4. **Excel’e aktar** düğmesine tıklayın. Ek fiyatlar bulunursa istediğiniz sütunları işaretleyin.

Tarama sırasında komut penceresini açık tutun. PDF araçlarının yüklenmesi için internet bağlantısı gerekir.

---

## Hazır markalar

Arçelik · Beko · Bosch · Electrolux · Franke · Profilo · Siemens · Teka · Vestel

## Yeni marka ekleme

**Yeni marka ekle** ile marka adını ve katalogdan bir stok kodu ya da model adı örneğini girin. Fiyat örneği isteğe bağlıdır. Taramayı başlattığınızda marka incelemeye gönderilir.

[Yönetim paneli](http://127.0.0.1:4174/admin.html) için ilk açılışta oluşturulan `data/yonetici-anahtari.txt` dosyasındaki anahtarı kullanın. Onaylanan markalar aynı kurulumdaki tüm kullanıcılara görünür.

PDF tarayıcıda işlenir. Yerel kayıtları ve yönetici anahtarını içeren `data` klasörünü paylaşmayın.
