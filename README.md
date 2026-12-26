# GOLLAZIM

Günlük FootyStats CSV dosyasından futbol maç önerileri çıkaran, tamamen tarayıcıda çalışan analiz uygulaması.

**Akış:** CSV yükle → otomatik analiz → kategori bazlı sıralama (en fazla 15 öneri) → story görseli → skor girişi → otomatik kazandı/kaybetti → istatistik.

> **Önemli:** Uygulamada giriş/şifre yoktur. Yayınlanan adresi bilen herkes uygulamayı açıp tüm sayfaları (CSV yükleme, skor girişi, ayarlar dahil) kullanabilir. Ancak veriler her ziyaretçinin kendi tarayıcısında saklandığı için bir ziyaretçi başkasının maçlarını, skorlarını veya istatistiklerini göremez ve değiştiremez; boş bir uygulama açar. Analizleri başkalarıyla paylaşmak ya da erişimi kısıtlamak istenirse sunucu tarafında kimlik doğrulaması ve ortak veritabanı gerekir.

## Çalışma klasörü

Bu projenin tek etkin çalışma klasörü **`/home/ch/gollazim-site`**, tek etkin reposu **`husostats-ai/gollazim-site`**'tir. Claude Code her zaman bu klasörde açılır:

```bash
cd /home/ch/gollazim-site && claude
```

Eski `/home/ch/gollazim` klasörü ve private `husostats-ai/gollazim` reposu yalnızca arşivdir; orada değişiklik yapılmaz, oradan yayın yapılmaz.

## Kurulum ve komutlar

Gereken: Node.js 20 veya üzeri.

```bash
npm install        # bağımlılıkları kur
npm run dev        # yerelde çalıştır: http://localhost:5173
npm test           # birim testleri
npm run typecheck  # tip denetimi
npm run build      # derle (dist/ klasörüne)
npm run preview    # derlenmiş sürümü yerelde aç: http://localhost:4173/gollazim-site/
```

## Günlük kullanım

1. **Admin → CSV YÜKLE:** Günün FootyStats CSV dosyasını seçin. Maçlar okunur, Türkiye saatine göre günlere ayrılır ve kategorilere yerleşir. Aynı maç tekrar yüklenirse kopya oluşmaz, kayıt güncellenir.
2. **Ana sayfa / kategori sayfaları:** Eşiği geçen en güçlü maçlar, yüzdeye göre sıralı. "Temkinli sıra" anahtarı, küçük örneklemden gelen yüksek yüzdeleri geriye iter (ham yüzde değişmez).
3. **Görsel oluştur:** Her kategori listesinin üstünde ve Admin sayfasında; 1080 × 1920 Instagram Story PNG'si üretir.
4. **Skor Girişi:** Maç bitince ilk yarı ve maç skorunu (isteğe bağlı korner ve kart) girip "Tamamlandı" olarak kaydedin. Öneriler o anki yüzde ve eşikle dondurulur, kazandı/kaybetti otomatik hesaplanır.
5. **İstatistik:** Dondurulmuş öneriler üzerinden genel, kategori, güvenilirlik, günlük, haftalık ve aylık başarı. Sayfanın üstündeki **ay seçici** (“Tümü” + verisi olan aylar, listesi veriden türer) bütün kartları ve “Analiz için özet” metnini (CSV dahil) o aya göre yeniden hesaplar; ay, önerinin maç günüdür (Türkiye takvim günü, “Günlük sonuçlar” ile aynı alan). Seçim adreste durur (`#/istatistik?ay=2026-11`). Günlük görsel ve paylaşım kayıtları süzülmez. Yalnızca admin sitesindedir; üye sitesi paketteki hazır sayıları gösterdiği için ay seçicisi yoktur.
6. **AI Analizi (isteğe bağlı):** ChatGPT, Gemini ya da Claude'a yapıştırılacak hazır prompt üretir. Karar **kategori bazındadır** ve yalnızca dört liste için alınır: 2.5 ÜST, İLK YARI 0.5 ÜST, KG VAR, 2.5 ÜST & KG VAR. Prompta yalnızca bu listelerden en az birinde ilk 15'te olan maçlar girer; her maçın altındaki “Değerlendir” satırı o maç için hangi kategorilerin sorulduğunu gösterir. Site hiçbir veriyi kendiliğinden göndermez ve API anahtarı kullanmaz: prompt'u kopyalayıp kendi uygulamanıza yapıştırır, cevabı (`#numara | KATEGORİ: KARAR ; KATEGORİ: KARAR | gerekçe | risk | SKOR: ev-deplasman`) sayfaya geri yapıştırırsınız. Cevap maçlara yalnızca numarayla bağlanır; kategori adları büyük/küçük harf ve Türkçe karakter farkına bakılmadan okunur. Cevapta olmayan kategoride o yapay zekâ “cevapsız” sayılır; sorulmayan kategoriye yazılan karar yok sayılır; okunamayan parça maç ve kategori adıyla gösterilir. Eski biçimli cevap (maç başına tek karar) reddedilir. Karar özeti her kategori için ayrı hesaplanır ve ortalama değil çoğunluktur (“3/3 aynı”, “2/3 çoğunluk”, “3 farklı”). Kategori bazlı karara geçilmeden önce kaydedilmiş kararlar silinmez: admin'de “maç geneli (eski)” olarak görünür, kategori kararına çevrilmez ve üyeye gitmez. İstatistik sayfasında kategori bazlı kararlar ile eski maç geneli kararlar iki ayrı tabloda ölçülür. “HAM VERİ” promptu aynı maç listesini ve numaraları kullanır. **Prompt sürümü csv-v3 (21 Aralık 2026):** "Gol modeli" ve "Piyasa" satırları yalnızca “Değerlendir”deki kategorilerin karşılığını yazar (karşılığı yoksa satır yok); veri varsa kartla aynı değerlerle kısa takım verisi satırları eklenir (sezon golü A–Y ve maç başı, gol yemediği maç, kalesini kapattığı maç, 2.5 ÜST/ALT x/y, ilk 30 dk gol payı yalnızca İLK YARI 0.5 ÜST sorulan maçta, en çok gol atanlar, H2H, olası eksikler; maç sayısı ve veri tarihiyle, hepsi sezonun tüm maçları). KURALLAR'daki yüzde maddesi geçmiş ölçümdeki gerçekleşme oranını yazar (`AI_PERCENT100_HIT_RATE`, `src/config/ai.ts`). Sondaki yönerge seçilen yapay zekâya göredir (ChatGPT / Claude / Gemini düğmeleri) ve “Bugünün tarihi” otomatik dolar; veri bloğu ve KURALLAR üçünde aynıdır. Cevap okunurken `#numara` ile başlamayan giriş/kapanış cümleleri, başlık, alıntı ve madde işaretleri, **kalın** yazı, kategori adı çevresindeki fazladan boşluk ve farklı satır sonları tolere edilir; numarasız ama dört alanlı (karar satırına benzeyen) satır yine hata olarak gösterilir.
7. **Admin → TAKIM LİSTELERİ YAPIŞTIR (isteğe bağlı):** Beş büyük lig için takım tablolarını yapıştırın; kartta yalnızca bilgi notu olarak görünür. Ayrıntı: [Takım listeleri](#takım-listeleri-yalnızca-admin).
8. **Admin → VERİ YEDEĞİ:** Düzenli olarak "Veriyi dışa aktar (JSON)" ile yedek alın.

## Veri nerede saklanır

- **Veri her cihazda ve her tarayıcıda ayrıdır.** Maçlar, skorlar, öneriler ve eşikler yalnızca kullandığınız tarayıcının yerel deposunda (IndexedDB) durur; hiçbir sunucuya gönderilmez. Başka bir bilgisayarda, başka bir tarayıcıda veya gizli pencerede uygulama boş açılır.
- **Veri JSON ile taşınır.** Admin sayfasında "Veriyi dışa aktar (JSON)" ile indirdiğiniz dosyayı diğer cihazda "Veriyi içe aktar (JSON)" ile yükleyin. İçe aktarma, o tarayıcıdaki mevcut verinin tamamını yedektekiyle değiştirir; iki cihazın verisi birleştirilmez.
- **Yapay zekâ kararları da yedeğe girer.** JSON yedeği maçları, skorları, önerileri, eşikleri ve yapay zekâ kararlarını içerir; bu özellikten önce alınmış yedekler de içe aktarılabilir.
- **Tarayıcı verisi silinirse veri kaybolur** ("site verilerini temizle", tarayıcıyı kaldırma vb.). Tek güvence JSON yedeğidir.
- **İçe aktarmada kayıtlar tek tek denetlenir** (`src/services/data/backupValidate.ts`): maç, skor, öneri ve yükleme kayıtlarının zorunlu alanları ve türleri, kimliklerin tekrarı; diğer tablolarda kaydın anahtar alanı. Tek bir hatalı kayıt varsa dosya hiç içe aktarılmaz ve sorunlar tablo, sıra ve kimlikle gösterilir; tarayıcıdaki veri değişmez. Yalnızca yapı denetlenir, değerlerin anlamına dokunulmaz.
- **Açılışta veri okunamazsa** admin boş ekran yerine nedenli bir hata ekranı gösterir (`src/components/LoadErrorScreen.tsx`, tür ve metinler `src/services/data/loadError.ts`): başka sekmede eski sürüm açık olduğu için bekleyen yükseltme, kapanan bağlantı, dolan kota, kullanılamayan depo ya da beklenmeyen hata. Uygun türlerde aynı ekrandan "Yedeği geri yükle (JSON)" yapılabilir (Admin → VERİ YEDEĞİ ile aynı akış, önce güvenlik yedeği). Çizim sırasındaki hatalar için kök hata sınırı da aynı ekranı gösterir. Ekran "site verilerini temizle"nin yapılmamasını söyler. Not: Dexie 4, kayıtlı veritabanı koddan yeni sürümde olsa da açar; geri alınan bir admin sürümü veriyi okuyabilir (`loadError.test.ts`).
- **CSV ve yedek dosyaları repoya girmez.** `samples/`, `*.csv` ve `gollazim-yedek-*.json` `.gitignore`'dadır. Günlük CSV'ler uygulamadan yüklenir.
- **Bu repo herkese açıktır (public).** Repoya eklenen her dosya ve her commit herkes tarafından görülebilir ve sonradan silinse de geçmişte kalır. CSV, yedek veya gizli bilgi içeren hiçbir dosya commit edilmemelidir.
- **`public/` altına veri dosyası koymayın.** Bu klasördeki her dosya derlenen siteye aynen kopyalanır ve site yayınlanırsa herkese açık olur.

## Analiz nasıl hesaplanır

| Kategori | Kaynak |
|---|---|
| 2.5 Üst, 3.5 Üst, 4.5 Üst | CSV'deki `Over25/35/45 Average` yüzdesi |
| İlk Yarı 0.5 / 1.5 Üst | `Over05/15 FHG HT Average` |
| 2. Yarı 0.5 Üst | `Over05 2HG Average` |
| KG Var | `BTTS Average` |
| 2.5 Üst & KG Var | Maç öncesi xG değerlerinden Poisson ile ortak olasılık |
| Korner 8.5 / 9.5 / 10.5 Üst | `Average Over 8.5/9.5/10.5 Corners` |
| Kart 3.5 / 4.5 Üst | `Average Cards` ortalamasından Poisson |
| Taraf & Gol (Ev / Deplasman kazanır & 1.5 / 2.5 Üst) | 1X2 ve 2.5 Alt/Üst oranlarına kalibre edilmiş Poisson skor modeli; ikinci hesap xG'den |

- Yüzdeler yalnızca CSV'deki değerlerden gelir; veri yoksa (`N/A`, `-1`, sıfır ortalama) maç o kategoride gösterilmez ve nedeni yazılır. Oranlar (`Odds_*`) yalnızca Taraf & Gol grubunda kullanılır.
- **Gol modeli (ikinci hesap):** 2.5 / 3.5 / 4.5 Üst ve KG Var kartlarında hazır yüzdenin altında bir "Model %…" satırı görünür. Beklenen toplam gol, maç öncesi xG toplamıdır (yoksa gol ortalaması); üst çizgileri Poisson ile, KG Var iki takımın xG'sinden bağımsız Poisson ile hesaplanır. Eşik, sıralama ve yıldız hazır yüzdeye göre kalır. Fark 25 puanı aşarsa "Model çelişkisi" rozeti çıkar ve örneklem orta/yüksekse yıldız en fazla 3 olur.
- **Taraf & Gol:** Oranlardan bahisçi marjı çıkarılır; toplam gol beklentisi 2.5 Üst olasılığına, takımlara dağılımı 1X2 olasılıklarına kalibre edilir ve ortak olasılık skor tablosundan toplanır (marjinal yüzdeler çarpılmaz). 2.5 Alt/Üst oranı yoksa toplam gol xG ve gol ortalamasından tahmin edilir ("Piyasa (kısmi)"); 1X2 de yoksa yalnızca xG kullanılır. Ana yüzde ile xG yüzdesi arasında 15 puandan fazla fark "çelişki"dir; xG örneklemi orta/yüksekse yıldız 2 ile sınırlanır. Model 1X2'yi piyasadan 3 puandan fazla saptırıyorsa yıldız 3 ile sınırlanır.
- Her kategoride yalnızca eşiği geçen maçlar, en fazla 15 tane gösterilir. Eşikler Admin sayfasından değiştirilir.
- **Geçmiş veri** (eski adıyla "veri güvenilirliği"): yüzdenin kaç maçlık veriye dayandığını anlatır; maçın sonucuna duyulan güveni değil. CSV'de "kaç maç üzerinden" bilgisi olmadığı için örneklem, yüzdelerin alabildiği değerlerden tahmin edilir (alt sınırdır; kartta "en az N" yazar). 8 maçtan az **Az**, 8–15 **Orta**, 16+ **Çok**. "Az"da en fazla 3, "Orta"da en fazla 4 yıldız verilir. Üye kartında "Geçmiş veri: Az · en az 4 maç" olarak görünür (paket sürümü 5; sayı çıkarılamadıysa yalnızca seviye). AI ANALİZİ promptunda ve "Analiz için özet" metninde eski terim ("güvenilirlik: Düşük / Orta / Yüksek") bilerek korunur. Korner ve kart verisinin örneklemi ölçülemez. **Lig tablosu tabanı:** maçtan önce yapıştırılmış ve doğrulanmış (iki takım da eşleşmiş, engel yok) bir lig tablosu varsa “en az N” sayısı (ev oynanan + deplasman oynanan) / 2'nin (aşağı yuvarlanır) altına düşmez; seviye (Az/Orta/Çok, aynı 8 ve 16 eşikleri) bu yeni N'den hesaplanır. Örnek: tahmin 6, tablo 11 + 11 maç → “Orta · en az 11”. Yıldız, sıralama ve temkinli yüzde CSV tahmininden kalır. Tablo yoksa ya da doğrulanamıyorsa hesap eskisiyle birebir aynıdır. Kural kartta, üye paketinde (biçim değişmez) ve yeni dondurmalarda geçerlidir; AI ANALİZİ promptu CSV tahminini kullanır (kod `withReliabilityFloor`, `verifiedSampleFloor`). **5 Aralık 2026 sonrasındaki dondurmalar yeni hesapla yazılır, öncesi eski hesapla; donmuş kayıtlar değişmez, seviyeye göre istatistiklerde iki dönem karışır.**
- **Temkinli yüzde:** Wilson güven aralığının alt sınırı (%95, tek taraflı); yalnızca sıralama için kullanılır.
- **Başarı oranı:** kazanan / (kazanan + kaybeden). "Değerlendirilemedi" (gerekli veri girilmedi) ve "bekliyor" (maç tamamlanmadı) orana girmez. 20'den az sonuçlanmış öneride "az veri" uyarısı çıkar.

## Klasör yapısı

```
src/
  config/        kategori kayıt defteri, CSV kolon eşlemeleri, tema
  services/
    csv/         CSV okuma, kolon eşleme, tarih, yükleme
    analysis/    hesaplayıcılar, güvenilirlik, yıldız, sıralama motoru
    results/     skor doğrulama, kazandı/kaybetti, öneri dondurma
    stats/       istatistik motoru
    image/       story görseli
    ai/          yapay zekâ prompt'u, cevap çözücü, karar istatistikleri
    data/        veri katmanı arayüzleri + IndexedDB (Dexie) uygulaması
  state/         uygulama durumu
  components/    arayüz parçaları
  pages/         sayfalar
public/          logo, simge, robots.txt (veri dosyası konmaz)
.github/workflows/deploy.yml   GitHub Pages yayını (elle başlatılır)
```

Genişletme noktaları:

- **Yeni kategori:** `src/config/categories.ts`'e bir kayıt, `src/services/analysis/calculators/` altına bir hesaplayıcı, `src/services/results/evaluator.ts`'e kazanma kuralı. Menü, eşik ayarı, görsel ve istatistik kendiliğinden gelir.
- **Yeni CSV kolonu veya farklı kolon adı:** `src/config/columnAliases.ts`.
- **Gizli AI ARAŞTIRMA sekmesi:** Admin'deki AI ARAŞTIRMA sekmesi (HAM VERİ KARŞILAŞTIRMA ve prompt üreticisi) 25 Aralık 2026'da gizlendi; kodu ve testleri duruyor. Geri açmak için `src/config/adminTabs.ts`'teki `SHOW_AI_RESEARCH_TAB` sabitini `true` yapın ve admin sitesini yeniden yayınlayın (`src/config/adminTabs.test.ts` görünen sekmeleri de sınar, birlikte güncellenir). AI ANALİZİ sayfası bundan bağımsızdır.
- **Sunucuya (ör. Supabase) geçiş:** `src/services/data/types.ts`'teki arayüzleri uygulayan yeni dosyalar yazıp `src/services/data/index.ts`'teki import'ları değiştirmek yeterlidir.

## Ortam değişkenleri

Şu an **hiçbir ortam değişkeni gerekmez**; repoda anahtar veya gizli bilgi yoktur. İleride bir veritabanı eklenirse kullanılacak adlar `.env.example` dosyasında belgelenmiştir. `.env` dosyaları `.gitignore`'dadır. `VITE_` ile başlayan değişkenler derlenen sitede herkesçe okunabilir; gizli anahtar oraya konmaz.

## Yayın (GitHub Pages)

Site adresi: **https://husostats-ai.github.io/gollazim-site/**

- Yayın iş akışı `.github/workflows/deploy.yml` dosyasındadır ve **kendiliğinden çalışmaz**. Yeni bir sürümü yayınlamak için değişiklikleri `main` dalına gönderdikten sonra GitHub'da *Actions → "GitHub Pages'e yayınla" → Run workflow* ile ya da `gh workflow run deploy.yml` komutuyla elle başlatın. İş akışı önce testleri çalıştırır; test geçmezse yayınlamaz. Diğer yayın adımlarıyla birlikte sıra: [Yayın sırası](#yayın-sırası).
- Derlemede base yolu repo adıdır (`vite.config.ts` içindeki `REPO_NAME`). Repo adı değişirse orası da değişmelidir.
- Site arama motorlarında listelenmesin diye `index.html`'de `noindex` etiketi ve `public/robots.txt` (`Disallow: /`) vardır. Not: arama motorları `robots.txt`'yi yalnızca alan adının kökünde arar; bu site bir alt dizinde yayınlandığı için asıl etkili olan `noindex` etiketidir. Bunlar gizlilik sağlamaz, yalnızca listelenmeyi önler.
- **Yayındaki sitede veri, yereldekinden ayrıdır.** `localhost` ile `github.io` tarayıcı açısından farklı sitelerdir. Yereldeki verinizi yayındaki siteye taşımak için Admin sayfasından JSON olarak dışa aktarıp yayındaki sitede içe aktarın.

## Takım listeleri (yalnızca admin)

Üçüncü taraf istatistik sitesinden elle kopyalanan takım tabloları. **Yalnızca admin kartında bilgi notudur:** analize, yüzdeye, eşiğe, yıldıza, sıralamaya, istatistiğe, (csv-v3'ten beri kartta gösterilen 2.5 ÜST/ALT ve kalesini kapatma satırları dışında) AI prompt'una, Story/paylaşım metinlerine, üye paketine ve üye sitesine girmez; tek istisna, paket sürümü 17'den beri üye kartının takım tablosundaki “2.5 ÜST/ALT” ve “Kale kapattı” değerleridir (yayın akışı okur, şut listesi girmez; bkz. *Üye kartı: takım verisi*). Testlerle kilitli: `src/services/teamLists/isolation.test.ts`, `leak.test.ts`, `recordFields.test.ts`, üye derleme çıktısı denetimi.

- **Yapıştırma:** Admin → GÜNLÜK → TAKIM LİSTELERİ YAPIŞTIR. Tür ve lig (yalnızca beş büyük lig) seçilir, kaynak adı serbest metindir. Ligin tamamını içeren üç tablo okunur: *Kalesini gole kapattığı maç* (gol yememe: Takım, O, sayı, %), *2.5 ÜST biten maç* (Takım, O, sayı, %) ve *Maç başı şut* (Takımlar sekmesi: Takım, O, Şutlar, Goller; Şutlar = Ev + Dep denetlenir). 2.5 ALT ayrı liste değildir: O − 2.5 ÜST. Ev/Deplasman sütunları okunur ama saklanmaz ve gösterilmez.
- **Ayrıştırıcı:** düz tablo kopyası (sekme / 2+ boşluk), sohbet/markdown kopyası (`[Ad](bağlantı)`) ve tek boşluklu kopya; Türkçe ve İngilizce başlık satırı tanınıp geçilir, tür başlıktan çıkarılmaz. Takım hücresinde resim alt metni ek sözcüğü ("Badge", "Logo", "Crest", "Rozet"…; tek listede, `IMAGE_ALT_WORDS`) varsa öncesi resim alt metni (çoğu zaman uzun resmî ad), sonrası görünen addır: ikisi tek takımın iki yazımı sayılır, uyarı çıkmaz; eşleştirmede önce görünen ad, olmazsa alt metin adı denenir, ikisi farklı takımlara uyarsa "belirsiz". Ek sözcük kaybolmuşsa (kesme işaretinde kesilmiş alt metin: "OGC Nice Côte d" / "Nice") iki ad ancak ayırt edici bir sözcüğü paylaşıyorsa (3+ harf, "real", "club", "olympique" gibi genel kulüp sözcükleri dışında) tek takım sayılır; son hücre görünen addır. "Birden çok ad" yalnızca böyle bir ortaklık olmayan iki farklı ad varsa çıkar ("Arsenal / Chelsea", "Real Madrid / Real Betis"). Bozuk satır atlanır; satır numarası, ham metin ve nedeniyle hem önizlemede hem kayıtlı listede görünür.
- **Eşleşme:** lig + takım adı; sıra her liste türünde aynıdır ve bir listenin yazımı diğerini etkilemez: (1) satırdaki ad verideki takımla tam ya da tek anlamlı normalize eşleşiyorsa o takım (FC/AFC, aksan, kesme işareti farkı tolere edilir); (2) eşleşmiyorsa takma ad, yani "kaynaktaki yazım → verideki takım" (lig içinde; bir takımın birden çok yazımı olabilir, aynı yazım için yeni seçim eskisinin yerini alır); (3) yoksa eşleşmez. Takma adlar lig tablosununkilerden ayrı tabloda tutulur. Eşleşme okuma anında hesaplanır: kural ya da takma ad değişince kayıtlı listeler yeniden yapıştırılmadan yeni eşleşmeyi kullanır (kart ve dondurma dahil). Eşleşmeyen satırlar nedeniyle listelenir: "takım adı bulunamadı", "verideki birden çok takıma uyuyor (belirsiz)" ve "verideki aynı takıma başka bir satır da bağlandı".
- **Geçmiş:** her yapıştırma ayrı kayıttır, yenisi eskisini silmez. Kart ve dondurma **maçın başlama anından önce yapıştırılmış son** listeyi kullanır; liste 14 günden eskiyse notta "güncel olmayabilir" yazar.
- **Kart notları** (yalnızca beş büyük lig; 2.5 ÜST, KG VAR, 2.5 ÜST & KG VAR, İY 0.5 ÜST kartları; sabit eşikler, O ≥ 8):

  | Bilgi | KG VAR | 2.5 ÜST, 2.5 ÜST & KG VAR | İY 0.5 ÜST |
  |---|---|---|---|
  | Kalesini gole kapattığı maç ≥ %50 | Çelişki | Çelişki | nötr |
  | 2.5 ÜST ≤ %40 (2.5 ALT gösterilir) | — | Çelişki | nötr |
  | 2.5 ÜST ≥ %60 | — | Aynı yönde | nötr |
  | Maç başı şut (Şutlar ÷ O) | nötr | nötr | nötr |

  Çelişki amber renk, ⚠ ve "Çelişki:" metniyle; "Aynı yönde" nötr mavi-gri (yeşil yok). Ham sayı önce ("7/13"), yüzde parantezde; her notun altında "bilgi notu, tahmin değildir". Kartta en çok 3 satır açık (çelişki, aynı yönde, şut sırasıyla), kalanı "+N not daha".
- **Dondurma:** skor "tamamlandı" kaydedilirken bu dört kategorinin önerisine yalnızca ölçüm için `teamListsAtFreeze` (maçtan önceki listeler ve takımların ham değerleri), `teamNotesAtFreeze` (kartta çıkan notlar) ve `teamNoteConflict` yazılır. Maçın saati bilinmiyorsa ya da maçtan önce liste yoksa yazılmaz. Eski kayıtlara dokunulmaz.
- **Yedek:** `teamLists` ve `teamListAliases` JSON yedeğine isteğe bağlı alan olarak girer (yedek biçim sürümü 1); listesiz eski yedekler aynen açılır. Veritabanı sürümü 13.
- **Yayın:** yalnızca admin değişikliğidir, paket biçimi değişmez. [Yayın sırası](#yayın-sırası) 1 → 2 → 3 yeterlidir; 2. adım üye sitesinin içeriğini değiştirmez, yalnızca Admin "Yayınla" ekranındaki sürüm uyarısını kaldırır. Paket yayını gerekmez. (Paket sürümü 17'den beri iki değer üye kartına da gider; yukarıdaki istisna.)

## Takım golü bilgisi (yalnızca admin)

Admin kartında, Son 5 maç / Sezon golü satırlarının altında ve Takım notlarının üstünde, en fazla iki nötr satır:
"Benzer maçlarda ev ≥2 gol oranı %X (n=N)" ve aynısı dep ≥2 için. Yanında dilim aralığı ve "Taban %Y · seçilmiş örnek",
altında "bilgi notu, tahmin değildir" yazar. Bütün kartlarda görünür. Kategori değildir; analize, yüzdeye, yıldıza,
sıralamaya, üye paketine, görsellere ve AI prompt'una girmez (`recordFields.test.ts` kilitler). Üye sitesi değişmez.

- **Endeks:** ev ≥2 için (ev takımın maç başı attığı + deplasman takımın maç başı yediği) / 2; dep ≥2 için tersi.
  Tablo, maçın başlamasından önce yapıştırılmış, gol sütunlu son görüntüdür. Maçın tablosu yoksa maç öncesi xG
  kullanılır ve satırda "(xG’ye göre)" yazar.
- **Havuz:** skoru girilmiş ve bu maçtan en az 150 dk önce başlamış maçlar (bütün ligler tek havuz). Kural yalnızca
  başlama saatlerine bakar; maçın kendi skoru, sonra başlayan maçlar ve sonradan yapıştırılan tablo kullanılmaz.
- **Dilim:** 5 eşit sayılı dilim; en alt ve en üst dilim, iki yarısı da 50+ maçsa ikiye bölünür. Maçın dilimi 50'den
  az maç içeriyorsa ya da değeri havuzun aralığı dışındaysa satır gösterilmez (tablo yolunda xG'ye düşülmez).
- **Dondurma:** maç ilk kez "tamamlandı" kaydedilirken değer maç düzeyinde `teamGoalInfoAtFreeze` alanına bir kez
  yazılır (yedeğe girer, referans dökümünde `maclar.json`'da). Eski yedekler alansız açılır; yedek biçimi ve
  veritabanı sürümü değişmedi.
- **Sınırlar:** aynı takımın maçları havuzda tekrar eder, gözlemler bağımsız değildir; n olduğundan büyük görünür.
  Havuz sitedeki (seçilmiş) maçlardan oluşur ve genel lig ortalamasından gollüdür. Ön ölçüm:
  `~/gollazim-analiz/takim-golu-endeks-olcumu-2026-12-04.md`; plan: `docs/takim-golu-bilgi-plan.md` (repo dışında).

## Skor tahmini (yalnızca admin)

Kartın açılır "Skor olasılıkları" detayı ve İstatistik'teki "Skor tahminleri" kartı Taraf & Gol'ün skor modelinden okunur (`src/services/analysis/scoreForecast.ts`): 1X2 ve 2.5 Alt/Üst oranlarına kalibre (oran yoksa xG), ev ve deplasman golleri bağımsız Poisson. Üye paketine, Story görsellerine ve paylaşım metinlerine girmez.

- **Tahmin skoru (6 Aralık 2026'dan itibaren):** önce en olası sonuç (1/X/2; eşitlikte ev > beraberlik > deplasman), sonra o sonucun içindeki en olası skor. Olasılıklar, ilk 3 skor ve toplam gol dağılımı değişmedi; yalnız seçilen skor değişti. Eski kural (tablonun tek en yüksek hücresi) maçların yaklaşık yarısında 1-1 seçiyordu. Gerekçe: `~/gollazim-analiz/skor_backtest_2026-12-06.md` (10 Kasım–3 Aralık, 499 maç: skordan okunan 1/X/2 doğruluğu %45,3 → %60,7). Sonuç pratikte piyasanın favorisiyle aynıdır; beraberlik ancak en olası sonuç beraberlikse seçilir.
- **Dondurma:** tahmin maç ilk kez "tamamlandı" kaydedilirken bir kez yazılır (`scoreSnapshot`). Yeni kuralla alınanlarda `bestRule: 'outcome-first'` vardır; bu alanı olmayan eski tahminler eski kuralla yazılmıştır ve değiştirilmez. İstatistik kartı ve yorum özeti bu yüzden iki dönemi birlikte sayar (kartta not var).
- **Yerel kontrol:** `SKOR_YEDEK=<yedek dosyası> npx vitest run src/services/stats/scorePickRule.test.ts` yeni kuralın backtest sonuçlarıyla aynı olduğunu denetler (CI'da atlanır).

## Görsel uyarı metni

Bütün Story görsellerinde (kategori, sonuç, günlük, dünün özeti, öne çıkanlar) ve onlarla kopyalanan Instagram / Telegram açıklama metinlerinde **tek, sabit** uyarı metni kullanılır (`src/config/disclaimer.ts`, `DISCLAIMER`): "Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+". Admin'den değiştirilemez ve boş bırakılamaz; Admin → GÖRSEL VE AÇIKLAMA METİNLERİ'nde yalnızca gösterilir. Yedekteki eski `storyTexts.disclaimer` değeri yok sayılır (yedek biçimi değişmedi). Üye sitesi ve örnek sayfa kendi metinlerini kullanır (bu değişiklik onlara dokunmaz).

Görsellerde bahis diline yakın terimler kullanılmaz: sonuç görsellerinde "GERÇEKLEŞTİ" (eskiden "İSABET"), öne çıkanlar görselinde "GÜNÜN TARAMASI" ve "N maç" (eskiden "GÜNÜN SEÇİMLERİ", "N seçim").

## Lig tablosu: takım sayısı denetimi (yalnızca admin)

Admin → LİG TABLOSU YAPIŞTIR önizlemesi okunan takım sayısını ligin beklenen takım sayısıyla karşılaştırır (`src/services/league/expectedTeams.ts`). Beklenen sayı elle tutulan listeden (`LEAGUE_TEAM_COUNTS`; büyük ligler ve Avrupa kupalarının lig aşaması), listede olmayan ligde o ligin bir önceki kayıtlı tablosundan gelir; ikisi de yoksa denetlenmez. Uyuşmazsa "N takım eksik / fazla" uyarısı çıkar; **kaydetmek engellenmez**. Analizi, kartı ve dondurmayı etkilemez. Sezon değişince listedeki sayılar elle güncellenir.

## Lig tablosu: xGF'den sonraki adsız sütunlar

FootyStats'in hücre başına satır kopyasında xGF ile 1.5+ arasındaki sütunların başlığı yazmaz ve sayıları lige göre değişir: Championship'te 2, Professional Development League'de (U21) 1. Ayrıştırıcı (`src/services/league/parser.ts`) xGF'ye kadar olan sütunları başlıktaki adlarıyla soldan, 1.5+, 2.5+ ve AVG'yi sağdan okur; aradaki 0, 1 ya da 2 adsız sütunu kabul eder. Bu sayı tablonun **bütün satırlarında aynı** olmalı; bir satırda eksik ya da fazla hücre varsa tablo bütünüyle reddedilir. Yalnızca 2 adsız sütunda bunlar kart ve korner olarak saklanır; tek adsız sütun hangisi olduğu belli olmadığından sayı mı diye denetlenir, hiçbir alana yazılmaz.

## Dünün özeti: Instagram Story görseli (yalnızca admin)

İstatistik sekmesindeki "Dünün özeti" kartında "Instagram Story görseli indir" düğmesi (`src/services/image/yesterdayStory.ts`). Kartta seçili gün ve Tümü / Paylaşılan seçimi neyse onu 1080 × 1920 PNG olarak indirir; hesap kartın kendisiyle aynıdır (`buildStats`). Diğer Story görsellerinin altyapısını kullanır (arka plan, logo rozeti, alt blok, yazı tipi, PNG). Üye sitesine, pakete (`payloadVersion` değişmedi) ve paylaşım kayıtlarına girmez.

- **İçerik:** başlık "DÜNÜN SONUÇLARI" (daha eski bir gün seçiliyse "GÜNÜN SONUÇLARI") + tarih + ölçü; üstte "N'si gerçekleşti · M'si gerçekleşmedi" (oran yalnız küçük yazılır); kategori tablosu (Kategori, Gerçekleşti, Gerçekleşmedi, Oran; kayıt defteri sırası); alt blokta Telegram (`https://` yazılmadan), Instagram (Admin'deki Story metinleri) ve tek uyarı metni (bkz. [Görsel uyarı metni](#görsel-uyarı-metni)).
- **Satır kuralları:** sonuçlanmış kaydı olmayan (N = 0; yalnız değerlendirilemedi / bekliyor) kategori yazılmaz. Tek maçlık (N = 1) satırda yüzde yok, oran sütununda soluk "1/1" ya da "0/1". Terimler görselde "gerçekleşti / gerçekleşmedi"dir; "öneri" sözcüğü geçmez.
- **Sığdırma:** satırlar kısalarak tek görsele sığar (17 kategorinin tamamı sığar); gerekirse alt bloktaki "aynı maç birden fazla listede" notu düşer. En kısa satırla da sığmazsa satırlar eşit bölünüp ikinci görsel (`…-2.png`, başlıkta "1/2") üretilir.
- **Güvenli alan:** metinler üst 250, alt 340 px ve sağ kenardan 120 px içeride kalır (Instagram arayüzü); testle kilitli.

## Bugünün ligleri (yalnızca admin)

İstatistik sekmesinde "Dünün özeti"nin altındaki kart (`src/services/stats/todayLeagues.ts`, `TodayLeaguesCard.tsx`). Üye sitesine, pakete (`payloadVersion` değişmedi) ve Story'ye girmez.

- **Ligler:** yalnız bugün (CSV tarihi = bugün) listeye giren maçların ligleri: herhangi bir kategoride yüzde sırasıyla ilk 15 (ana sayfadaki kuralla aynı). CSV'deki diğer ligler gelmez. Lig anahtarı `leagueNameOf` ("ülke · lig adı"); CSV'nin ülke / lig sütunu ile "Ülke · Lig" yazımı tek lig sayılır (ör. Şampiyonlar Ligi).
- **Sayım:** her lig için İY 0.5 ÜST, 2.5 ÜST, KG VAR'da (kartta ve metinde bu sırayla) bütün zamanların sonuçlanmış (tuttu + tutmadı) liste kayıtları: "N'de K tuttu · %P". Sonucu girilmemiş ve değerlendirilemeyen kayıtlar sayılmaz; N = 0 ise "henüz kayıt yok". Az / çok veri rozeti yoktur. Kapsam her zaman "Tümü"dür; ay seçicisi etkilemez.
- **Diğer kategoriler:** ana tablonun altında ayrı bölüm (ayrı başlık, boşluk, farklı zemin). 2Y 0.5 ÜST, KART, KORNER, BOL GOL (3.5 ÜST, 4.5 ÜST, İY 1.5 ÜST), TARAF & GOL (ev / dep × 1.5 / 2.5), 2.5 ÜST & KG VAR; her baraj / alt tür ayrı satırdır, tek yüzdede birleştirilmez ("KORNER · 9.5 ÜST: 6'da 3 tuttu · %50"). Sayım kuralı ana bölümle aynı; yalnız sonuçlanmış kaydı olan (N > 0) satırlar yazılır, hiç satırı olmayan lig için "kayıt yok".
- **Telegram metni:** "Telegram metnini kopyala" başlık, "ANA KATEGORİLER" (lig başına üç satır) ve "DİĞER KATEGORİLER" (lig başına kaydı olan satırlar ya da "kayıt yok") bölümleri ve sonda "olasılık ya da tavsiye değildir. 18+" notuyla düz metni panoya kopyalar.

## Yayın sırası

Bütün yayın adımlarının tek listesi; diğer bölümler buraya bağlanır. Üç ayrı yayın vardır: üye sitesi (`gollazim-uye`), admin sitesi (`gollazim-site`, GitHub Pages) ve şifreli paket (`gollazim-yayin`). Örnek sayfa (`gollazim-ornek`) bunlardan bağımsızdır.

**0. Her yayından önce:**

- [ ] `git status` temiz; commit edilenler arasında CSV, JSON yedek, `.env` yok (`git ls-files | grep -iE "\.csv$|yedek|^\.env$"` boş dönmeli).
- [ ] `public/` altında yalnızca logo, simge ve `robots.txt` var.
- [ ] Gizli bilgi yok: kodda anahtar, şifre, token bulunmuyor.
- [ ] `npm test` ve `npm run build` hatasız.
- [ ] FootyStats kullanım koşulları, veriden üretilen analizlerin bu şekilde kullanılmasına izin veriyor.

**1. Commit ve push:** değişiklikler `main` dalına gönderilir. `uye-yayinla` çalışma ağacının temiz ve `HEAD`'in uzak `main` ile aynı olmasını şart koşar.

**2. Üye sitesi:** `npm run uye-yayinla`. Üye uygulamasını ya da paket biçimini değiştiren her sürümden sonra gerekir; yalnızca üye görünümünü değiştiren sürümde de gerekir. Ayrıntı: [Ayrı üye sitesi](#ayrı-üye-sitesi).

**3. Admin sitesi:** GitHub'da *Actions → "GitHub Pages'e yayınla" → Run workflow* (`main`) ya da `gh workflow run deploy.yml --ref main`. Ayrıntı: [Yayın (GitHub Pages)](#yayın-github-pages).

**4. Paket:** Admin → "Yayınla" ile `paket.json` indirilir, sonra `npm run yayinla -- ~/İndirilenler/paket.json`. Üye sitesi eskiyse Admin "Yayınla" onayını vermez. Ayrıntı: [Yayınlama](#yayınlama).

**Günlük akış (kısa yol):**
1. Admin → Üyeler → Yayınla → "Günlük dosyaları indir" (`paket.json`, `acik.json`, `uyari-ham.json` art arda iner; tarayıcı çoklu indirme izni isterse izin verin).
2. `npm run gunluk`: `~/İndirilenler`'de son 12 saatin en yeni üç dosyasını bulur, günlerini denetler, özet gösterir, "e" ile onaylanınca `npm run yayinla` akışıyla yayınlar (`--evet` sorusuz; `--help` yardım). Paket başka bir günün paketiyse uyarır ve `--evet` ile de onay sorar.
3. Başarılıysa üç dosya `~/İndirilenler/yayinlandi/GÜN/` klasörüne taşınır (silinmez); başarısızsa dosyalara dokunulmaz.

**Geri alma:** `npm run geri-al` arşivdeki bir önceki yayını (paket, açık liste, uyarı dosyası) yeniden yayınlar; `-- --tarih YYYY-AA-GG` ile o günün son yayını seçilir, `-- --goster` yalnızca ne yapılacağını gösterir. Her zaman onay sorar, sorusuz seçeneği yoktur. Üye erişimi de o paketteki hâline döner. Eski günün uyarıları yerel ölçüm kaydına ikinci kez eklenmez.

Paket biçimi değiştiyse adımlar bu sırayla (1 → 2 → 3 → 4) yapılır: önce üye sitesi, sonra admin sitesi, sonra paket. Üye çıkarma ve şifre yenileme yeni paket yayınlandığında etkili olur.

**Örnek sayfa (ayrı, günlük):** Admin → ÜYELER → ÖRNEK SAYFA → gün seç → "Örnek sayfa verisini indir" → `npm run ornek-yayinla -- ~/İndirilenler/ornek-GÜN.json`. Ayrıntı: [Örnek sayfa](#örnek-sayfa-herkese-açık-süreli).

## Geçmiş ve arşiv

Bu repo, geliştirmenin yapıldığı özel (private) arşiv reposunun `3665878` commit'indeki dosyalardan, git geçmişi olmadan başlatılmıştır. Arşiv reposunun geçmişinde örnek bir CSV bulunduğu için o repo herkese açılmaz; yeni geliştirme yalnızca bu repoda yapılır.

## Yazı tipi

Arayüzde ve story görsellerinde [Inter](https://rsms.me/inter/) kullanılır. Yazı tipi projeye gömülüdür (`@fontsource-variable/inter`, internetten indirilmez) ve SIL Open Font License 1.1 ile lisanslıdır; lisans metni `node_modules/@fontsource-variable/inter/LICENSE` dosyasındadır.

## Tarayıcı desteği

Chrome 107 ve üzerinde denenmiştir.

## Üye sayfası (geliştirme aşamasında)

`#/uye` adresinde, kullanıcı adı ve şifreyle açılan salt okunur bir sayfa. Sunucu yoktur: yayınlanan veri, izinli alan listesiyle sıfırdan kurulan bir **yayın paketi** olarak şifrelenir; üye tarayıcısında kullanıcı adı ve şifresiyle çözer. Ana menüde bağlantısı yoktur.

- **Pakete giren alanlar** `src/services/member/payload.ts` içinde tek tek yazılıdır; ham CSV, oranlar, xG, ortalamalar, yapay zekâ kararları ve ayarlar girmez. `schema.ts` izinli olmayan tek bir alanı reddeder; sızıntı testleri (`leak.test.ts`, `src/member/view.test.ts`) paketi ve çizilen sayfayı yasak terimler için tarar.
- **Şifreleme** `src/services/member/crypto.ts`: AES-256-GCM, PBKDF2-SHA256 (en az 600.000 iterasyon). Şifreler yalnızca üretilir (kullanıcı seçemez); şifre hiçbir yerde saklanmaz, sekmenin `sessionStorage`'ında yalnızca türetilmiş anahtar tutulur ve 12 saat işlem yapılmazsa oturum kapanır.
- **Sınır:** üye sayfası (`src/member/`) veri deposunu, analiz motorunu ve uygulama durumunu içe aktaramaz (`boundary.test.ts`); ayrı bir parça olarak derlenir.
- **Paket adresi:** `VITE_UYE_PAKET_URL` (bkz. `.env.example`).
- **Yasal uyarı penceresi:** giriş ekranı (ayrı üye sitesi ve eski `#/uye` rotası) her açıldığında önce bu pencere çıkar; "18 yaşından büyüğüm, kabul ediyorum" denene kadar giriş formu etkisizdir ve hiçbir ağ isteği gitmez. "Bu sayfayı yalnızca 18 yaşından büyükler kullanabilir." satırı kaydırılan metnin dışında, düğmelerin hemen üstünde sabit durur (kısa ve yatay ekranda da kaydırmadan görünür). Metin kodda sabittir (`src/member/legalNotice.ts`, pencere `MemberLegalNotice.tsx`); yayın paketinden ya da Admin ayarlarından gelmez. Onay cihazda saklanmaz: sayfa yenilenince ya da yeni sekmede pencere yeniden çıkar; oturum açıkken çıkmaz.
- **Admin tarafı** (Admin sayfası, "ÜYE SAYFASI" bölümleri; kod `src/services/memberAdmin/` ve `src/components/member/`):
  - *Üyeler:* kullanıcı adını siz verirsiniz, şifreyi uygulama üretir ve **bir kez** gösterir. Şifre hiçbir yere kaydedilmez; yalnızca türetilmiş anahtarlar saklanır. Çıkarma ve şifre yenileme **bir sonraki yayında** etkili olur.
  - *Yayınla:* seçilen gün + önceki 6 gün (son 7 gün; hiç önerisi olmayan önceki günler atlanır) için paketi kurar, o günlerin ham verisine karşı sızıntı denetiminden geçirir, aktif üyeler için şifreler ve `paket.json` olarak indirir. Denetim tek bir bulgu verirse dosya indirilmez.
  - *Günün öne çıkanları:* kartlardaki “Öne çıkana ekle” ile seçilen öneriler (maç başlayınca kilitlenir; saati bilinmeyen maç eklenemez). “Yayınla” ile her günün seçimleri pakete girer (paket sürümü 4): yalnızca takımlar, lig, saat, kategori, skor ve sonuç; **yüzde ve güvenilirlik pakete girmez**. Yayınlanan seçim kaldırılamaz. Üye sayfasında gün başlığının altında “GÜNÜN ÖNE ÇIKANLARI · deneme” kutusu olarak görünür; seçim yoksa kutu çizilmez. Admin'deki bölümden iki Story görseli indirilir (seçimler, sonuçlar). **Yayın:** paket biçimi değişti; adımlar için bkz. [Yayın sırası](#yayın-sırası).
  - *AI öneri güveni:* AI ANALİZİ kararları üye kartına **kategori bazında** ve yalnızca şu şartların hepsi sağlanan öneride gider (paket sürümü 7): kategori dört listeden biri; üç yapay zekânın (ChatGPT, Gemini, Claude) da o kategori için kararı var ve hepsi maç başlamadan kaydedilmiş; o kategoride hiçbiri “Eleme” dememiş; çoğunluk kararı (3/3 ya da 2/3) Orta ya da Güçlü. Satır yalnızca o kategorinin kartında, “AI öneri güveni (2.5 Üst)” başlığıyla görünür; diğer listelerin kartlarında hiç yoktur. Pakete yalnızca kimin hangi seviyeyi verdiği ve özet (“3/3 · Orta”) girer; gerekçe, risk, skor tahmini ve skor olasılıkları girmez. Saati bilinmeyen maçta ve eski maç geneli kararlarda satır gitmez. Sürüm 6 paketlerdeki maç geneli satır üye sayfasında gösterilmez. Admin kartında şartı sağlayan kategori “Üyeye gider”, yayınlanan “Üyeye gitti” işareti taşır. Satırı giden öneriler `aiShares` tablosuna maç + kategori başına kaydedilir (ilk ve son yayın no, gönderilen karar seviyeleri); eski maç başına kayıtlar korunur. Kayıt normal JSON yedeğine girer, şimdilik hiçbir ekranda kullanılmaz.
  - *Seri takibi:* kartlardaki “Seriye gönder” ile sırayla gönderilen öneriler (paket sürümü 8; kod `src/services/streak/`). Aynı anda yalnızca **bir bekleyen adım** olabilir: bekleyen adım sonuçlanmadan başka maç gönderilemez (düğme kapalıdır ve “Önceki adım sonuçlanmadı” yazar). Sonuç, dondurulmuş önerinin sonucundan gelir: tuttuysa seri bir adım ilerler, tutmadıysa seri biter ve “geçmiş seriler”e geçer. Seriler kayıtta tutulmaz, adımlardan türetilir; skor sonradan düzeltilirse seri **geriye dönük** yeniden hesaplanır ve adım Admin'de “düzeltildi” işareti alır. Maç başlayınca ve adım yayınlanınca adım kilitlenir; saati bilinmeyen maç gönderilemez. Ertelenen ya da skoru girilmeyen maç bekler. Maç oynanmayacaksa önce Skor Girişi'nde “Ertelendi” / “İptal” işaretlenir, sonra Admin'deki bölümden “Bekleyen adımı kaldır (oynanmadı)” ile adım kaldırılır: seri bozulmaz, kayıt “Oynanmadı” olarak kalır (tamamlanıp verisi eksik kalan maçta “Değerlendirilemedi”). Pakete yalnızca maç adı, lig, gün, saat, kategori, durum, adım numarası, sayılar ve (paket sürümü 15) sonuçlanan adımın skoru girer; **yüzde, geçmiş veri, AI kararı, kimlik ve eklenme zamanı girmez**. Skor kartlardaki maç sonucu kaydından ve kartlarla aynı biçimle yazılır: tuttu / tutmadı rozetinin yanında “· İY 1-0 · MS 3-1” (yalnızca girilen bölüm; bekleyen, ertelenen ve kaldırılan adımda yok); geçmiş serilerde serinin son maçında. Admin panelinde de aynı satır görünür. Sürüm 14 paketler skorsuz gösterilir. Seri güne bağlı değildir: paketin 7 günlük sınırı burada geçerli değildir (en fazla son 100 aktif adım ve 30 geçmiş seri). Üye sayfasında ayrı “SERİ TAKİBİ · deneme” sekmesidir (`#/seri`); biten seri sayısı 20'den azken “az örnek” uyarısı çıkar. Adımlar normal JSON yedeğine girer (`streakSteps`). **Yayın:** paket biçimi değişti; adımlar için bkz. [Yayın sırası](#yayın-sırası).
  - *Piyasa yüzdesi:* oranı olan 10 listenin (2.5/3.5/4.5 Üst, KG Var, İY 0.5/1.5, 2Y 0.5, Korner 8.5/9.5/10.5) üye kartında, Model satırının altında “Piyasa %N” görünür (paket sürümü 11, alan `mkt`). Pakete yalnızca marjı çıkarılmış yüzde tam sayı olarak girer; iki yönlü oranın biri yoksa alan hiç yazılmaz ve satır çizilmez. **Oran, piyasa çelişkisi ve “Oran yok” notu pakete girmez**; sıralamayı ve yıldızı etkilemez. “?” düğmesi ve “Nasıl okunur?” aynı notu gösterir. Üye sitesinde “piyasa” yalnızca bu etiket ve not olarak geçebilir: derleme denetimi (`scripts/lib/uye-cikti-denetim.mjs`, `ALLOWED_PHRASES`) yalnızca bu iki metni birebir tanır. **Yayın:** paket biçimi değişti; adımlar için bkz. [Yayın sırası](#yayın-sırası).
  - *Zaman içinde başarı:* admin ve üye aynı bileşeni kullanır (`src/components/stats/PeriodSuccess.tsx`, mantık `src/utils/periodView.ts`). Günlük görünümde ay seçici (`‹ ›` ve açılır liste: verisi olan aylar + “Tümü”; varsayılan verisi olan en son ay) grafiği ve tabloyu süzer; üstte ay özeti ile en iyi / en kötü gün vardır (yalnızca n ≥ 20 günler; yoksa “az veri”; n < 50 ise “50'den az öneri, kesin değil”). Aylık görünümde satıra basınca o ayın günlük görünümü açılır. “Değerlendirilemedi” ve “Bekliyor” sütunları yalnızca o görünümde değer varsa çıkar. Yalnızca görünümdür: hesap, kayıt ve **paket biçimi değişmez**, üye tarafında süzme tarayıcıda yapılır (yalnızca üye sitesi yayınlanır; bkz. [Yayın sırası](#yayın-sırası)). Paket günlük satırları son 90 günle sınırlıdır (`MEMBER_DAILY_LIMIT`): dışarıda kalan ayın toplamı aylık satırdan doğru kalır, kartta eksik döküm notu çıkar.
  - *Maç notu:* her maç kartında açılır/kapanır “Özel not” bölümü (kod `src/services/notes/`, `src/components/MatchNotePanel.tsx`). Not maça aittir: maçın her kategorideki kartında aynı not görünür; notu olan kartın başlığında küçük bir işaret vardır. Düz metin (en fazla 600 karakter, sayaçlı; HTML yorumlanmaz, bağlantı yazılamaz) ve/veya tek görsel: dosya seçilir ya da ekran görüntüsü Ctrl+V ile yapıştırılır. Yalnızca PNG/JPG/WEBP kabul edilir (kaynak en fazla 20 MB ve 40 milyon piksel); görsel tarayıcıda en uzun kenarı 900 px olacak biçimde küçültülüp JPEG (kalite 0.82; şeffaf görselde önce PNG) olarak kodlanır, 300 KB'ı aşarsa kalite 0.42'ye kadar adım adım düşürülür, yine sığmazsa nedeniyle reddedilir. “Üyelere göster” varsayılan olarak açıktır; kapalı not yalnızca admin'de görünür. Not maç başlamış ya da bitmiş olsa da değiştirilebilir; maç (ya da yüklemesi) silinince not da silinir. Notlar ayrı `matchNotes` tablosundadır (veritabanı sürümü 12) ve görselleriyle normal JSON yedeğine girer (`matchNotes`; notsuz eski yedekler açılır). **Not hiçbir hesaba girmez**: analiz, yıldız, eşik, istatistik ve dışa aktarımı, AI prompt'u, Story/Instagram görselleri ve paylaşım metinleri notu okumaz (`src/services/notes/isolation.test.ts`). Üye paketine (sürüm 13, maçta `note`: `text` ve/veya `image` = `src`, `w`, `h`) yalnızca “Üyelere göster” açık notlar ve yalnızca pakete giren maçlar için girer; işaret, değişiklik anı ve kimlik girmez. Üye kartında nötr “Not” satırı olarak düz metin ve küçük önizleme görünür; önizlemeye dokununca büyük görünüm açılır (Esc, arka plan ya da “Kapat” ile kapanır). Yayın ekranı not sayısını ve indirilecek dosyanın tahmini boyutunu gösterir; dosya 1,5 MB'ı aşarsa uyarır (engellemez). `npm run yayinla` 2 MB'tan büyük dosyayı kabul etmez. **Yayın:** paket biçimi değişti; adımlar için bkz. [Yayın sırası](#yayın-sırası).
  - *Gerçekleşen oran satırı:* admin'deki kategori başlıklarının (kategori sayfası, grup sayfasındaki her tarama, ana sayfadaki kategori kutuları) ve üye sitesindeki kategori başlığının altında tek satır: “Son 60 günde %63 gerçekleşti (n=187)”; n < 30 ise “Yeterli veri yok (n=…)”. İpucunda tarih aralığı yazar. Tek saf fonksiyon hesaplar (`src/services/stats/categoryRealized.ts`, `categoryRealizedRates`; sabitler ve metin `src/config/realized.ts`): istatistik sayfasının dondurulmuş önerileri, yalnızca sonuçlanmışlar (tuttu / tutmadı); bekleyen, ertelenen ve değerlendirilemeyen girmez; aynı maç + kategori tek kayıt. Pencere, sonucu olan en güncel maç gününden geriye 60 gündür (iki uç dahil; tüm kategoriler için ortak). **Yalnızca bilgi verir**: yüzdeleri, listeleri, eşikleri, yıldızı ve sıralamayı etkilemez; kartlara ve Story görsellerine girmez. Üye paketine (sürüm 16, en üstte `realized`: `asOf`, `start`, `end`, kategori başına `categoryId`, `rate`, `n`) yayın anında gömülür; üye sitesi hesap yapmaz. Sürüm 15 paketler satırsız açılır. Üye sitesinde “oran” sözcüğü geçemediği için ipucu “gerçekleşme yüzdesi” der. **Yayın:** paket biçimi değişti; adımlar için bkz. [Yayın sırası](#yayın-sırası).
  - *Üye kartı: takım verisi:* admin kartındaki takım tablosu üye kartına da gider (paket sürümü 17, maçta `team`; kurucu `src/services/teamData/memberTeam.ts`, kart `src/member/MemberTeamSection.tsx`). Başlıkta iki satır: 24 px sabit logo sütunu + ad (ad bölünse de logo ilk satıra hizalı). Tablo: Sıra, Son 5 maç, Gol (A–Y), Gol yemedi (lig tablosundan, eskisi gibi) ve 2.5 ÜST/ALT, Kale kapattı (maçtan önce yapıştırılmış, 14 günden yeni takım listesi), İlk 30 dk attığı / yediği, En çok gol atanlar (takım başına 2; API takım verisi yalnızca maç başlamadan alınmışsa; üye kartında ad “İlk harf. Son sözcük” olarak kısaltılır, `memberShortName`: ilk sözcük baş harf, soyad olarak yalnızca son sözcük (3+ sözcükte de: “A. Edward Franco da Rocha Sanches” → “A. Sanches”), son sözcüğün önündeki “van/de/da…” önekleri korunur (“V. van Dijk”), önekle başlayan ve tek sözcüklü ad aynen; ad “…” ile kesilmez, sığmazsa önce sayı alt satıra iner; paketteki ad tamdır). Altında H2H tek satır (son 8 yıl, 3–10 maç; aksi hâlde yok), “Son maçlarda kadroda yok (veriye göre): … (son maçı GG.AA)” (adlar kısa ad; satır kesilmez, sarılır) ve altında “Doğrulanmış sakatlık ya da ceza bilgisi değildir.”; en altta yalnızca “bilgi notu, tahmin değildir”. Verinin günü (`asOf`) pakette kalır ama üye kartında gösterilmez. Değeri olmayan satır ve bölüm çizilmez. **Pakete girmez:** maç başı şut, takım golü bilgisi, takım verisi v2 alanları, H2H gol/2.5/KG sayıları, oyuncu dakikası ve saatli tarihler, liste kaynak adı (izinli alan listesi `MEMBER_KEYS.team*`; testler `memberTeam.test.ts`, `leak.test.ts`). **Logo:** yalnızca admin'deki logo ayarı açıkken ve yalnızca `team.home/away.logo` alanında, tek kalıpla (`MEMBER_LOGO_URL`, yalnızca admin kodunda; üye derlemesinde kaynak adı geçmez). Yayın anı sızıntı taraması yalnızca bu alan için bu kalıba izin verir. Üye sitesi görseli referrer göndermeden yükler (`<meta name="referrer" content="no-referrer">`, `referrerPolicy`); yüklenemezse sütun boş kalır. Üye sitesi takım bölümündeki bilinmeyen alanı yok sayar, bozuk bölümü boş sayar (`readMemberPayload`); yayın tarafı katıdır. Kart listesi tek sütun (en çok 560 px, dar ekranda yan boşluk 12 px); karttaki küçük düğmelerin dokunma alanı 44 px (`src/member/memberCards.css`). Sürüm 16 paketler eski kartla açılır. **Sürüm 16 üye sitesi sürüm 17 paketi açamaz:** önce üye sitesi yayınlanır; Admin “Yayınla” eski üye sitesinde yayını engeller. **Yayın:** paket biçimi değişti; adımlar için bkz. [Yayın sırası](#yayın-sırası).
  - *Sürüm 18: en çok asist:* “En çok gol atanlar”ın hemen altında “En çok asist” satırı (admin ve üye kartında aynı etiket ve metin: “C. Palmer 3 asist”). Veri: lig oyuncu verisindeki asist sayısı (yeni istek yok; takım verisinde `oyuncular.asistciler`, `scripts/lib/takim.mjs` `topAssisters`). Kural: son 3 lig maçından en az birinde oynamış, sezonda ikinci kulübü olmayan, en az 2 asistli oyuncular; takım başına en fazla 2; ikinci sırada eşitlik varsa eşit oyuncular alınmaz; veri yoksa satır yok. Pakete yalnızca `{ name, assists }` girer (`MEMBER_KEYS.teamAssist`; maç sayısı girmez); AI prompt'una ve hesaplara girmez. **Sürüm 17 üye sitesi sürüm 18 paketi açamaz:** önce üye sitesi yayınlanır (bkz. [Yayın sırası](#yayın-sırası)); sürüm 17 paketler asist satırı olmadan açılır.
  - *Sürüm 19: öne çıkan veriler:* admin'deki ÖNE ÇIKAN VERİLER satırları üye sitesinde ayrı sekmede (“Öne çıkan veriler”, `src/member/MemberStatLines.tsx`). Satırlar **yalnızca admin'de** aynı kurallarla hesaplanır (`dayStatLines`; girdi `src/services/statLines/inputs.ts`) ve **yalnızca pakete giren (listelenen) maçlar** için: maç başına en fazla 3; günlük satır sınırı yoktur (sürüm 20; admin sekmesi de varsayılan olarak bütün satırları gösterir, “İlk 12 satırı göster” yalnızca o ekranı kısaltır). 3 sınırında önce üye kartında hiç yazmayan, sonra kısmen, en sonda aynen yazan satırlar kalır (`src/services/statLines/cardOverlap.ts`). Pakete günde `statLines: [{ match, lines: [{ text, cmp? }] }]` girer (maç sırası numarası + hazır metin; “ · ” sonrası karşılaştırma parçası `cmp`, ör. “lig ort. %26”); ham veri, lig özeti dosyası ve takım verisi alanları girmez (`MEMBER_KEYS.statMatch/statLine`, sınırlar `MEMBER_STAT_LINES`; testler `statLinesPayload.test.ts`, `src/member/statLines.test.ts`). Yayınla/Üyeler ekranında “Üyeye öne çıkan veriler gönder” (varsayılan açık, bu tarayıcıda saklanır); kapalıyken anahtar pakete girmez ve sekme görünmez. Üye sekmesinde sabit uyarı, saat (TSİ), lig, takımlar (logo ayarı açıksa logolu) ve satırlar; veri yoksa “Bugün için kriteri sağlayan veri yok.”; kopyalama ya da görsel aracı yok. **Eski üye sitesi yeni paketi açamaz** (sürüm 18 → 19 ve 19 → 20): önce üye sitesi yayınlanır (bkz. [Yayın sırası](#yayın-sırası)). Yeni üye sitesi eski paketleri açar: sürüm 18 sekmesiz, sürüm 19 en çok 12 satırla.
  - *Kalibrasyon tablosu:* yalnızca admin İstatistik sayfasının en altında “Kalibrasyon (hazır % bantlarına göre gerçekleşme)” bölümü: “Tümü” ve İLK YARI 0.5 ÜST, 2.5 ÜST, KG VAR, 2.5 ÜST & KG VAR için birer tablo. Kayıtlar dondurulma anındaki hazır %'ye göre bantlara ayrılır (<80, 80–84,9, 85–89,9, 90–94,9, 95–99,9, tam %100 ayrı satır); satırda kayıt, gerçekleşen, oran, Wilson %95, ortalama hazır % ve fark (puan) vardır; kayıt 0 olan bant çizilmez, n < 20 satır silik ve “az veri” etiketlidir. Tüm dönemi sayar (ay seçici ve Tümü / Paylaşılan geçişi etkilemez). Hesap `src/services/stats/calibration.ts` (`calibrationBands`); kayıt filtresi gerçekleşen oran satırıyla ortaktır (`decidedUniquePicks`). **Gözlem aracıdır**: karar, eşik ya da kural önerisi yazmaz; seçim kurallarını, yüzdeleri, kartları ve üye paketini etkilemez. Yayın: yalnızca admin. Not: Tailwind bütün kaynakları taradığı için admin bileşeninde yeni bir sınıf üye CSS'ine de girer ve üye derleme özetini değiştirir; bu bölüm yalnızca projede zaten kullanılan sınıfları kullanır.
  - *Üye anahtar yedeği:* üye listesi ve anahtarlar normal veri yedeğine **girmez** ve normal yedeği geri yüklemek onları silmez (yalnızca üyelik süresi kayıtları girer, bkz. sonraki madde). Kendi parolanızla şifrelenmiş ayrı bir dosyadır (`gollazim-uye-anahtar-….json`). Bu yedek ve tarayıcı verisi birlikte kaybolursa tüm şifreler yeniden dağıtılır.
  - *Üyelik süresi (yalnızca admin):* ÜYELER listesinde her aktif üyenin “Süre” sütunu: kalan gün (“12 gün”, “bugün doluyor”, “3 gün geçti”), başlangıç → bitiş. Süresi geçen **kırmızı**, bugün ya da 3 gün içinde dolan **turuncu**. Bitiş = `baslangicTarihi` + `sureGun`; kaydı olmayan üyenin başlangıcı oluşturulduğu gündür (Türkiye saati), süresi 30 gün. “Düzenle” başlangıcı ve süreyi elle değiştirir. “Yenile +30” 30 gün ekler: süresi geçmemişse (bugün dolan dahil) bitişten, geçmişse bugünden itibaren; başlangıç değişmez, her yenileme (an, önceki ve yeni bitiş) geçmişe yazılır. Admin sayfasının en üstündeki küçük “ÜYELİK” şeridi bugün dolan, 3 gün içinde dolacak ve süresi geçmiş aktif üye sayısını gösterir, basınca listeye gider; hiçbiri yoksa görünmez. **Sitede erişimi kesmez**: üye paketi, üye sitesi, Story ve paylaşım bu kaydı okumaz; paket biçimi değişmez. Kayıt ayrı `memberships` tablosundadır (veritabanı sürümü 14; kod `src/services/membership/`), yalnızca kullanıcı adı ve tarihleri tutar ve normal JSON yedeğine girer (`memberships`). Alanı olmayan eski yedek hatasız açılır ve bu tarayıcıdaki süre kayıtlarına dokunmaz. **Yayın:** yalnızca admin sitesi (`deploy.yml`).
  - Şifre içeren dağıtım listesi (`gollazim-uye-dagitim-….csv`), anahtar yedeği ve `paket.json` `.gitignore`'dadır; repoya ya da `public/` altına konmaz.

### Yayınlama

Admin sayfasında **Yayınla** ile indirilen `paket.json`, ayrı bir public repo olan [`gollazim-yayin`](https://github.com/husostats-ai/gollazim-yayin) üzerinden sunulur (`https://husostats-ai.github.io/gollazim-yayin/paket.json`; üye sayfasının varsayılan adresi budur). Site reposuna paket konmaz.

```
npm run yayinla -- ~/İndirilenler/paket.json     # paketi yayınlar
npm run yayinla -- --kaldir                      # yayındaki paketi kaldırır (üye sayfası "yayın yok" der)
npm run yayinla -- ~/İndirilenler/paket.json ~/İndirilenler/acik.json ~/İndirilenler/uyari-ham.json
                                                 # + widget uyarıları: uyari-ham.json yerel anahtarla (~/.gollazim/uyari.key)
                                                 #   şifrelenip uyari.bin olarak yayınlanır; kayıt ~/gollazim-analiz/uyari-kayit.jsonl
```

- Komut önce dosyanın **şifreli** bir yayın paketi olduğunu denetler; düz paket, veri yedeği ya da anahtar yedeği verilirse hiçbir şey göndermeden durur.
- Yayın reposu her seferinde geçmişsiz **tek commit** olarak yeniden kurulur (yalnızca `paket.json` ve `.nojekyll`) ve force-push edilir; ardından dosya yayın adresinden çekilip SHA-256 özeti karşılaştırılır. Pages yeni dosyayı genelde bir dakikanın altında sunar.
- Yalnızca mevcut `gh` oturumu kullanılır; hiçbir anahtar dosyaya ya da repoya yazılmaz.
- Eski commit'ler repoda görünmez, ama GitHub onları bir süre SHA ile sunmaya devam edebilir ve paketi indiren herkes kopyasını saklayabilir: "geçmiş tutmaz" bir kolaylıktır, silme garantisi değildir. İçerik şifrelidir.
- Üye çıkarma ve şifre yenileme, yeni paket **yayınlandığında** etkili olur.

### Ayrı üye sitesi

Üye uygulaması ayrıca kendi adresinde yayınlanır: **https://husostats-ai.github.io/gollazim-uye/**. O adreste yalnızca üye uygulaması vardır; admin sayfaları, veri deposu ve CSV okuyucu derlemeye girmez. Uygulama kökte çalışır (`#/` analizler, `#/istatistik`, `#/seri`); eski `#/uye` bağlantıları ve bilinmeyen adresler köke yönlenir. Üyelere verilen adres budur; Admin'deki "Hesap mesajını kopyala" bu adresi yazar. Paket yine `gollazim-yayin` adresinden gelir.

```
npm run build:uye      # yalnızca derler: dist-uye/
npm run uye-yayinla    # denetler, derler, yayınlar ve canlıda doğrular
npm run uye-yayinla -- --dogrula   # canlıdaki dosyalar yereldeki dist-uye ile aynı mı
```

- Giriş `uye.html` → `src/member/main.tsx`, yapılandırma `vite.uye.config.ts`.
- `uye-yayinla` şunları şart koşar: çalışma ağacı temiz, `HEAD` uzak `main` ile aynı, tip denetimi ve tüm testler geçiyor, çıktı `scripts/lib/uye-cikti-denetim.mjs` denetiminden geçiyor (izinli dosya listesi; veri deposu, admin sayfası, paket şifreleme kodu, ham veri ve yasak terim izi yok; `noindex` ve başlık yerinde). Sonra üye sitesinin reposu geçmişsiz tek commit olarak kurulur ve force-push edilir. Yalnızca mevcut `gh` oturumu kullanılır.
- **Üye sitesi admin sitesinden ayrı yayınlanır.** Üye uygulamasını ya da paket biçimini değiştiren her sürümden sonra `npm run uye-yayinla` çalıştırılmalıdır (bkz. [Yayın sırası](#yayın-sırası)); `deploy.yml` yalnızca admin sitesini yayınlar. Üye sitesi `surum.json` ile sürümünü bildirir; Admin'in "Yayınla" bölümü üye sitesi eski kaldıysa uyarır.
- **"Üye sitesi eski sürümde olabilir" uyarısı içerik karşılaştırmasıdır.** Üye sitesinin `surum.json`'u `commit` ve `payloadVersion`'ın yanında `buildDigest` taşır: `surum.json` dışındaki tüm üye çıktı dosyalarının SHA-256 özeti (`scripts/lib/uye-derleme-ozeti.mjs`). Admin derlemesi (`npm run build`) aynı üye derlemesini bellekte yapıp özetini gömer; Yayınla ekranı ikisini karşılaştırır. Özetler aynıysa (yalnızca admin'i değiştiren bir commit) uyarı çıkmaz; farklıysa çıkar. Taraflardan biri özet bildirmiyorsa (bu alandan önce yayınlanmış üye sitesi, ya da `npm run dev`) eskisi gibi commit karşılaştırılır. Not: Tailwind tüm kaynakları taradığı için admin'e yeni bir CSS sınıfı eklemek de üye CSS'ini, dolayısıyla özeti değiştirebilir; bu durumda uyarı doğru olarak çıkar. `payloadVersion` engeli aynen geçerlidir.
- Üye sitesi admin sitesiyle aynı alan adındadır (`husostats-ai.github.io`): tarayıcı depolaması yalıtılmış değildir. Üye uygulaması veritabanı ve `localStorage` kullanmaz; bu, çıktı denetimiyle ve uçtan uca denemeyle doğrulanır.

### Yerelde deneme

Çıktılar `samples/uye/` altına yazılır, repoya girmez:

```
UYE_ORNEK=samples/uye UYE_BACKUP=samples/gollazim-yedek-YYYY-AA-GG.json npm run uye:ornek   # şifreli örnek paket + sentetik test kullanıcısı (giris.json)
npm run dev                                                                                # http://localhost:5173/#/uye
```

`giris.json` test kullanıcısının şifresini düz metin olarak içerir; işiniz bitince silin.

Uçtan uca denemeler (derlenmiş site, gerçek tarayıcı, geçici profil). Bunlar kendi sentetik kullanıcılarını ve paketlerini **geçici bir klasörde** üretir ve bitince siler; kalıcı bir giriş dosyası bırakmaz:

```
npm run build && npm run build:uye && UYE_BACKUP=samples/….json npm run uye:e2e             # üye uygulaması: eski #/uye rotası ve ayrı üye sitesi, aynı paketlerle
npm run build && UYE_BACKUP=samples/….json UYE_CSV=samples/….csv npm run uye:admin-e2e      # Admin: üye yönetimi, yayın, anahtar yedeği + tüm sayfalar için duman testi
```

Veritabanı şeması değiştiğinde `scripts/dexie-yukseltme-testi.mjs` eski sürümün derlemesiyle kurulan veritabanını yeni sürümle açıp tabloları karşılaştırır. `scripts/uye-canli-e2e.mjs` canlı yayın adresini yereldeki üye sayfasıyla dener; **yayın adresine deneme paketi gönderir ve sonunda paketi kaldırır**, gerçek üyeler yayındayken çalıştırılmaz. Tarayıcı sürücüsünün kurulumu aşağıdaki bölümdedir.

## Referans dökümü (geliştirme aracı)

Bir değişikliğin analizi, dondurulmuş önerileri, istatistikleri ve story görsellerini etkilemediğini göstermek için değişiklikten önce ve sonra çalıştırılır; özet dosyaları (`ozetler.sha256`, `png.sha256`) birebir aynı çıkmalıdır. Çıktılar veri içerir ve `samples/ref/` altına yazılır (repoya girmez).

```
REF_BACKUP=samples/gollazim-yedek-YYYY-AA-GG.json npm run referans       # metin çıktıları
npm run referans:png                                                    # 12 story PNG (gerçek tarayıcı)
```

- `REF_OUT` çıktı klasörünü değiştirir (varsayılan `samples/ref`); karşılaştırma için ikinci çalıştırmada başka bir klasör verin.
- PNG'ler tarayıcıda üretilir. `puppeteer-core` projenin bağımlılığı **değildir**; repo dışına bir kez kurulur: `mkdir -p ~/araclar/puppeteer-chrome107 && cd ~/araclar/puppeteer-chrome107 && npm init -y && npm i puppeteer-core@19.2.2` (Chrome 107 ile çalışan sürüm). Başka bir klasör `PUPPETEER_DIR`, başka bir tarayıcı `CHROME_PATH` ile gösterilir. Tarayıcı her çalıştırmada yeni, geçici bir profille açılır.

## Örnek sayfa (herkese açık, süreli)

Adres: **https://husostats-ai.github.io/gollazim-ornek/** (ayrı repo `husostats-ai/gollazim-ornek`). Üye sitesinden, şifreli paketten ve üye girişinden bağımsızdır; Instagram'dan gelen ziyaretçiye günün taramasından bir örnek gösterir.

- **İçerik:** üye yayınıyla aynı paketin seçilen gündeki her listesinin ilk 5 maçı (takımlar, lig, saat, yüzde). Model, yıldız, geçmiş veri, piyasa, AI, not, form, sıra, sonuç ve diğer günler girmez. Girişte üye sitesinin 18+ yasal uyarı penceresi (aynı bileşen ve metin) çıkar; onay bu sayfada tarayıcıda hatırlanır. Telegram düğmesinin adresi `src/config/samplePage.ts` → `SAMPLE_TELEGRAM_URL`.
- **Süre:** D günü 10:00 – D+1 günü 08:00 (Europe/Istanbul). Sayfa kodu bu pencere dışında hiçbir maç göstermez. Asıl kapanış: repodaki `sayfa.yml` iş akışı (08:00–09:55 arası 5 dakikada bir, ayrıca saatte bir) süresi dolan veriyi repodan ve yayından kaldırır; adres "Bu örnek sayfanın süresi doldu. Üyelik için DM: @gollazim" der.
- **Günlük akış:** Admin → ÜYELER → ÖRNEK SAYFA → gün seç → "Örnek sayfa verisini indir" → `npm run ornek-yayinla -- ~/İndirilenler/ornek-GÜN.json`. 10:00'dan önce çalıştırılırsa komut veriyi 10:00'a kadar göndermez (bekler). Elle kapatmak: `npm run ornek-yayinla -- --kapat`. İlk kez bir kere: `npm run ornek-yayinla -- --kur`. Diğer yayınlarla ilişkisi: [Yayın sırası](#yayın-sırası).
- **Sızıntı denetimi:** `scripts/lib/ornek-denetim.mjs` hem `ornek.json`'ı (birebir biçim, en fazla 5 maç, tek gün, pencere) hem derleme çıktısını (`dist-ornek`: izinli dosyalar, veri dosyası yok, veri deposu / analiz / şifreleme / üye uygulaması / ham veri izi yok, noindex) denetler; yayın komutu ikisinden geçmeyeni göndermez. Repo dalları (`main`: sayfa, `veri`: yalnızca ornek.json) her yayında geçmişsiz tek commit olarak yazılır; iş akışı Actions yapıtlarını siler.
