import { MEMBER_MARKET_LABEL, MEMBER_MARKET_NOTE } from '../services/member/labels'

// "Nasıl okunur?" kutusunun sabit metni. Paketten gelmez; üye sayfasının kodunda durur.
// Anlatılanlar uygulamanın hesaplarıyla örtüşür ama eşik ya da sınır sayısı vermez.

export interface HowToReadItem {
  title: string
  paragraphs: string[]
}

export const HOW_TO_READ_TITLE = 'Nasıl okunur?'

export const HOW_TO_READ: HowToReadItem[] = [
  {
    title: 'Büyük yüzde',
    paragraphs: [
      'İki türlü olabilir; yüzdenin hemen altındaki etiket hangisi olduğunu söyler.',
      '“Geçmiş maçlarda görülme sıklığı”: iki takımın önceki maçlarının yüzde kaçında bu sonucun görüldüğüdür (ev sahibinin iç saha, deplasman takımının dış saha maçları). %100, sayılan maçların hepsinde görüldü demektir; bu maçta da olacağı anlamına gelmez.',
      '“Hesaplanan tahmin”: geçmişte kaç kez görüldüğü değil, bir hesabın verdiği olasılıktır. 2.5 Üst & KG Var, Kart ve Taraf & Gol listelerindeki yüzdeler böyledir.',
      'Bazı kartlarda büyük yüzdenin altında “Model” ya da “İkinci hesap” adıyla ikinci bir yüzde görünür: aynı sonucun başka bir yöntemle yapılmış hesabıdır.',
    ],
  },
  {
    // Kartın "?" notuyla aynı cümle (derleme denetimi yalnızca bu iki metni tanır).
    title: MEMBER_MARKET_LABEL,
    paragraphs: [MEMBER_MARKET_NOTE],
  },
  {
    title: 'Yıldız',
    paragraphs: [
      'Yıldız (1–5) yüzdenin büyüklüğünü özetler: yüzde yükseldikçe yıldız artar.',
      'Ancak yüzde az maça dayanıyorsa ya da kaç maça dayandığı ölçülemiyorsa en yüksek yıldızlar verilmez. İki hesap birbiriyle çelişiyorsa da yıldız sınırlanabilir. Bu yüzden çok yüksek bir yüzde tam yıldız almayabilir.',
    ],
  },
  {
    title: 'Geçmiş veri',
    paragraphs: [
      'Yüzdenin kaç maçlık veriye dayandığını gösterir: Az, Orta ya da Çok. Bu etiket maçın sonucuna duyulan güveni DEĞİL, yalnızca eldeki veri miktarını anlatır.',
      'Az: yüzde küçük bir örneğe dayanır; birkaç maçta görülen bir şey tesadüfen çok yüksek ya da çok düşük bir yüzde verebilir. Orta ve Çok: yüzde daha fazla maça dayanır; bu da sonucun kesin olduğu anlamına gelmez.',
      'Etiketin yanındaki “en az 4 maç” gibi sayı tahmini bir alt sınırdır: ev sahibinin kendi sahasındaki ve deplasman takımının dış sahadaki maçlarından hesaplanır. Gerçekteki maç sayısı daha fazla olabilir; bu yüzden “en az” yazar. Sayı çıkarılamadıysa yalnızca seviye görünür.',
      '“Ölçülemedi” (korner ve kart listeleri) ve “Bilinmiyor”: yüzdenin kaç maça dayandığı çıkarılamadı.',
      '“Model tabanlı” (Taraf & Gol listeleri): yüzde geçmiş maç sayısına değil, modelin hesabına dayanır. “(kısmi)” ise hesabın bir bölümünün tahmine dayandığını belirtir.',
      'Yüzde %100 ve geçmiş veri Az ise yüzde soluk gösterilir: az maçta hep görülmüş olması güçlü bir işaret değildir.',
    ],
  },
  {
    title: 'AI güven düzeyi',
    paragraphs: [
      'Bazı kartlarda “AI güven düzeyi (2.5 Üst)” gibi bir satır görünür: üç yapay zekânın (ChatGPT, Gemini, Claude) o maçta YALNIZCA o kategorideki analizi ne kadar güvenilir bulduğudur: Güçlü, Orta ya da Zayıf. Parantez içindeki ad kararın hangi kategoriye ait olduğunu söyler; aynı maçın başka bir kategorideki kartı için geçerli değildir.',
      'Sonundaki “3/3 · Orta” ya da “2/3 · Güçlü”, üçünden kaçının aynı seviyeyi verdiğini gösterir; seviyeler birbirine karıştırılmaz.',
      'Satır her kartta çıkmaz. Yalnızca 2.5 Üst, İlk Yarı 0.5 Üst, KG Var ve 2.5 Üst & KG Var listelerinde, üçü de o kategori için maç başlamadan değerlendirme yaptıysa ve çoğunluk Orta ya da Güçlü dediyse görünür. Diğer listelerin kartlarında hiç yer almaz. Satırın olmaması tek başına olumsuz bir işaret değildir; değerlendirme yapılmamış da olabilir.',
      'Bu da bir görüş özetidir, sonucun garantisi değildir.',
    ],
  },
  {
    title: 'Çelişki rozetleri',
    paragraphs: [
      '“Model çelişkisi”: geçmişteki sıklık ile modelin hesabı arasında büyük fark var.',
      '“Hesaplar çelişiyor” (Taraf & Gol): aynı sonuç için yapılan iki ayrı hesap birbirinden belirgin biçimde ayrılıyor.',
      'İkisi de “temkinli oku” demektir; hangi hesabın doğru olduğunu söylemez.',
    ],
  },
  {
    title: 'Lig sırası ve oynanan maç',
    paragraphs: [
      'Kartın altındaki “Ev” ve “Dep” satırları takımın lig tablosundaki sırasını ve oynadığı maç sayısını gösterir. Tablo elle güncellenir; satır yalnızca maçtan önceki tablo doğrulandıysa görünür. “⚠ tablo eski” yazıyorsa bilgi güncel olmayabilir. Tablosu girilmemiş ya da güncel olduğu doğrulanamayan liglerde bu satır görünmez.',
      '“Son 5 maç” satırı takımın son beş maçıdır (G galibiyet, B beraberlik, M mağlubiyet; en sağdaki en yeni); “Sezon golü” (attığı–yediği) ve “Gol yemediği maç” ise ligde şimdiye kadar oynanan tüm maçlara aittir.',
    ],
  },
  {
    title: 'Aynı maçın diğer analizleri',
    paragraphs: [
      'Aynı maç başka listelerde de yer alıyorsa kartın altında küçük harflerle gösterilir. Yanında “(hesaplanan)” yazanlar geçmişte kaç kez görüldüğüne değil, bir hesaba dayanır (büyük yüzdedeki “Hesaplanan tahmin” ile aynı anlamda); diğerleri geçmiş maçlardaki görülme sıklığıdır.',
    ],
  },
  {
    title: 'Hiçbiri garanti değildir',
    paragraphs: ['Buradaki hiçbir yüzde, yıldız ya da rozet sonucun garantisi değildir. Bu bir istatistik taramasıdır; bahis tavsiyesi değildir. 18+'],
  },
]
