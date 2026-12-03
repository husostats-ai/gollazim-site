// "Takım listeleri": üçüncü taraf istatistik sitesinden elle yapıştırılan takım tabloları.
// YALNIZCA ADMIN: analize, istatistiğe, yıldıza, AI prompt'una, Story/paylaşım metinlerine,
// üye paketine ve üye sitesine girmez (bkz. isolation.test.ts). Kartta yalnızca bilgi notudur.

/** Liste türü. Oran listeleri (son N maçın kaçı) ve kaleyi bulan şut listesi. */
export type TeamListType = 'cleanSheet' | 'over25' | 'under25' | 'shotsOnTarget'
/** Satırında "sıradaki maç" tarihi olan oran listeleri */
export type RatioListType = Exclude<TeamListType, 'shotsOnTarget'>

export const TEAM_LIST_TYPES: readonly TeamListType[] = ['cleanSheet', 'over25', 'under25', 'shotsOnTarget']
export const RATIO_LIST_TYPES: readonly RatioListType[] = ['cleanSheet', 'over25', 'under25']

export const isRatioType = (type: TeamListType): type is RatioListType => type !== 'shotsOnTarget'

/** Oran listesi satırı: "Takım | 9 /10 maçlar | %90 | 6/12" */
export interface RatioRow {
  team: string
  /** Koşulun görüldüğü maç sayısı */
  hits: number
  /** Bakılan maç sayısı */
  total: number
  /** Kaynakta yazan yüzde (0-100) */
  percent: number
  /** Sıradaki maç günü, yılı tahmin edilmiş (YYYY-MM-DD) */
  nextMatch: string
  /** Kaynakta yazan hâli ("6/12") */
  nextMatchRaw: string
}

/** Kaleyi bulan şut satırı. Ev ve deplasman kolonları saklanmaz (ev/dep maç sayısı bilinmiyor). */
export interface ShotsRow {
  team: string
  /** Oynanan maç sayısı */
  played: number
  /** Kaleyi bulan şut toplamı */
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

export type TeamList = (TeamListBase & { type: RatioListType; rows: RatioRow[] }) | (TeamListBase & { type: 'shotsOnTarget'; rows: ShotsRow[] })

export const teamListId = (type: TeamListType, league: string, pastedAt: string): string => `${type}|${league}|${pastedAt}`

/** Oran listelerinden alınan en fazla satır */
export const RATIO_ROW_LIMIT = 15
/** Şut listesi bu kadar günden eskiyse notun yanında "güncel olmayabilir" yazar */
export const TEAM_LIST_STALE_DAYS = 14

/** Dondurulan öneride bir not: listedeki takım adı ve değerler, işaret ve listenin yapıştırılma anı */
export interface FrozenTeamNote {
  type: TeamListType
  side: 'home' | 'away'
  team: string
  listPastedAt: string
  signal: 'conflict' | 'support' | 'neutral'
  hits?: number
  total?: number
  percent?: number
  perGame?: number
  played?: number
  stale?: boolean
}

/** Dondurulan öneriye yazılan takım listesi alanları (yalnızca admin; ölçüm için) */
export interface FrozenTeamListsFields {
  /** Maçtan önce yapıştırılmış, bu maç için kullanılabilen listeler (kapsam) */
  teamListsAtFreeze: { type: TeamListType; pastedAt: string }[]
  /** Kartta çıkan notlar; liste vardı ama takım yoktuysa [] */
  teamNotesAtFreeze: FrozenTeamNote[]
  /** En az bir çelişki notu var mı */
  teamNoteConflict: boolean
}
