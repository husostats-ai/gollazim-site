import type { AiDecision, AiPromptVersion, AiProvider } from './config/ai'
import type { CategoryId } from './config/categories'
import type { StoryTexts } from './config/storyTexts'
import type { ReliabilityLevel } from './services/analysis/types'
import type { FrozenTeamListsFields, TeamList } from './services/teamLists/types'
import type { TeamGoalInfo } from './services/teamGoal/info'
import type { Membership } from './services/membership/membership'
import type { LeagueSummary } from './services/statLines/leagueSummary'

export type StatValue = number | string | null

export interface Match {
  /** tarih + takımlardan türetilir; aynı maç tekrar yüklenirse kayıt güncellenir */
  id: string
  uploadId: string
  /** YYYY-MM-DD (Europe/Istanbul) */
  date: string
  /** HH:mm */
  time?: string
  league?: string
  home: string
  away: string
  /** CSV'deki tüm kolonlar; tanınmayanlar da atılmadan saklanır */
  stats: Record<string, StatValue>
  /** Admin panelinden elle düzenlendi; aynı maç CSV ile tekrar gelirse üzerine yazılmaz */
  edited?: boolean
  /** Maç ilk "tamamlandı" kaydedilirken alınan skor olasılıkları; sonradan değişmez */
  scoreSnapshot?: ScoreSnapshot
  /**
   * Aynı maç CSV ile yeniden yüklenip oranları değiştiğinde önceki oranlar (eskiden yeniye, en çok 3).
   * Yalnızca sonradan ölçüm içindir (admin verisi): analize, üye paketine, görsellere ve AI prompt'una girmez.
   */
  oddsHistory?: OddsHistoryEntry[]
  /**
   * "Takım golü bilgisi" (ev ≥2 / dep ≥2, benzer maçlardaki oran): maç ilk kez "tamamlandı" kaydedilirken
   * maç düzeyinde bir kez yazılır, sonradan yeniden hesaplanmaz. Yalnızca sonradan ölçüm içindir (admin verisi):
   * analize, istatistiğe, üye paketine, görsellere ve AI prompt'una girmez. Gösterilmeyen satırın alanı yoktur.
   * Bu özellikten önce tamamlanan maçlarda yoktur, sonradan doldurulmaz.
   */
  teamGoalInfoAtFreeze?: TeamGoalInfo
  /**
   * Telefon widget'ı uyarısı: "Widget uyarı dosyası indir" anında, o günün uyarı dosyasına giren maçta dondurulur
   * (aynı gün yeniden indirilirse güncellenir). Yalnızca admin ölçümü (İstatistik › Uyarı istatistikleri): analize,
   * listeye, üye paketine, görsellere ve AI prompt'una girmez. Bu özellikten önceki maçlarda yoktur.
   */
  uyariAtFreeze?: UyariFreeze
  /**
   * Maçın lig tablosu / takım verisinin kaynağı: API takım verisi dosyası yüklendiğinde yazılır (yoksa "elle").
   * sample: ev sahibinin iç saha + deplasmanın dış saha oynadığı maç (API tablosundan, kesin sayı); güvenilirlik
   * seviyesi ve "N saha maçı" bu sayıdan hesaplanır. CSV yeniden yüklense de korunur.
   */
  tableSource?: MatchTableSource
  /**
   * API takım verisinden: takım logoları, en çok gol atanlar ve "son maçlarda yok" oyuncuları (yalnızca admin
   * kartı ve AI prompt'u; analize, yıldıza, dondurmaya ve üye paketine girmez). CSV yeniden yüklense de korunur.
   */
  teamExtras?: MatchTeamExtras
}

/** API oyuncu verisinden bir oyuncu (sezon toplamı) */
export interface PlayerNote {
  name: string
  goals: number
  apps: number
  /** API'deki son maç anı (ISO); yoksa null */
  lastMatch: string | null
}

/** API oyuncu verisinden asist (sezon toplamı) */
export interface AssistNote {
  name: string
  assists: number
  apps: number
}

export interface TeamExtra {
  /** API'nin verdiği takım görseli adresi (indirilmez, kopyalanmaz) */
  logo?: string
  /** En çok gol atanlar (son 3 lig maçından en az birinde oynamış, en fazla 2); lig oyuncu verisi yoksa yok */
  scorers?: PlayerNote[]
  /** Golcüler ve en çok dakika alanlardan son 3 lig maçının hiçbirinde oynamayanlar; doğrulanmış sakatlık / ceza değildir */
  absences?: PlayerNote[]
  /**
   * En çok asist yapanlar (lig oyuncu verisi; son 3 lig maçından en az birinde oynamış, tek kulüplü, en az 2 asist, en fazla 2).
   * Admin kartında ve (paket sürümü 18, yalnızca ad ve asist) üye kartında gösterilir; AI prompt'una ve hesaplara girmez.
   */
  assists?: AssistNote[]
  /** Sezon golünün ilk 30 dakikaya düşen payı; gol dakikası kaydı eksikse ya da sezon golü 10'dan azsa yok */
  first30?: { scored?: First30Share; conceded?: First30Share }
  /**
   * Takım verisi sürüm 2 ek alanları (yedekte de durur). Yalnızca kategoriye özel bilgi notu satırları okur
   * (services/teamData/categoryNotes: admin kartı ve AI prompt'u); hesaplar, yıldız, eşikler, sıralama ve elemeler
   * KULLANMAZ; üye paketine girmez. Sürüm 1 dosyalarında yok.
   */
  stats?: TeamApiStats
}

export type StatSide = 'overall' | 'home' | 'away'

/** Atılan / yenen gol ve maç (evde ya da dışarıda) */
export interface GoalRecord {
  played: number
  scored: number
  conceded: number
  /** 'table': lig tablosunun iç saha / deplasman satırı; 'stats': league-teams istatistiği (tablo yoksa) */
  source: 'table' | 'stats'
}

/** İlk yarı: yüzdeler maç oranı (0–100); scoredPct = 100 − failedToScorePct, concededPct = 100 − cleanSheetPct */
export interface FirstHalfStats {
  failedToScorePct: number | null
  cleanSheetPct: number | null
  scoredPct: number | null
  concededPct: number | null
  scoredAvg: number | null
  concededAvg: number | null
  scored: number | null
  conceded: number | null
}

/** 15 dakikalık dilimlerde gol; dizi sırası TeamApiStats.minutes15.buckets */
export interface Minutes15Stats {
  /** Gol dakikası kaydı olan maç */
  recorded: number | null
  scored: (number | null)[]
  conceded: (number | null)[]
}

export interface CountRate {
  count: number | null
  percent: number | null
}

export interface SeasonRates {
  played: number | null
  over25: CountRate
  btts: CountRate
  cleanSheet: CountRate
}

export interface SideForm {
  /** W/D/L, eskiden yeniye */
  form: string
  played: number
}

export interface TeamApiStats {
  homeAway: { home: GoalRecord | null; away: GoalRecord | null }
  firstHalf: Record<StatSide, FirstHalfStats>
  minutes15: { buckets: string[] } & Record<StatSide, Minutes15Stats>
  rates: Record<StatSide, SeasonRates>
  /** Yalnızca evde oynanan son 5 lig maçı */
  homeForm: SideForm | null
  /** Yalnızca dışarıda oynanan son 5 lig maçı */
  awayForm: SideForm | null
}

export interface First30Share {
  goals: number
  total: number
  percent: number
}

/** Maç tarihinden önceki son karşılaşmalar (en çok 10, en az 3); takım adlarıyla yazılır */
export interface H2hSummary {
  matches: number
  homeWins: number
  draws: number
  awayWins: number
  goals: number
  over25: number
  btts: number
  /** ISO */
  first: string
  last: string
}

export interface MatchTeamExtras {
  /** Takım verisi dosyasındaki veri anı (ISO) */
  at: string
  home: TeamExtra
  away: TeamExtra
  h2h?: H2hSummary
}

/**
 * API takım verisinden maça yazılan kaynak bilgisi. API verisinden sonra (maç başlamadan) aynı lige elle
 * tablo yapıştırılırsa kaynak 'elle' olur (manualAt: yapıştırma anı); kesin sayı o zaman kullanılmaz.
 */
export interface MatchTableSource {
  source: 'api' | 'elle'
  /** Kaynağı 'elle' yapan elle tablonun yapıştırılma anı (ISO) */
  manualAt?: string
  /** Verinin anı (ISO): maç başlamamışsa üretim anı, başlamışsa başlama − 1 sn */
  at: string
  /** Dosyanın yüklendiği an (ISO) */
  appliedAt: string
  /** Ev sahibinin iç saha maçı; tabloda yoksa null */
  homeHome: number | null
  /** Deplasmanın dış saha maçı; tabloda yoksa null */
  awayAway: number | null
  /** homeHome + awayAway; biri yoksa null */
  sample: number | null
}

/** Uyarı anındaki bilgi: İY listesinde miydi, hangi lig oranı satırlarıyla (o anki hit / n) */
export interface UyariFreeze {
  /** Uyarı dosyasının günü (YYYY-MM-DD, Europe/Istanbul) */
  day: string
  iyListe: boolean
  lines: UyariFreezeLine[]
  /** Dondurma anı (ISO); yerel kayıttan aktarılanlarda yayın anı */
  frozenAt: string
  /**
   * 2: lig satırları "maç o kategorinin listesinde" kuralıyla (19 Aralık 2026 düzeltmesi) üretildi.
   * Alan yoksa kayıt eski kuraldandır (maç herhangi bir kategoride listelenince lig satırı ekleniyordu).
   */
  kural?: 2
}

export interface UyariFreezeLine {
  categoryId: CategoryId
  /** Kısa etiket ("2Y 0.5 ÜST"), uyarı dosyasındakiyle aynı */
  category: string
  hit: number
  n: number
  percent: number
  /**
   * Eski kuralla oluşmuş ve bildirimi gitmiş olduğu için korunan satır: maç o gün bu kategorinin listesinde
   * değildi. Uyarı istatistiklerinde ana tabloya sayılmaz.
   */
  eskiKural?: true
}

/** Geçmişi tutulan oranlar (ondalık oran; CSV'de yoksa null) */
export type OddsKey = 'home' | 'draw' | 'away' | 'over25' | 'under25' | 'bttsYes' | 'bttsNo' | 'ht05Over' | 'ht05Under'

export interface OddsHistoryEntry {
  /** Bu oranları getiren CSV'nin yüklenme anı (ISO, UTC); bilinmiyorsa null */
  at: string | null
  odds: Record<OddsKey, number | null>
}

export interface ScoreLine {
  home: number
  away: number
}

/**
 * Skor modelinin maç skoru girildiği andaki tahmini (deney amaçlı, iç kullanım).
 * source 'none': oran da xG de yoktu; diğer alanlar yazılmaz.
 */
export interface ScoreSnapshot {
  source: 'market' | 'market-side' | 'xg' | 'none'
  /** Anlık görüntünün alındığı an (ISO) */
  takenAt: string
  /**
   * Tahmin edilen skor. bestRule 'outcome-first' ise önce en olası 1/X/2 sonucu, sonra o sonucun en olası skoru;
   * alan yoksa (eski görüntü) tablonun tek en yüksek hücresi (çoğunlukla 1-1). Eski görüntüler değiştirilmez.
   */
  best?: ScoreLine
  /** best'in seçim kuralı; yalnızca yeni kuralla alınan görüntülerde vardır */
  bestRule?: 'outcome-first'
  /** En olası üç skor ve yüzdeleri (bir ondalık) */
  top?: (ScoreLine & { percent: number })[]
  /** 1 / X / 2 olasılıkları, yüzde (bir ondalık) */
  outcome?: { home: number; draw: number; away: number }
  /** Beklenen toplam gol */
  expectedGoals?: number
}

export interface Upload {
  id: string
  fileName: string
  uploadedAt: string
  matchCount: number
}

/** pending: henüz bitmedi. Sadece completed maçlar kazandı/kaybetti olarak değerlendirilir. */
export type MatchStatus = 'pending' | 'completed' | 'postponed' | 'cancelled'

export interface MatchResult {
  matchId: string
  status: MatchStatus
  htHome: number | null
  htAway: number | null
  ftHome: number | null
  ftAway: number | null
  cornersHome: number | null
  cornersAway: number | null
  cardsHome: number | null
  /** Sarı + kırmızı kart toplamı */
  cardsAway: number | null
  updatedAt: string
  /**
   * Son kaydın kaynağı: 'api' = "API sonuçlarını içe aktar" ile yazıldı. Alan yoksa elle girildi (eski kayıtlar
   * dahil); formdan elle kaydedilince alan kalkar. Yalnızca admin bilgisidir, hesaplara girmez.
   */
  source?: 'api'
}

/**
 * void: maç tamamlandı ama gerekli veri (ör. korner sayısı) girilmediği için
 * değerlendirilemedi. pending: maç tamamlanmadı, ertelendi veya iptal.
 * İstatistiklere sadece won ve lost girer.
 */
export type PickOutcome = 'won' | 'lost' | 'void' | 'pending'

/**
 * Maç ilk kez "tamamlandı" olarak kaydedildiği anda dondurulan öneri. Yüzde ve
 * eşik sonradan değişmez; skor düzeltilirse sadece outcome yeniden hesaplanır.
 */
export interface Pick {
  /** matchId + categoryId */
  id: string
  matchId: string
  categoryId: CategoryId
  date: string
  percent: number
  threshold: number
  outcome: PickOutcome
  frozenAt: string
  /** Dondurma anındaki veri güvenilirliği; eski kayıtlarda bulunmayabilir */
  reliability?: ReliabilityLevel
  /** Dondurma anında ana yüzde ile ikinci hesap çelişiyor muydu (Taraf & Gol, ana gol kategorileri) */
  conflict?: boolean
  /** Dondurma anındaki ikinci hesap (xG / gol modeli) yüzdesi; hesaplanamadıysa null */
  secondPercent?: number | null
  /**
   * Dondurma anında ikinci hesabın (Model % / xG modeli) dayandığı veri: 'xg', 'avgGoals' (xG yok,
   * gol ortalamasına düşüldü) ya da 'none' (hesaplanamadı). Alan yoksa öneri bu özellikten önce
   * dondurulmuştur (kaynak bilinmiyor; sonradan doldurulmaz) ya da kategorinin ikinci hesabı yoktur.
   */
  modelSource?: 'xg' | 'avgGoals' | 'none'
  /**
   * Dondurma anındaki piyasa yüzdesi (marjsız oran olasılığı); iki yönlü oran yoksa 'none'.
   * Alan hiç yoksa öneri bu özellikten önce dondurulmuştur ya da kategori kapsam dışıdır.
   */
  marketPercent?: number | 'none'
  /** Dondurma anında hazır yüzde ile piyasa çelişiyor muydu; oran yoksa 'none' */
  marketConflict?: boolean | 'none'
  /** Dondurma anında kartta görünen yıldız sayısı (1-5); eski kayıtlarda bulunmaz */
  stars?: number
  /**
   * Yalnızca Taraf & Gol: dondurma anında model piyasadan sapıyor muydu (yıldızı sınırlar);
   * piyasa oranı olmadığı için ölçülemediyse 'none'. Eski kayıtlarda bulunmaz.
   */
  modelDrift?: boolean | 'none'
  // Aşağıdakiler yalnızca sonradan ölçüm içindir (admin verisi): analize, istatistiğe, üye paketine,
  // görsellere ve AI prompt'una girmez. Bu özellikten önce dondurulmuş önerilerde yoktur; sonradan doldurulmaz.
  /** Dondurma anında maçın tahmini örneklemi (estimateSampleSize: ev iç + deplasman dış saha maçı); çıkarılamadıysa null */
  sampleAtFreeze?: number | null
  /** Dondurma anında kategorinin yüzdeye göre sıralı listesindeki yeri (1 = en üst) */
  rankAtFreeze?: number
  /** Öneriyi donduran admin derlemesinin commit'i (kısa kod; yerel geliştirmede 'bilinmiyor') */
  appCommit?: string
  /** Maçın verisini (yüzdeler, oranlar) getiren CSV'nin yüklenme anı: ISO, UTC ("Z"); Europe/Istanbul'a gösterirken çevrilir */
  statsUploadedAt?: string
  /**
   * Takım listeleri (yalnızca beş büyük lig; 2.5 ÜST, KG VAR, 2.5 ÜST & KG VAR, İY 0.5 ÜST): maçtan önce
   * yapıştırılmış listeler (kapsam), kartta çıkan notların ham kaydı ve çelişki işareti. Liste yoksa,
   * maçın saati bilinmiyorsa ya da bu özellikten önce dondurulduysa alanlar yoktur. Yalnızca admin ölçümü.
   */
  teamListsAtFreeze?: FrozenTeamListsFields['teamListsAtFreeze']
  teamNotesAtFreeze?: FrozenTeamListsFields['teamNotesAtFreeze']
  teamNoteConflict?: boolean
  /** Dondurma anında maçın tablo kaynağı: 'api' (API takım verisi) ya da 'elle'. Bu özellikten önce dondurulanlarda yoktur. */
  tableSourceAtFreeze?: 'api' | 'elle'
}

/**
 * Bir yapay zekânın bir maç için verdiği cevap; maç başına her sağlayıcıdan en fazla bir tane.
 * Kararlar kategori bazındadır (byCategory). Kategori bazlı karara geçilmeden önce kaydedilmiş
 * cevaplarda yalnızca maç geneli tek karar (decision) vardır: bunlar "maç geneli (eski)" sayılır,
 * kategori kararına çevrilmez ve üyeye gitmez.
 */
export interface AiVerdict {
  /** matchId + provider */
  id: string
  matchId: string
  date: string
  provider: AiProvider
  /**
   * ESKİ biçim: maçın tüm önerilerini birlikte kapsayan tek karar. Yeni cevaplarda yoktur; eski
   * kararı olan maça yeni biçimli cevap kaydedilirse eski karar burada saklanmaya devam eder.
   */
  decision?: AiDecision
  /** Kategori bazlı kararlar; alanın bulunması cevabın yeni biçimde olduğunu gösterir */
  byCategory?: Partial<Record<CategoryId, AiDecision>>
  /** Bu cevap için sorulan kategoriler (prompttaki "Değerlendir" satırı); kararı olmayan "cevapsız"dır */
  asked?: CategoryId[]
  reason: string
  risk: string
  savedAt: string
  /** Yapay zekânın skor tahmini (isteğe bağlı); tahmin zamanı savedAt'tir */
  score?: ScoreLine
  /** Tahmin maç başladıktan sonra kaydedildi: gösterilir ama ölçüme girmez */
  scoreLate?: boolean
  /**
   * Cevabın geldiği prompt türü: 'csv' (AI ANALİZİ, CSV verisiyle), 'bagimsiz' (CSV'siz ham veri promptu).
   * Yalnızca sonradan ölçüm içindir. Alan yoksa bilinmiyor: bu özellikten önce kaydedilmiştir, sonradan doldurulmaz.
   */
  promptKind?: AiPromptKind
  /**
   * Cevabın geldiği prompt'un sürümü: kopyalanan prompt kaydından (AiPromptBatch) alınır. Yalnızca sonradan
   * ölçüm içindir. Alan yoksa csv-v1 sayılır (promptVersionOf); eski kayıtlar sonradan doldurulmaz.
   */
  promptVersion?: AiPromptVersion
}

export type AiPromptKind = 'csv' | 'bagimsiz'

/**
 * "AI öneri güveni" satırı üye paketiyle gönderilen önerinin kaydı (maç + kategori başına bir tane). Yalnızca
 * kayıttır: ileride "üyeye giden AI onaylı maçlar" ile diğerlerinin isabetini karşılaştırmak için
 * tutulur; hiçbir hesabı ve gösterimi değiştirmez.
 */
export interface AiShare {
  /** matchId + categoryId; kategori bazlı karardan önceki kayıtlarda yalnızca matchId */
  id: string
  matchId: string
  /** Satırın ait olduğu liste. Eski (maç geneli) kayıtlarda yoktur. */
  categoryId?: CategoryId
  date: string
  /** Satırın ilk gittiği yayın (numara ve an) */
  firstN: number
  firstAt: string
  /** Satırın en son gittiği yayın; sonraki yayınlarda yoksa bu değer eski kalır */
  lastN: number
  lastAt: string
  /** Son gönderimdeki kararların kopyası (yalnızca seviye) */
  votes: { provider: AiProvider; decision: Exclude<AiDecision, 'reject'> }[]
  count: number
  decision: 'strong' | 'medium'
}

/**
 * Kopyalanan son prompt'taki numaralandırma. Cevap, kopyalama anındaki
 * numaralara göre eşleştirilir; sonradan eşik değişse de karışmaz.
 */
export interface AiPromptBatch {
  /** date + provider */
  id: string
  date: string
  provider: AiProvider
  createdAt: string
  /** Sıra numarası - 1 konumundaki maç kimliği: matchIds[0] = #1 */
  matchIds: string[]
  /**
   * Her maç için prompttaki "Değerlendir" satırının kategorileri (matchIds ile aynı sırada).
   * Kategori bazlı karardan önce kopyalanmış promptlarda yoktur; o kayıtlar geçersiz sayılır.
   */
  categories?: CategoryId[][]
  /** Kopyalanan prompt'un sürümü; bu özellikten önce kopyalanmış kayıtlarda yoktur (csv-v1 sayılır) */
  promptVersion?: AiPromptVersion
}

/** Bir gün + kategori için Story görseline girmesi seçilen maçlar. Yalnızca görsel içindir. */
export interface StorySelection {
  /** date + categoryId */
  id: string
  date: string
  categoryId: CategoryId
  matchIds: string[]
}

/**
 * İndirilen bir kategori Story görselinde yer aldığı için "paylaşıldı" sayılan öneri.
 * Kalıcı kayıttır: elle çıkarılınca silinmez, removedAt ile işaretlenir.
 */
export interface SharedPick {
  /** date + categoryId + matchId + sharedAt */
  id: string
  date: string
  categoryId: CategoryId
  matchId: string
  /** Görselin indirildiği an (ISO) */
  sharedAt: string
  /** Kayıt, maç başladıktan sonra yapıldı */
  afterKickoff: boolean
  /** Paylaşılandan elle çıkarıldığı an; yoksa kayıt geçerlidir */
  removedAt?: string
}

/**
 * "Günün öne çıkanları" seçimi: admin'in maç başlamadan önce elle işaretlediği bir öneri.
 * Yalnızca admin sitesindedir; üye paketine girmez. Maç başladıktan sonra eklenemez ve silinemez.
 */
export interface Highlight {
  /** date + matchId + categoryId */
  id: string
  date: string
  matchId: string
  categoryId: CategoryId
  /** Eklenme anı (ISO) */
  addedAt: string
  // Eklenme anındaki görünüm: maç verisi sonradan silinse de liste bu alanlardan gösterilir.
  home: string
  away: string
  /** HH:mm (Türkiye saati); saati bilinmeyen maç eklenemez */
  time: string
  league?: string
  /** Eklenme anındaki hazır yüzde (0-100) */
  percent: number
  /** Eklenme anındaki güvenilirlik seviyesi */
  reliability?: ReliabilityLevel
  /**
   * Seçimin üye paketiyle ilk yayınlandığı an (ISO). Yayınlanan seçim, maç başlamamış olsa da
   * kaldırılamaz: üyelerin gördüğü seçim sonradan sessizce kaybolmaz.
   */
  publishedAt?: string
}

/**
 * Kaldırılan adımın nedeni. unplayed: maç oynanmadı (ertelendi / iptal). void: maç oynandı ama değerlendirilemedi.
 * withdrawn: yayınlanmış adım maç başlamadan geri çekildi.
 */
export type StreakRemovalReason = 'unplayed' | 'void' | 'withdrawn'

/**
 * "Seri takibi" adımı: admin'in maç başlamadan önce seriye gönderdiği bir öneri (maç + kategori).
 * Seriler ayrı tutulmaz; adımların sırasından (seq) ve sonuçlarından türetilir. Sonuç kayıtta
 * tutulmaz: dondurulmuş önerinin sonucundan okunur (lastOutcome yalnızca maç verisi silinirse kullanılır).
 */
export interface StreakStep {
  /** matchId + categoryId */
  id: string
  matchId: string
  categoryId: CategoryId
  /** Adımın sırası: her yeni adımda bir artar. Serinin sırası budur (başlama ya da sonuçlanma anı değil). */
  seq: number
  /** Eklenme anı (ISO) */
  addedAt: string
  // Eklenme anındaki görünüm: maç verisi sonradan silinse de liste bu alanlardan gösterilir.
  date: string
  home: string
  away: string
  /** HH:mm (Türkiye saati); saati bilinmeyen maç eklenemez */
  time: string
  league?: string
  /** Adımın üye paketiyle ilk yayınlandığı an (ISO). Yayınlanan adım silinemez. */
  publishedAt?: string
  /** Adım seriden kaldırıldı (kayıt durur): seriyi ne ilerletir ne bozar. publishedAt: kaldırmanın yayınlandığı an. */
  removed?: { at: string; reason: StreakRemovalReason; publishedAt?: string }
  /** Son görülen kesin sonuç. Maç ve dondurulmuş önerisi silinirse sonuç buradan okunur. */
  lastOutcome?: 'won' | 'lost'
  /** Kesin sonuç sonradan değişti (skor düzeltildi): değişikliğin görüldüğü an (ISO) */
  revisedAt?: string
  /** Seri bu adımın sonrasında admin tarafından elle kapatıldı; sonraki "Seriye gönder" yeni seriyi başlatır */
  closedAt?: string
}

/** Yapıştırılan lig tablosundan saklanan satır (yalnızca gösterim içindir) */
export interface LeagueTableRow {
  team: string
  rank: number
  /** Oynanan maç (MP) */
  played: number
  points: number
  /** Tabloda yazan maç başı puan; okunamadıysa null */
  ppg: number | null
  // Tablonun kalan sütunları: ileride analiz kalitesini ölçmek için saklanır, hesaba girmez.
  // Bu alanlardan önce kaydedilmiş tablolarda ve okunamayan satırlarda bulunmaz.
  won?: number
  drawn?: number
  lost?: number
  goalsFor?: number
  goalsAgainst?: number
  goalDiff?: number
  /** "Last 5" sütunu, yapıştırıldığı gibi ("WWDDL"): soldan sağa eskiden yeniye, en sağdaki en son maç */
  last5?: string
  /** Gol yememe yüzdesi (0-100) */
  cs?: number
  /** Karşılıklı gol yüzdesi (0-100) */
  btts?: number
  xgf?: number
  /** Maç başı kart ortalaması (başlıksız sütun) */
  cards?: number
  /** Maç başı korner ortalaması (başlıksız sütun) */
  corners?: number
  /** 1.5 üst yüzdesi (0-100) */
  over15?: number
  /** 2.5 üst yüzdesi (0-100) */
  over25?: number
  /** Maç başı gol (AVG) */
  avgGoals?: number
}

/** Bir ligin en son yapıştırılan tablosu; aynı lig yeniden yapıştırılınca üzerine yazılır */
export interface LeagueTable {
  /** league ile aynı */
  id: string
  /** Maç kaydındaki lig adı ("England · Professional Development League") */
  league: string
  /** Yapıştırma anı (ISO) */
  pastedAt: string
  rows: LeagueTableRow[]
  /** API takım verisinden geldiyse 'api' (pastedAt verinin anıdır); elle yapıştırılanda yoktur */
  source?: 'api'
}

/**
 * Bir yapıştırmanın geçmişte kalan kopyası: "o gün hangi tablo değerleri vardı" sorusu için.
 * Güncel tablo (LeagueTable) üzerine yazılır, anlık görüntüler silinmez.
 */
export interface LeagueTableSnapshot {
  /** league + pastedAt */
  id: string
  league: string
  /** Bu içeriğin ilk yapıştırıldığı an (ISO) */
  pastedAt: string
  /** Aynı içerik yeniden yapıştırıldıysa son yapıştırma anı (ISO) */
  lastSeenAt?: string
  rows: LeagueTableRow[]
  /** API takım verisinden geldiyse 'api'; elle yapıştırılanda yoktur */
  source?: 'api'
}

/** Kullanıcının "bu takım hangisi?" seçimi: CSV'deki ad -> tablodaki ad ('' = tabloda yok) */
export interface TeamAlias {
  /** league + csvTeam */
  id: string
  league: string
  csvTeam: string
  tableTeam: string
}

export type Thresholds = Record<CategoryId, number>

/** Maç notunun görseli: tarayıcıda küçültülmüş hâli (data: adresi) ve boyutları (piksel) */
export interface MatchNoteImage {
  /** data:image/jpeg|png|webp;base64,… */
  dataUrl: string
  w: number
  h: number
}

/**
 * Maç kartındaki "Özel not": admin'in elle yazdığı metin ve/veya tek görsel. Yalnızca gösterimdir:
 * analize, istatistiğe, yıldıza, AI prompt'una, Story/Telegram metinlerine ve CSV/istatistik dışa
 * aktarımına girmez. publish açıksa (varsayılan) maç pakete girdiği yayında üye kartına gider.
 * Maç başlamış ya da bitmiş olsa da değiştirilebilir. Maç silinince not da silinir.
 */
export interface MatchNote {
  matchId: string
  /** Düz metin (en fazla MATCH_NOTE_LIMITS.text karakter); yoksa alan bulunmaz */
  text?: string
  image?: MatchNoteImage
  /** Üyelere göster; kapalıysa not yalnızca admin'de görünür, pakete girmez */
  publish: boolean
  /** Son değişiklik anı (ISO); pakete girmez */
  updatedAt: string
}

export interface BackupFile {
  app: 'gollazim'
  version: 1
  exportedAt: string
  uploads: Upload[]
  matches: Match[]
  results: MatchResult[]
  picks: Pick[]
  thresholds: Thresholds
  /** Eski yedeklerde bulunmaz */
  aiVerdicts?: AiVerdict[]
  aiPrompts?: AiPromptBatch[]
  /** Günlük görselin alt metinleri; eski yedeklerde bulunmaz */
  storyTexts?: StoryTexts
  /** Piyasa çelişkisi sınırı (puan); eski yedeklerde bulunmaz */
  marketConflictLimit?: number
  /** Lig tablosu kaynağının API'ye geçtiği an (ilk API takım verisi yüklemesi, ISO); eski yedeklerde yoktur */
  tableApiSince?: string
  /** ÖNE ÇIKAN VERİLER için yüklenen lig özeti (yalnızca lig düzeyi sayılar); yüklenmediyse ve eski yedeklerde yoktur */
  ligOzeti?: LeagueSummary
  /** Story görseli maç seçimleri; eski yedeklerde bulunmaz */
  storySelections?: StorySelection[]
  /** Paylaşılan öneriler kaydı (çıkarılmış olanlar dahil); eski yedeklerde bulunmaz */
  sharedPicks?: SharedPick[]
  /** Yapıştırılan lig tabloları ve takım adı eşleştirmeleri; eski yedeklerde bulunmaz */
  leagueTables?: LeagueTable[]
  teamAliases?: TeamAlias[]
  /** Lig tablosu yapıştırma geçmişi; eski yedeklerde ve hiç tablo yokken bulunmaz */
  leagueTableSnapshots?: LeagueTableSnapshot[]
  /** "Günün öne çıkanları" seçimleri; eski yedeklerde ve hiç seçim yokken bulunmaz */
  highlights?: Highlight[]
  /** "AI öneri güveni" satırı üyeye giden maçların kaydı; eski yedeklerde ve hiç kayıt yokken bulunmaz */
  aiShares?: AiShare[]
  /** "Seri takibi" adımları; eski yedeklerde ve hiç adım yokken bulunmaz */
  streakSteps?: StreakStep[]
  /** Maç kartlarındaki özel notlar (görseller dahil); eski yedeklerde ve hiç not yokken bulunmaz */
  matchNotes?: MatchNote[]
  /** Elle yapıştırılan takım listeleri (geçmiş dahil) ve onların takma adları; yalnızca admin, eski yedeklerde ve hiç liste yokken bulunmaz */
  teamLists?: TeamList[]
  teamListAliases?: TeamAlias[]
  /** Üyelik süresi takibi (yalnızca kullanıcı adı ve tarihler); eski yedeklerde ve hiç kayıt yokken bulunmaz */
  memberships?: Membership[]
}
