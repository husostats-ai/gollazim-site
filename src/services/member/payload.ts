import { CATEGORIES, getCategory, MAX_MATCHES_PER_CATEGORY, type CategoryId } from '../../config/categories'
import { onlyMainCategories } from '../../config/mainCategories'
import type { MemberTexts } from '../../config/memberTexts'
import type { LeagueTable, LeagueTableSnapshot, Match, MatchResult, MatchStatus, Pick, PickOutcome, SharedPick, TeamAlias, Thresholds } from '../../types'
import { formatScore } from '../../utils/score'
import { analyzeDay, withSampleFloors } from '../analysis/engine'
import { highlightOutcome } from '../highlights/highlights'
import type { Prediction, ReliabilityLevel } from '../analysis/types'
import { matchForms, verifiedSampleFloor, verifiedTableRows, type TeamForm, type VerifiedTableRow } from '../league/standing'
import { resultDetail } from '../stats/categoryResult'
import { buildHt05NoteStats } from '../stats/ht05NoteStats'
import { buildMainStats } from '../stats/mainStats'
import { buildStarStats } from '../stats/starStats'
import { buildStats, decidedBuckets, type Bucket, type Tally } from '../stats/statsEngine'
import { categoryRealizedRates } from '../stats/categoryRealized'
import type { RealizedRates } from '../../config/realized'
import { toAppDateTime } from '../../utils/date'
import { sharedPicksOnly } from '../story/shared'
import { dayStatLines, type StatLineInput } from '../statLines/statLines'
import { assertMemberPayload, MEMBER_STREAK_LIMITS } from './schema'

// Üye sayfasına giden yayın paketi. İZİNLİ ALAN LİSTESİDİR: paket, kayıt nesnelerinden
// (Match, Prediction, Pick…) kopyalanmaz; her alan aşağıda adıyla, tek tek yazılarak
// SIFIRDAN kurulur. Bu dosyada nesne yayma (`...match`, `...prediction`) kullanılmaz.
//
// Pakete GİRMEZ: ham CSV (Match.stats), FootyStats kolonları ve bağlantıları, oranlar,
// piyasa çelişkisi ve "oran yok" notu (yalnızca marjı çıkarılmış piyasa yüzdesi tam sayı olarak girer: mkt), xG, gol/korner/kart ortalamaları, "Kaynak" satırı,
// rozet ipucu metinleri, "xG zayıf" ve "model piyasadan sapıyor" rozetleri, eşikler ve diğer ayarlar,
// yapay zekâ kararlarının gerekçesi, riski, skor tahmini ve kayıt zamanı (yalnızca koşulu sağlayan maçın
// karar seviyeleri girer), skor olasılıkları, paylaşım kayıtları, kalibrasyon tabloları; takım verisinden maç başı
// şut, "Takım golü bilgisi", takım verisi v2 alanları (teamExtras.stats), ham API alanları ve bağlantılar (yalnızca
// izinli kalıptaki takım görseli adresi, logo ayarı açıkken girer).
//
// Yeni bir alan eklemek: buradaki tipe ve kurucuya, schema.ts'teki denetime ve
// sızıntı testindeki izinli anahtar listesine birlikte eklenir; biri eksikse test kırılır.

/**
 * Paket sürümü. 2: her önerinin yanında aynı maçın diğer listelerdeki önerileri (others) var.
 * 3: istatistiklerde ana kategorilerin toplu başarısı (main) var.
 * 4: her günde "günün öne çıkanları" seçimleri (highlights) var.
 * 5: önerilerde tahmini maç sayısı (sample) bulunabilir.
 * 6: maçlarda "AI öneri güveni" satırı (ai) bulunabilir (maç geneli; artık üretilmez).
 * 7: "AI öneri güveni" satırı önerinin kendisindedir (kategori bazlı); maçta bulunmaz.
 * 8: "seri takibi" (streak) var: aktif serinin adımları, geçmiş seriler ve sayılar.
 * 9: maçlarda lig tablosundan form, gol ve "gol yemediği maç" (homeForm, awayForm) bulunabilir;
 *    alanlar yalnızca doluyken yazılır.
 * 10: istatistiklerde "İY 0.5 ÜST tutmadığında 2. yarı" sayımı (htScoreless) var: yalnızca iki sayı.
 * 11: oranı olan listelerdeki önerilerde marjı çıkarılmış piyasa yüzdesi (mkt) bulunabilir; yalnızca
 *    değer varken yazılır.
 * 12: seri adımı "withdrawn" (geri çekildi) durumunda olabilir: yayınlanmış adım maç başlamadan
 *    seriden çıkarıldı.
 * 13: maçlarda admin'in "Not"u (note: düz metin ve/veya tek görsel) bulunabilir; yalnızca "Üyelere göster"
 *    açık notta ve yalnızca pakete giren maçta yazılır.
 * 14: istatistiklerde eski "İY 0.5 ÜST tutmadığında 2. yarı" sayımı (htScoreless) yok; yerine yalnızca İY 0.5 ÜST
 *    (*) notunu sağlayan maçların sayımı (ht05Note: iki sayı) var.
 * 15: seri adımında ve biten serinin son maçında skor (score: "İY 1-0 · MS 3-1", kartlardaki biçim) var;
 *    yalnızca sonuçlanan (tuttu / tutmadı) adımda dolu, diğerlerinde null.
 * 16: paketin en üstünde kategori başlıklarının "gerçekleşen oran" satırı (realized): yayın anında
 *    hesaplanır (services/stats/categoryRealized); hiç sonuçlanmış kayıt yoksa null.
 * 17: maçlarda takım verisi (team): admin kartında gösterilen türetilmiş değerler (logo, 2.5 ÜST/ALT ve kalesini
 *    kapattığı maç listeleri, ilk 30 dk gol payı, en çok gol atan 2 oyuncu, son maçlarda kadroda olmayanlar, H2H özeti,
 *    veri günü). Her maçta yazılır (boş olabilir); alt alanlar yalnızca doluyken. Üye sitesi bu alanın içindeki
 *    bilinmeyen anahtarları yok sayar ve bozuk takım bölümünü göstermez (readMemberPayload); admin tarafı katıdır.
 *    Takım bölümüne yeni alt alan eklemek paket sürümünü artırmayı GEREKTİRMEZ: eski (17+) üye sitesi onu yok sayar.
 * 18: takım bölümünde en çok asist yapanlar (assists).
 * 19: günlerde "öne çıkan veriler" (statLines): admin'in ÖNE ÇIKAN VERİLER satırları, YALNIZCA o günün pakete giren
 *    (listelenen) maçları için; hazır metin + ayrı karşılaştırma parçası. Admin'deki "Üyeye öne çıkan veriler gönder"
 *    kapalıysa anahtar hiç yazılmaz (üye sitesi sekmeyi göstermez).
 * 20: öne çıkan verilerde günlük 12 satır sınırı yok: listelenen maçların bütün satırları girer (maç başına yine en çok 3).
 *    Alanlar sürüm 19 ile aynıdır; sürüm artışı, sürüm 19 üye sitesi 12'den çok satırı reddedip paketi açamadığı içindir.
 * Sürüm 1 (others alanı olmayan), sürüm 2 (main alanı olmayan), sürüm 3 (highlights alanı olmayan),
 * sürüm 4 (sample alanı olmayan), sürüm 5 (ai alanı olmayan), sürüm 6 (ai alanı maçta olan) ve
 * sürüm 7 (streak alanı olmayan), sürüm 8 (form alanları olmayan), sürüm 9 (htScoreless alanı olmayan) ve
 * sürüm 10 (mkt alanı olmayan), sürüm 11 (withdrawn durumu olmayan), sürüm 12 (note alanı olmayan) ve
 * sürüm 13 (htScoreless alanı olan; üye sayfası bu alanı artık göstermez) ve sürüm 14 (seri skoru olmayan; skorsuz
 * gösterilir) ve sürüm 15 (realized alanı olmayan; satır gösterilmez) ve sürüm 16 (team alanı olmayan; kart eski
 * sıra/form bloğunu gösterir) paketler üye sayfasında hâlâ açılır;
 * sürüm 6'daki maç geneli satır gösterilmez.
 */
export const MEMBER_PAYLOAD_VERSION = 20

/** Günlük dökümde pakete giren en fazla gün sayısı (en yeniler) */
export const MEMBER_DAILY_LIMIT = 90

export interface MemberTally {
  won: number
  lost: number
  void: number
  pending: number
  decided: number
  total: number
  /** Yüzde, bir ondalık; sonuçlanmış öneri yoksa null */
  rate: number | null
  lowSample: boolean
}

export interface MemberBucket {
  key: string
  tally: MemberTally
}

export interface MemberMainStats {
  /** Kapsanan kategoriler, sabit listedeki sırayla */
  categories: CategoryId[]
  overall: MemberTally
  matches: { total: number; decided: number }
}

/** İstatistik sayfasının önceden hesaplanmış değerleri (bir kapsam için) */
export interface MemberStats {
  /**
   * Ana kategorilerin (admin tarafındaki sabit liste) toplu başarısı; en üstteki kart bunu gösterir.
   * Sürüm 1 ve 2 paketlerde bu alan yoktur.
   */
  main?: MemberMainStats
  /**
   * Ana kategoriler (main ile aynı sayılar). Önceki paketlerde tüm kategorilerdi; biçim aynıdır,
   * yalnızca kapsam değişti. Tüm kategorileri yalnızca byCategory taşır.
   */
  overall: MemberTally
  matches: { total: number; decided: number }
  /** Tüm kategoriler: "Kategori bazlı başarı" */
  byCategory: MemberBucket[]
  /** Ana kategoriler; sonuçlanmış önerisi olmayan seviye yok */
  byReliability: MemberBucket[]
  /** Eskiden yeniye, en fazla MEMBER_DAILY_LIMIT gün */
  daily: MemberBucket[]
  weekly: MemberBucket[]
  monthly: MemberBucket[]
  stars: {
    /** 5 yıldızdan 1 yıldıza */
    byStars: MemberBucket[]
    byCategory: { key: string; byStars: MemberTally[] }[]
    recomputed: number
    missing: number
  }
  /**
   * YALNIZCA sürüm 10-13: "İY 0.5 ÜST tutmadığında 2. yarı" (İY 0.5 ÜST listesindeki tüm maçlar). Üye sayfası artık
   * göstermez; eski paketlerin şemaya uyması için tip durur. n, MEMBER_HT_SCORELESS.min'den azsa over null'dır.
   */
  htScoreless?: MemberHtScoreless
  /**
   * Sürüm 14: İY 0.5 ÜST (*) notunu sağlayan maçlardan (admin'deki buildHt05NoteStats(...).star) ilk yarısı 0-0
   * bitenler (n) ve bunlardan 2. yarıda en az 2 gol olanlar (over). over her zaman sayıdır; az maçta yüzde gösterilmez.
   */
  ht05Note?: MemberHt05Note
}

export interface MemberHtScoreless {
  n: number
  over: number | null
}

export interface MemberHt05Note {
  n: number
  over: number
}

/** Yapıştırılan lig tablosundan: "N. sıra · M maç" */
export interface MemberStanding {
  rank: number
  played: number
  /**
   * Tablo "güncel değil". Sıra satırı yalnızca maçtan önceki görüntüde doğrulandıysa yazılır; 7 günden eski görüntü
   * (old-snapshot) zaten yazılmadığı için üretilen pakette hep false'tur. Alan sürüm 13 şeması için durur.
   */
  stale: boolean
}

/**
 * Lig tablosundan, maçtan önceki son görüntüden: son maçlar, attığı–yediği gol, gol yemediği
 * maçların yüzdesi. Tablonun başka hiçbir sütunu pakete girmez. Tablo doğrulanamıyorsa
 * (eski olabilir, karşılaştırılamıyor, maçtan çok önce yapıştırılmış) alan pakete hiç yazılmaz.
 */
export interface MemberForm {
  /** "WWDDL": soldan sağa eskiden yeniye; yoksa null */
  last: string | null
  gf: number
  ga: number
  /** 0-100; yoksa null */
  cs: number | null
}

/**
 * Çelişki türü. model: hazır yüzde ile gol modeli çelişiyor (ana gol kategorileri).
 * hesap: iki ayrı hesap birbiriyle çelişiyor (Taraf & Gol).
 */
export type MemberConflict = 'model' | 'hesap'

export interface MemberMatch {
  home: string
  away: string
  league: string | null
  /** HH:mm, Türkiye saati */
  time: string | null
  /** Skor girilmediyse null */
  status: MatchStatus | null
  /** "İY 1-0 · MS 3-1"; skor girilmediyse null */
  score: string | null
  homeStanding: MemberStanding | null
  awayStanding: MemberStanding | null
  /** Yalnızca sürüm 9 ve yalnızca doluyken; satır yoksa anahtar da yoktur */
  homeForm?: MemberForm
  awayForm?: MemberForm
  /**
   * YALNIZCA SÜRÜM 6 paketlerde: maçın tüm önerilerini birlikte kapsayan eski "AI öneri güveni"
   * satırı. Artık üretilmez ve üye sayfasında gösterilmez; kategori bazlı satır önerinin
   * kendisindedir (MemberItem.ai).
   */
  ai?: MemberAi
  /** Sürüm 13: admin'in "Not"u; yalnızca üyelere gösterilecek not varken yazılır */
  note?: MemberNote
  /** Sürüm 17: takım verisi (her maçta; içi boş olabilir). Sürüm 1-16 paketlerde anahtar yoktur. */
  team?: MemberTeam
}

/** Takım listesi satırı: O maçın kaçında (hits), oynanan (played), listedeki yüzde */
export interface MemberTeamRate {
  hits: number
  played: number
  percent: number
}

/** Sezon golünün ilk 30 dakikaya düşen payı: goals / total gol, yüzde */
export interface MemberTeamShare {
  goals: number
  total: number
  percent: number
}

/** En çok gol atan oyuncu: ad, sezon golü, maç */
/** Sürüm 18: en çok asist yapan oyuncu */
export interface MemberTeamAssist {
  name: string
  assists: number
}

export interface MemberTeamScorer {
  name: string
  goals: number
  apps: number
}

/** Son lig maçlarında kadroda olmayan oyuncu: ad ve SON OYNADIĞI maçın günü (YYYY-MM-DD, Türkiye saati); yoksa null */
export interface MemberTeamAbsent {
  name: string
  last: string | null
}

/** Bir takımın kart değerleri; her alan yalnızca doluyken yazılır */
export interface MemberTeamSide {
  /** Takım görseli adresi; yalnızca Admin'deki logo ayarı açıkken ve izinli adres kalıbındaysa */
  logo?: string
  /** 2.5 ÜST biten maç (ALT = played − hits) */
  over25?: MemberTeamRate
  /** Kalesini gole kapattığı maç */
  cleanSheet?: MemberTeamRate
  /** İlk 30 dk attığı golün payı */
  first30For?: MemberTeamShare
  /** İlk 30 dk yediği golün payı */
  first30Against?: MemberTeamShare
  /** En çok gol atanlar, en fazla 2 */
  scorers?: MemberTeamScorer[]
  /** Sürüm 18: en çok asist yapanlar (en az 2 asist, en fazla 2); yalnızca ad ve asist sayısı */
  assists?: MemberTeamAssist[]
  /** Son maçlarda kadroda yok (veriye göre); doğrulanmış sakatlık ya da ceza değildir */
  absent?: MemberTeamAbsent[]
}

/** H2H: son N karşılaşma (3-10, son 8 yıl), takım adlarıyla galibiyet / beraberlik, yıl aralığı */
export interface MemberTeamH2h {
  n: number
  homeWins: number
  draws: number
  awayWins: number
  /** İlk ve son karşılaşmanın yılı */
  from: number
  to: number
}

/**
 * Sürüm 17: maç kartının takım verisi. YALNIZCA admin kartında zaten gösterilen türetilmiş değerler: maç başı şut,
 * "Takım golü bilgisi", takım verisi v2 alanları, ham API alanları, kimlikler ve kaynak adları GİRMEZ.
 * asOf: takım verisinin (API, maç öncesi) günü, YYYY-MM-DD; yoksa yazılmaz.
 */
export interface MemberTeam {
  home?: MemberTeamSide
  away?: MemberTeamSide
  h2h?: MemberTeamH2h
  asOf?: string
}

/**
 * Maç kartındaki "Not": admin'in elle yazdığı düz metin ve/veya tek görsel (en az biri). Üye sayfasında düz
 * metin olarak çizilir. Notun "üyelere göster" işareti, kayıt kimliği ve değişiklik anı pakete GİRMEZ.
 */
export interface MemberNote {
  text?: string
  image?: { src: string; w: number; h: number }
}

export type MemberAiProvider = 'chatgpt' | 'gemini' | 'claude'

/** Bir yapay zekânın kararı: yalnızca kim ve hangi seviye. Gerekçe, risk ve skor tahmini pakete GİRMEZ. */
export interface MemberAiVote {
  who: MemberAiProvider
  level: 'strong' | 'medium' | 'weak'
}

export interface MemberAi {
  /** Üç yapay zekâ, sabit sırayla */
  votes: MemberAiVote[]
  /** Çoğunluk kararını veren yapay zekâ sayısı (2 ya da 3) */
  count: number
  /** Çoğunluk kararının seviyesi */
  level: 'strong' | 'medium'
}

/** Aynı maçın, yayınlanan başka bir listedeki önerisi */
export interface MemberOther {
  categoryId: CategoryId
  /** O listedeki yüzdesi (0-100) */
  percent: number
  /** O listedeki güvenilirlik seviyesi */
  reliability: ReliabilityLevel
}

export interface MemberItem {
  /** Günün matches dizisindeki sıra numarası */
  match: number
  /** Hazır yüzde (0-100) */
  percent: number
  /** İkinci hesabın (model) yüzdesi; yoksa null */
  model: number | null
  /** Çelişki rozeti; çelişki yoksa null */
  conflict: MemberConflict | null
  /** 1-5 */
  stars: number
  reliability: ReliabilityLevel
  /**
   * Yüzdenin dayandığı tahmini maç sayısı (alt sınır: ev sahibinin iç saha + deplasmanın dış saha
   * maçları). Yalnızca sayı çıkarılabildiyse vardır (seviye Az / Orta / Çok iken); çıkarılamadıysa
   * alan hiç yazılmaz. Sürüm 1-4 paketlerde bu alan yoktur.
   */
  sample?: number
  /**
   * "AI öneri güveni" satırı: yapay zekâların BU ÖNERİYE (maçın bu kategorisine) verdiği kararlar.
   * Yalnızca karar istenen dört listede ve yalnızca üç yapay zekânın da o kategori için maç
   * başlamadan karar verdiği, hiçbirinin "Eleme" demediği ve çoğunluğun Orta ya da Güçlü olduğu
   * öneride vardır; diğerlerinde alan hiç yazılmaz. Sürüm 1-6 paketlerde bu alan yoktur.
   */
  ai?: MemberAi
  /**
   * Marjı çıkarılmış piyasa yüzdesi (0-100, tam sayı). Yalnızca oranı olan listelerde ve iki yönlü oranın
   * ikisi de varken yazılır; yoksa alan hiç bulunmaz. Oranın kendisi, çelişki bilgisi ve "oran yok" notu
   * pakete girmez. Yalnızca gösterilir: sıralamayı ve yıldızı etkilemez. Sürüm 1-10 paketlerde bu alan yoktur.
   */
  mkt?: number
  /** Dondurulmuş önerinin sonucu; skor girilmediyse null */
  outcome: PickOutcome | null
  /** Sonucun kategoriye özgü ayrıntısı ("İY 1-0", "Korner 11"); yoksa null */
  detail: string | null
  /**
   * Aynı maçın bu paketteki diğer listelerde yer alan önerileri, kategori kayıt defterindeki
   * sırayla; yoksa boş dizi. Yalnızca pakette zaten bulunan önerilerden türetilir.
   * Sürüm 1 paketlerde bu alan yoktur.
   */
  others?: MemberOther[]
}

export interface MemberList {
  categoryId: CategoryId
  /** Listedeki sırayla (yüzdeye göre), en fazla 15 */
  items: MemberItem[]
}

/**
 * "Günün öne çıkanları" seçimi. Yalnızca maçın kimliği, kategori ve sonuç: yüzde, güvenilirlik,
 * eklenme zamanı ve kayıt kimlikleri pakete GİRMEZ.
 */
export interface MemberHighlight {
  home: string
  away: string
  league: string | null
  /** HH:mm, Türkiye saati */
  time: string
  categoryId: CategoryId
  /** Skor girilmediyse null */
  status: MatchStatus | null
  /** "İY 1-0 · MS 3-1"; skor girilmediyse null */
  score: string | null
  /** Skor girilmediyse 'pending' */
  outcome: PickOutcome
}

/**
 * Sürüm 19: "öne çıkan veriler" satırı. text: satırın ilk " · " ayracına kadarki hazır metni; cmp: varsa ayracın
 * sonrası (karşılaştırma, ör. "lig ort. %26"). Metin admin'de üretilir; üye sitesi hesap yapmaz, olduğu gibi gösterir.
 */
export interface MemberStatLine {
  text: string
  cmp?: string
}

/** Sürüm 19: bir maçın öne çıkan veri satırları; match, günün matches dizisindeki sıra */
export interface MemberStatMatch {
  match: number
  lines: MemberStatLine[]
}

export interface MemberDay {
  /** YYYY-MM-DD */
  date: string
  matches: MemberMatch[]
  /** Kategori kayıt defterindeki sırayla, her kategori için bir liste (boş olabilir) */
  lists: MemberList[]
  /** O günün öne çıkan seçimleri, saat sırasıyla (boş olabilir). Sürüm 1-3 paketlerde bu alan yoktur. */
  highlights?: MemberHighlight[]
  /**
   * Sürüm 19: öne çıkan veriler, maç saatine göre (boş olabilir). Yalnızca admin'de gönderme açıkken yazılır;
   * sürüm 1-18 paketlerde ve gönderme kapalıyken anahtar yoktur.
   */
  statLines?: MemberStatMatch[]
}

/**
 * Seri takibindeki adımın durumu. unplayed: maç oynanmadı; void: değerlendirilemedi; withdrawn: maç
 * başlamadan geri çekildi (sürüm 12). Üçü de seriden kaldırılmış adımdır: seriyi ne ilerletir ne
 * bozar, numara almaz ve bekleyen adım sayılmaz.
 */
export type MemberStreakState = 'won' | 'lost' | 'pending' | 'unplayed' | 'void' | 'withdrawn'

/**
 * "Seri takibi" adımı. Yalnızca maçın adı, ligi, günü ve saati, kategori, durum, adım numarası ve (sürüm 15)
 * skoru: yüzde, geçmiş veri seviyesi, yapay zekâ kararı, kayıt kimlikleri ve eklenme zamanı pakete GİRMEZ.
 */
export interface MemberStreakStep {
  /** YYYY-MM-DD */
  date: string
  home: string
  away: string
  league: string | null
  /** HH:mm, Türkiye saati */
  time: string
  categoryId: CategoryId
  /** Aktif seride 'lost' bulunmaz: tutmayan adım seriyi bitirir ve geçmiş serilere geçer */
  state: MemberStreakState
  /** Serideki adım numarası; seriden kaldırılan adımda null */
  step: number | null
  /**
   * Sürüm 15: "İY 1-0 · MS 3-1" (kartlardaki biçim); yalnızca sonuçlanan adımda ve skor girilmişse dolu, yoksa null.
   * Sürüm 8-14 paketlerde anahtar yoktur.
   */
  score?: string | null
}

/** Biten seri: uzunluğu (tutan adım sayısı), bittiği gün ve seriyi bitiren maç */
export interface MemberStreakRun {
  length: number
  /** YYYY-MM-DD */
  ended: string
  /** score: adımdaki gibi (sürüm 15); eski paketlerde anahtar yoktur */
  last: { home: string; away: string; league: string | null; categoryId: CategoryId; score?: string | null }
  /** Yalnızca elle bitirilen seriler için; kayıpla bitenlerde ve eski paketlerde bulunmaz */
  manuallyClosed?: boolean
}

export interface MemberStreakTotals {
  longest: number
  current: number
  /** Biten seri sayısı */
  count: number
  /** Biten serilerde seri başına tutan adım (bir ondalık); biten seri yoksa null */
  mean: number | null
  won: number
  lost: number
  lowSample: boolean
}

/** "Seri takibi". Güne bağlı değildir: paketin en üstündedir, günlük dökümün gün sınırı burada geçerli değildir. */
export interface MemberStreak {
  /** active: aktif seride en az bir sayılan adım var */
  status: 'active' | 'idle'
  /** Aktif serinin adımları, sırayla (boş olabilir) */
  steps: MemberStreakStep[]
  /** Biten seriler, yeniden eskiye (en yeniler) */
  past: MemberStreakRun[]
  totals: MemberStreakTotals
}

/**
 * Kategori başlıklarının "gerçekleşen oran" satırı (sürüm 16): yayın anında, admin ekranıyla aynı fonksiyonla
 * (categoryRealizedRates) tüm dondurulmuş önerilerden hesaplanır. Yalnızca gün aralığı ve kategori başına yüzde
 * ile kayıt sayısı girer; kayıtların kendisi, maçlar ve kimlikler girmez. n < REALIZED_MIN_N ise rate null'dır.
 */
export type MemberRealized = RealizedRates

export interface MemberPayload {
  v: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | typeof MEMBER_PAYLOAD_VERSION
  /** Yayın numarası */
  n: number
  /** Yayın anı (ISO) */
  publishedAt: string
  texts: { disclaimer: string; account: string }
  /** Seçilen gün ilk sırada */
  days: MemberDay[]
  /** İstatistik sayfasının değerleri: tüm öneriler ve yalnızca paylaşılanlar */
  statistics: { all: MemberStats; shared: MemberStats }
  /** Seri takibi. Sürüm 1-7 paketlerde bu alan yoktur. */
  streak?: MemberStreak
  /** Sürüm 16: kategori başlıklarındaki gerçekleşen oran; hiç sonuçlanmış kayıt yoksa null. Sürüm 1-15 paketlerde anahtar yoktur. */
  realized?: MemberRealized | null
}

/**
 * Seri takibinin paket kurucusuna verilen hâli. Çağıran taraf adım kayıtlarını buna indirger:
 * kayıt kimlikleri, eklenme ve yayın zamanları kurucuya hiç ulaşmaz.
 */
export type MemberStreakInput = MemberStreak

/**
 * Öne çıkan seçimin paket kurucusuna verilen hâli. Kayıttaki yüzde, güvenilirlik ve eklenme
 * zamanı bu tipte YOKTUR: çağıran taraf kaydı buna indirger, o alanlar kurucuya hiç ulaşmaz.
 */
export interface MemberHighlightInput {
  matchId: string
  categoryId: CategoryId
  // Eklenme anındaki görünüm; maç verisi silinmişse bunlar kullanılır.
  home: string
  away: string
  time: string
  league: string | null
}

/**
 * "AI öneri güveni" satırının paket kurucusuna verilen hâli: maç, kategori ve satırın kendisi. Hangi
 * önerinin satırının gideceğine çağıran taraf karar verir (services/ai/memberShare); kararların gerekçesi,
 * riski, skor tahmini ve kayıt zamanı bu tipte YOKTUR, kurucuya hiç ulaşmaz.
 */
export interface MemberAiInput {
  matchId: string
  categoryId: CategoryId
  ai: MemberAi
}

/**
 * Notun paket kurucusuna verilen hâli: yalnızca üyelere gösterilecek notlar (publish açık) ve yalnızca
 * metin ile görsel. Çağıran taraf kaydı buna indirger (services/notes/matchNote: memberNoteInputs);
 * "üyelere göster" işareti ve değişiklik anı kurucuya hiç ulaşmaz.
 */
export interface MemberNoteInput {
  matchId: string
  text?: string
  image?: { dataUrl: string; w: number; h: number }
}

export interface SentAiKey {
  matchId: string
  categoryId: CategoryId
}

export interface MemberDayInput {
  date: string
  /** Günün tüm maçları */
  matches: Match[]
  /** Bu maçların (ve öne çıkan seçimlerin maçlarının) girilmiş skorları */
  results: MatchResult[]
  /** O günün öne çıkan seçimleri; verilmezse yok sayılır */
  highlights?: MemberHighlightInput[]
  /** Üyeye gidecek "AI öneri güveni" satırları; verilmezse yok sayılır. Pakette karşılığı (o listede o maç) olmayan girmez. */
  ai?: MemberAiInput[]
  /** Üyelere gösterilecek notlar; verilmezse yok sayılır. Yalnızca pakete giren (listelerde geçen) maçın notu girer. */
  notes?: MemberNoteInput[]
  /**
   * Maçların takım verisi (services/teamData/memberTeam: memberTeamInputs); verilmezse maçta boş takım bölümü yazılır.
   * Yalnızca pakete giren maçınki girer; kurucu alanları yine tek tek kopyalar.
   */
  teams?: MemberTeamInput[]
  /**
   * Sürüm 19: günün tüm maçları için ÖNE ÇIKAN VERİLER girdisi (services/statLines/inputs: statLineInputsOf). Kurucu
   * yalnızca pakete giren (listelenen) maçlarınkini kullanır ve yalnızca üretilen satır METNİNİ yazar. Verilmezse
   * (gönderme kapalı) günde anahtar yoktur.
   */
  statLines?: StatLineInput[]
}

/** Takım verisinin paket kurucusuna verilen hâli: maç kimliği (pakete girmez) ve kart değerleri */
export interface MemberTeamInput {
  matchId: string
  team: MemberTeam
}

export interface MemberPayloadInput {
  n: number
  publishedAt: string
  texts: MemberTexts
  thresholds: Thresholds
  marketConflictLimit: number
  /** Yayınlanacak günler; seçilen gün ilk sırada */
  days: MemberDayInput[]
  /** Pakete girmez: sıra satırı da form satırı gibi yapıştırma geçmişinden (leagueTableSnapshots) okunur */
  leagueTables: LeagueTable[]
  /** Lig tablosu yapıştırma geçmişi (sıra ve form satırları için); verilmezse ikisi de yazılmaz */
  leagueTableSnapshots?: LeagueTableSnapshot[]
  teamAliases: TeamAlias[]
  /** Tüm dondurulmuş öneriler (sonuçlar ve istatistik için) */
  picks: Pick[]
  /**
   * İY 0.5 ÜST önerilerinin maçlarının girilmiş skorları (günü pakette olmayanlar dahil). Yalnızca
   * "İY 0.5 ÜST tutmadığında 2. yarı" sayımında kullanılır, pakete girmez. Verilmezse günlerin skorları kullanılır.
   */
  results?: MatchResult[]
  shared: SharedPick[]
  /** Seri takibi; verilmezse boş seri yazılır */
  streak?: MemberStreakInput
}

const tallyOf = (t: Tally): MemberTally => ({
  won: t.won,
  lost: t.lost,
  void: t.void,
  pending: t.pending,
  decided: t.decided,
  total: t.total,
  rate: t.rate,
  lowSample: t.lowSample,
})

const bucketsOf = (buckets: Bucket[]): MemberBucket[] => buckets.map((b) => ({ key: b.key, tally: tallyOf(b.tally) }))

/**
 * Kapsamdaki önerilerden istatistik sayfasının değerleri; kalibrasyon dökümleri alınmaz. "Kategori bazlı
 * başarı" tüm kategorileri, diğer bütün değerler yalnızca ana kategorileri (config/mainCategories) sayar.
 */
function statsOf(picks: Pick[], allPicks: Pick[], results: MatchResult[]): MemberStats {
  const byCategory = buildStats(picks).byCategory
  const stats = buildStats(onlyMainCategories(picks))
  const stars = buildStarStats(onlyMainCategories(picks))
  const main = buildMainStats(picks)
  // (*) koşulu maçın TÜM dondurulmuş önerilerinden; sayım kapsamdaki (Tümü / Paylaşılan) İY 0.5 ÜST önerilerinden.
  const note = buildHt05NoteStats(picks, allPicks, results).star
  return {
    main: {
      categories: main.categories.map((id) => id),
      overall: tallyOf(main.overall),
      matches: { total: main.matches.total, decided: main.matches.decided },
    },
    overall: tallyOf(stats.overall),
    matches: { total: stats.matches.total, decided: stats.matches.decided },
    byCategory: bucketsOf(byCategory),
    byReliability: bucketsOf(decidedBuckets(stats.byReliability)),
    daily: bucketsOf(stats.daily.slice(-MEMBER_DAILY_LIMIT)),
    weekly: bucketsOf(stats.weekly),
    monthly: bucketsOf(stats.monthly),
    stars: {
      byStars: bucketsOf(stars.byStars),
      byCategory: stars.byCategory.map((c) => ({ key: c.key, byStars: c.byStars.map(tallyOf) })),
      recomputed: stars.recomputed,
      missing: stars.missing,
    },
    ht05Note: { n: note.scoreless, over: note.over },
  }
}

/** Yalnızca doğrulanmış satır (formOf ile aynı kural: maçtan önceki görüntü + dört engel); sıra ve oynanan maç */
const standingOf = (verified: VerifiedTableRow | null): MemberStanding | null =>
  verified && verified.blocked === null ? { rank: verified.row.rank, played: verified.row.played, stale: false } : null
/** Yalnızca doğrulanmış satır ve yalnızca dört alan pakete girer */
const formOf = (form: TeamForm | null): MemberForm | null => (form && form.blocked === null ? { last: form.last5, gf: form.goalsFor, ga: form.goalsAgainst, cs: form.cs } : null)

const rateOf = (r: MemberTeamRate): MemberTeamRate => ({ hits: r.hits, played: r.played, percent: r.percent })
const shareOf = (s: MemberTeamShare): MemberTeamShare => ({ goals: s.goals, total: s.total, percent: s.percent })

/** Bir takımın değerleri: izinli alanlar tek tek, yalnızca doluyken */
function teamSideOf(input: MemberTeamSide | undefined): MemberTeamSide | undefined {
  if (!input) return undefined
  const side: MemberTeamSide = {}
  if (input.logo !== undefined) side.logo = input.logo
  if (input.over25) side.over25 = rateOf(input.over25)
  if (input.cleanSheet) side.cleanSheet = rateOf(input.cleanSheet)
  if (input.first30For) side.first30For = shareOf(input.first30For)
  if (input.first30Against) side.first30Against = shareOf(input.first30Against)
  if (input.scorers && input.scorers.length > 0) side.scorers = input.scorers.map((p) => ({ name: p.name, goals: p.goals, apps: p.apps }))
  if (input.assists && input.assists.length > 0) side.assists = input.assists.map((p) => ({ name: p.name, assists: p.assists }))
  if (input.absent && input.absent.length > 0) side.absent = input.absent.map((p) => ({ name: p.name, last: p.last }))
  return Object.keys(side).length > 0 ? side : undefined
}

/** Maçın takım bölümü (sürüm 17): izinli alanlar tek tek; veri yoksa boş nesne */
function teamOf(input: MemberTeam | undefined): MemberTeam {
  const team: MemberTeam = {}
  const home = teamSideOf(input?.home)
  const away = teamSideOf(input?.away)
  if (home) team.home = home
  if (away) team.away = away
  const h = input?.h2h
  if (h) team.h2h = { n: h.n, homeWins: h.homeWins, draws: h.draws, awayWins: h.awayWins, from: h.from, to: h.to }
  if (input?.asOf !== undefined) team.asOf = input.asOf
  return team
}

/** Taraf & Gol listelerinde çelişki iki hesabın, diğerlerinde hazır yüzde ile modelin çelişkisidir */
export const conflictKindOf = (categoryId: CategoryId): MemberConflict => (getCategory(categoryId).group === 'sidegoals' ? 'hesap' : 'model')

function dayOf(input: MemberPayloadInput, day: MemberDayInput, sentAi: SentAiKey[]): MemberDay {
  // Admin ekranındaki listelerle aynı çağrı; sıra her zaman yüzdeye göredir.
  // Doğrulanmış lig tablosu varsa sayı tablo tabanının altına düşmez, seviye yeni sayıdan (kartla aynı kural).
  const analysis = withSampleFloors(analyzeDay(day.matches, input.thresholds, 'percent', input.marketConflictLimit), (m) =>
    verifiedSampleFloor(m, day.matches, input.leagueTableSnapshots ?? [], input.teamAliases),
  )
  const resultById = new Map(day.results.map((r) => [r.matchId, r]))
  const pickByKey = new Map(input.picks.filter((p) => p.date === day.date).map((p) => [`${p.matchId}|${p.categoryId}`, p]))

  const aiByKey = new Map((day.ai ?? []).map((row) => [`${row.matchId}|${row.categoryId}`, row.ai]))
  const noteById = new Map((day.notes ?? []).map((n) => [n.matchId, n]))
  const teamById = new Map((day.teams ?? []).map((t) => [t.matchId, t.team]))
  // Yalnızca listelerde geçen maçlar pakete girer; kimlik yerine dizideki sıra kullanılır.
  const indexById = new Map<string, number>()
  const matches: MemberMatch[] = []
  const indexOf = (match: Match): number => {
    const known = indexById.get(match.id)
    if (known !== undefined) return known
    const result = resultById.get(match.id)
    const tableRows = verifiedTableRows(match, day.matches, input.leagueTableSnapshots ?? [], input.teamAliases)
    const forms = matchForms(match, day.matches, input.leagueTableSnapshots ?? [], input.teamAliases)
    indexById.set(match.id, matches.length)
    const entry: MemberMatch = {
      home: match.home,
      away: match.away,
      league: match.league ?? null,
      time: match.time ?? null,
      status: result ? result.status : null,
      score: formatScore(result),
      homeStanding: standingOf(tableRows.home),
      awayStanding: standingOf(tableRows.away),
    }
    // Form satırı yalnızca doluyken yazılır: tablosu olmayan maçlar pakette yer tutmaz.
    const homeForm = formOf(forms.home)
    const awayForm = formOf(forms.away)
    if (homeForm) entry.homeForm = homeForm
    if (awayForm) entry.awayForm = awayForm
    // Takım verisi (sürüm 17) her maçta yazılır; alt alanlar yalnızca doluyken ve tek tek kopyalanır.
    entry.team = teamOf(teamById.get(match.id))
    // Not yalnızca doluyken yazılır; alanlar tek tek kopyalanır.
    const own = noteById.get(match.id)
    if (own && (own.text !== undefined || own.image !== undefined)) {
      const note: MemberNote = {}
      if (own.text !== undefined) note.text = own.text
      if (own.image !== undefined) note.image = { src: own.image.dataUrl, w: own.image.w, h: own.image.h }
      entry.note = note
    }
    matches.push(entry)
    return matches.length - 1
  }

  const itemOf = (prediction: Prediction): MemberItem => {
    const pick = pickByKey.get(`${prediction.match.id}|${prediction.categoryId}`)
    const detail = resultDetail(prediction.categoryId, resultById.get(prediction.match.id))
    const item: MemberItem = {
      match: indexOf(prediction.match),
      percent: prediction.percent,
      model: prediction.secondPercent ?? null,
      conflict: prediction.notes.some((note) => note.kind === 'conflict') ? conflictKindOf(prediction.categoryId) : null,
      stars: prediction.stars,
      reliability: prediction.reliability.level,
      outcome: pick ? pick.outcome : null,
      detail: detail === '' ? null : detail,
      // Aşağıda, tüm listeler kurulduktan sonra doldurulur.
      others: [],
    }
    // Tahmini maç sayısı yalnızca çıkarılabildiyse yazılır; yoksa alan hiç bulunmaz.
    if (prediction.reliability.sampleSize !== null) item.sample = prediction.reliability.sampleSize
    // Piyasa yüzdesi yalnızca değer varken yazılır (oranı olmayan maçta ve listede alan bulunmaz).
    if (prediction.market !== undefined && prediction.market.percent !== null) item.mkt = prediction.market.percent
    // "AI öneri güveni" satırı yalnızca çağıranın seçtiği öneride yazılır; alanlar tek tek kopyalanır.
    const row = aiByKey.get(`${prediction.match.id}|${prediction.categoryId}`)
    if (row) {
      item.ai = { votes: row.votes.map((vote) => ({ who: vote.who, level: vote.level })), count: row.count, level: row.level }
      sentAi.push({ matchId: prediction.match.id, categoryId: prediction.categoryId })
    }
    return item
  }

  const lists: MemberList[] = CATEGORIES.map((category) => ({
    categoryId: category.id,
    items: analysis[category.id].predictions.slice(0, MAX_MATCHES_PER_CATEGORY).map(itemOf),
  }))
  // Aynı maçın diğer listelerdeki önerileri: yalnızca yukarıda kurulan (pakete giren) öğelerden.
  for (const list of lists) {
    for (const item of list.items) {
      const others: MemberOther[] = []
      for (const other of lists) {
        if (other.categoryId === list.categoryId) continue
        const same = other.items.find((candidate) => candidate.match === item.match)
        if (same) others.push({ categoryId: other.categoryId, percent: same.percent, reliability: same.reliability })
      }
      item.others = others
    }
  }
  // Öne çıkanlar: listelerden bağımsızdır (maç artık listede olmayabilir, verisi silinmiş olabilir).
  const matchById = new Map(day.matches.map((m) => [m.id, m]))
  const highlights: MemberHighlight[] = (day.highlights ?? [])
    .map((selection): MemberHighlight => {
      const match = matchById.get(selection.matchId)
      const result = resultById.get(selection.matchId)
      return {
        home: match ? match.home : selection.home,
        away: match ? match.away : selection.away,
        league: (match ? match.league : selection.league) ?? null,
        time: match?.time ?? selection.time,
        categoryId: selection.categoryId,
        status: result ? result.status : null,
        score: formatScore(result),
        outcome: highlightOutcome(selection, pickByKey.get(`${selection.matchId}|${selection.categoryId}`), result),
      }
    })
    .sort((a, b) => a.time.localeCompare(b.time) || a.home.localeCompare(b.home, 'tr') || CATEGORIES.findIndex((c) => c.id === a.categoryId) - CATEGORIES.findIndex((c) => c.id === b.categoryId))
  const out: MemberDay = { date: day.date, matches, lists, highlights }
  if (day.statLines) out.statLines = statLinesOf(day.statLines, indexById)
  return out
}

/** Satırı ilk " · " ayracından ikiye böler (metin değişmez): ana metin ve karşılaştırma */
export function splitMemberStatLine(text: string): MemberStatLine {
  const at = text.indexOf(' · ')
  return at < 0 ? { text } : { text: text.slice(0, at), cmp: text.slice(at + 3) }
}

/**
 * Öne çıkan veriler (sürüm 19): admin'in satır üreticisi YALNIZCA listelenen maçlarla ve günlük sınır olmadan çağrılır
 * (sürüm 20). Maç kimliği yerine sıra numarası, satırdan yalnızca metin yazılır.
 */
function statLinesOf(inputs: StatLineInput[], indexById: ReadonlyMap<string, number>): MemberStatMatch[] {
  const listed = inputs.filter((input) => indexById.has(input.match.id))
  return dayStatLines(listed, Infinity).matches.map((m) => ({ match: indexById.get(m.match.id)!, lines: m.lines.map((line) => splitMemberStatLine(line.text)) }))
}

/** Gerçekleşen oran satırı: alanlar tek tek yazılır. Gün, yayın anının Türkiye saatindeki günüdür. */
function realizedOf(picks: Pick[], publishedAt: string): MemberRealized | null {
  const rates = categoryRealizedRates(picks, toAppDateTime(new Date(publishedAt)).date)
  if (!rates) return null
  return { asOf: rates.asOf, start: rates.start, end: rates.end, categories: rates.categories.map((c) => ({ categoryId: c.categoryId, rate: c.rate, n: c.n })) }
}

const EMPTY_STREAK: MemberStreakInput = { status: 'idle', steps: [], past: [], totals: { longest: 0, current: 0, count: 0, mean: null, won: 0, lost: 0, lowSample: true } }

/** Seri takibi: alanlar tek tek yazılır; en fazla son MEMBER_STREAK_LIMITS kadar adım ve seri girer. */
function streakOf(input: MemberStreakInput): MemberStreak {
  return {
    status: input.status,
    steps: input.steps.slice(-MEMBER_STREAK_LIMITS.steps).map((s) => ({ date: s.date, home: s.home, away: s.away, league: s.league, time: s.time, categoryId: s.categoryId, state: s.state, step: s.step, score: s.score ?? null })),
    past: input.past.slice(0, MEMBER_STREAK_LIMITS.past).map((r) => {
      const run: MemberStreakRun = { length: r.length, ended: r.ended, last: { home: r.last.home, away: r.last.away, league: r.last.league, categoryId: r.last.categoryId, score: r.last.score ?? null } }
      if (r.manuallyClosed) run.manuallyClosed = true
      return run
    }),
    totals: { longest: input.totals.longest, current: input.totals.current, count: input.totals.count, mean: input.totals.mean, won: input.totals.won, lost: input.totals.lost, lowSample: input.totals.lowSample },
  }
}

/**
 * Yayın paketini kurar. Saf fonksiyondur: aynı girdi her zaman aynı paketi verir.
 * Dönmeden önce paket şemaya karşı denetlenir; izinli olmayan tek bir alan hata verir.
 */
export const buildMemberPayload = (input: MemberPayloadInput): MemberPayload => buildMemberPublication(input).payload

/**
 * buildMemberPayload ile aynı paket; ayrıca "AI öneri güveni" satırı pakete GERÇEKTEN giren
 * önerilerin (maç + kategori) kimlikleri (kayıt için; paketin içinde kimlik yoktur).
 */
export function buildMemberPublication(input: MemberPayloadInput): { payload: MemberPayload; aiSent: SentAiKey[] } {
  const aiSent: SentAiKey[] = []
  const results = input.results ?? input.days.flatMap((day) => day.results)
  const payload: MemberPayload = {
    v: MEMBER_PAYLOAD_VERSION,
    n: input.n,
    publishedAt: input.publishedAt,
    texts: { disclaimer: input.texts.disclaimer, account: input.texts.account },
    days: input.days.map((day) => dayOf(input, day, aiSent)),
    statistics: {
      all: statsOf(input.picks, input.picks, results),
      shared: statsOf(sharedPicksOnly(input.picks, input.shared), input.picks, results),
    },
    streak: streakOf(input.streak ?? EMPTY_STREAK),
    realized: realizedOf(input.picks, input.publishedAt),
  }
  assertMemberPayload(payload)
  return { payload, aiSent }
}
