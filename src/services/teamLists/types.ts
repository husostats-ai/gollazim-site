// "Takım listeleri": üçüncü taraf istatistik sitesinden elle yapıştırılan, ligin tamamını içeren takım
// tabloları. YALNIZCA ADMIN: analize, istatistiğe, yıldıza, AI prompt'una, Story/paylaşım metinlerine,
// üye paketine ve üye sitesine girmez (bkz. isolation.test.ts). Kartta yalnızca bilgi notudur.

/**
 * Liste türü. cleanSheet: kalesini gole kapattığı maç. over25: 2.5 ÜST biten maç (2.5 ALT ayrı liste
 * değildir: O − 2.5 ÜST). shots: şut (Şutlar sütunu ev + deplasman toplamı).
 */
export type TeamListType = 'cleanSheet' | 'over25' | 'shots'
/** Oran listeleri: O maçın kaçında, yüzde */
export type RateListType = Exclude<TeamListType, 'shots'>

export const TEAM_LIST_TYPES: readonly TeamListType[] = ['cleanSheet', 'over25', 'shots']

export const isRateType = (type: TeamListType): type is RateListType => type !== 'shots'

/** Oran listesi satırı: "Takım | O | sayı | % | Ev % | Dep %" (ev/dep yüzdeleri saklanmaz) */
/** Kaynakta görünen takım adı (bağlantı metni) ve varsa resim alt metnindeki farklı yazım (uzun resmî ad) */
interface RowNames {
  team: string
  /** Resim alt metni ("… Badge") görünen addan farklıysa; eşleştirmede görünen ad eşleşmezse denenir */
  altTeam?: string
}

export interface RateRow extends RowNames {
  /** O: oynanan maç */
  played: number
  /** Koşulun görüldüğü maç sayısı */
  hits: number
  /** Kaynakta yazan yüzde (0-100) */
  percent: number
}

/** Şut satırı: "Takım | O | Şutlar | Goller | Ev | Dep" (ev/dep sütunları saklanmaz) */
export interface ShotsRow extends RowNames {
  played: number
  /** Toplam şut (ev + deplasman) */
  shots: number
  goals: number
}

/** Yapıştırmada atlanan satır: satır numarası (1'den), ham metin, neden */
export interface SkippedLine {
  line: number
  text: string
  message: string
}

interface TeamListBase {
  /** `${type}|${league}|${pastedAt}`: her yapıştırma ayrı kayıt, eskisi geçmişte kalır */
  id: string
  /** Beş büyük ligden biri (Match.league yazımıyla) */
  league: string
  /** Kaynak adı (serbest metin) */
  source: string
  /** ISO */
  pastedAt: string
  skipped: SkippedLine[]
}

export type TeamList = (TeamListBase & { type: RateListType; rows: RateRow[] }) | (TeamListBase & { type: 'shots'; rows: ShotsRow[] })

export const teamListId = (type: TeamListType, league: string, pastedAt: string): string => `${type}|${league}|${pastedAt}`

/** Liste bu kadar günden eskiyse notun yanında "güncel olmayabilir" yazar */
export const TEAM_LIST_STALE_DAYS = 14

/**
 * Not kuralları (sabit). Yalnızca O ≥ minPlayed olan takım için:
 * - cleanSheetHigh: kalesini gole kapattığı maç ≥ %50
 * - overLow: 2.5 ÜST ≤ %40 (2.5 ALT = O − 2.5 ÜST)
 * - overHigh: 2.5 ÜST ≥ %60
 */
export const NOTE_RULES = { minPlayed: 8, cleanSheetHigh: 50, overLow: 40, overHigh: 60 } as const

/** Notun dayandığı kural; shots: şut satırı (eşik yok) */
export type NoteRule = 'cleanSheetHigh' | 'overLow' | 'overHigh' | 'shots'

/** Dondurulan öneride bir not (kartta çıkan satır) */
export interface FrozenTeamNote {
  rule: NoteRule
  side: 'home' | 'away'
  /** Listedeki takım adı */
  team: string
  played: number
  /** Oran notları: koşulun görüldüğü maç ve kaynak yüzdesi (2.5 ÜST listesinde her zaman ÜST sayısı) */
  hits?: number
  percent?: number
  /** Şut notu: toplam şut */
  shots?: number
  listPastedAt: string
  signal: 'conflict' | 'support' | 'neutral'
  /** Liste maçtan TEAM_LIST_STALE_DAYS günden önce yapıştırılmış */
  stale?: boolean
}

/** Donma anında bir listede takımın ham değerleri (eşik altında kalsa da): sonradan ölçüm için */
export type FrozenListValue = { played: number; hits: number; percent: number } | { played: number; shots: number }

/** Dondurulan öneriye yazılan takım listesi alanları (yalnızca admin; ölçüm için) */
export interface FrozenTeamListsFields {
  /** Maçtan önce yapıştırılmış, maçın liginde kullanılabilen listeler; takım eşleştiyse ham değerleri */
  teamListsAtFreeze: { type: TeamListType; pastedAt: string; home?: FrozenListValue; away?: FrozenListValue }[]
  /** Kartta çıkan notlar (eşiği geçenler ve şut); hiç not yoksa [] */
  teamNotesAtFreeze: FrozenTeamNote[]
  /** En az bir çelişki notu var mı */
  teamNoteConflict: boolean
}
