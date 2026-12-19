import type { CategoryId } from '../../config/categories'
import type { Match, Pick, Thresholds } from '../../types'
import { analyzeDay, listedCategoriesByMatch } from '../analysis/engine'
import { formatRate } from '../../utils/format'
import { leagueNameOf } from './leagueStats'

// "Bugünün ligleri" (yalnızca admin İstatistik sayfası; okur, hiçbir kaydı değiştirmez).
// Bugün listelenen maçların ligleri için ana 3 kategoride ve diğer kategorilerde (baraj / alt tür ayrı satır)
// bütün zamanların sonuçlanmış liste kayıtları.
// Lig anahtarı leagueNameOf ("ülke · lig adı"): CSV'nin ülke / lig sütunu ile "Ülke · Lig" yazımı tek lig sayılır.
// Yalnızca tuttu / tutmadı sayılır; sonucu girilmemiş (pending) ve değerlendirilemeyen (void) kayıtlar sayılmaz.

/** Kartta ve metinde bu sırayla; etiketler kısa yazımdır */
export const TODAY_LEAGUE_CATEGORIES = [
  { id: 'ht05', label: 'İY 0.5 ÜST' },
  { id: 'over25', label: '2.5 ÜST' },
  { id: 'btts', label: 'KG VAR' },
] as const satisfies readonly { id: Pick['categoryId']; label: string }[]

export type TodayLeagueCategoryId = (typeof TODAY_LEAGUE_CATEGORIES)[number]['id']

/**
 * "Diğer kategoriler" bölümü: her baraj / alt tür ayrı satırdır, tek yüzdede birleştirilmez.
 * Etiket "Kategori · baraj"; sıra bu listedir.
 */
export const TODAY_LEAGUE_OTHER_CATEGORIES = [
  { id: 'sh05', label: '2Y 0.5 ÜST' },
  { id: 'cards35', label: 'KART · 3.5 ÜST' },
  { id: 'cards45', label: 'KART · 4.5 ÜST' },
  { id: 'corners85', label: 'KORNER · 8.5 ÜST' },
  { id: 'corners95', label: 'KORNER · 9.5 ÜST' },
  { id: 'corners105', label: 'KORNER · 10.5 ÜST' },
  { id: 'over35', label: 'BOL GOL · 3.5 ÜST' },
  { id: 'over45', label: 'BOL GOL · 4.5 ÜST' },
  { id: 'ht15', label: 'BOL GOL · İY 1.5 ÜST' },
  { id: 'homeWin15', label: 'TARAF & GOL · EV & 1.5 ÜST' },
  { id: 'homeWin25', label: 'TARAF & GOL · EV & 2.5 ÜST' },
  { id: 'awayWin15', label: 'TARAF & GOL · DEP & 1.5 ÜST' },
  { id: 'awayWin25', label: 'TARAF & GOL · DEP & 2.5 ÜST' },
  { id: 'over25btts', label: '2.5 ÜST & KG VAR' },
] as const satisfies readonly { id: Pick['categoryId']; label: string }[]

export type TodayLeagueOtherCategoryId = (typeof TODAY_LEAGUE_OTHER_CATEGORIES)[number]['id']

export interface TodayLeagueOtherLine {
  id: TodayLeagueOtherCategoryId
  label: string
  cell: TodayLeagueCell
}

export interface TodayLeagueCell {
  /** Sonuçlanmış (tuttu + tutmadı) liste kaydı */
  decided: number
  won: number
  /** decided 0 ise null */
  rate: number | null
}

export interface TodayLeagueRow {
  name: string
  /** Bugün listede olan maç sayısı (bu ligde) */
  todayMatches: number
  cells: Record<TodayLeagueCategoryId, TodayLeagueCell>
  /** Diğer kategoriler: yalnız kaydı olan (N > 0) baraj / alt tür satırları, TODAY_LEAGUE_OTHER_CATEGORIES sırasıyla */
  others: TodayLeagueOtherLine[]
}

export const TODAY_LEAGUES_TITLE = '📊 BUGÜNÜN LİGLERİ · geçmiş listeleme sonuçları'
export const TODAY_LEAGUES_FOOTER = 'Bu oranlar bizim geçmiş listelerimizde gerçekleşme sıklığıdır; olasılık ya da tavsiye değildir. 18+'
export const NO_RECORD_TEXT = 'henüz kayıt yok'
export const MAIN_SECTION_TITLE = 'ANA KATEGORİLER'
export const OTHER_SECTION_TITLE = 'DİĞER KATEGORİLER'
/** Diğer kategorilerde hiç kaydı olmayan lig */
export const NO_OTHER_RECORD_TEXT = 'kayıt yok'

/**
 * Günün kategori listeleri: maç kimliği → listelendiği kategoriler (her kategoride yüzde sırasıyla ilk 15).
 * AppContext'teki liste kuralıyla (listedCategories) aynı çağrı; ikinci bir "listelendi" tanımı yoktur.
 */
export function listedCategoriesOf(dayMatches: Match[], thresholds: Thresholds, marketConflictLimit?: number): Map<string, CategoryId[]> {
  return listedCategoriesByMatch(analyzeDay(dayMatches, thresholds, 'percent', marketConflictLimit))
}

/** Günün listesine (herhangi bir kategoride, yüzde sırasıyla ilk 15) giren maçlar; AppContext'teki liste kuralıyla aynı */
export function listedMatchesOf(dayMatches: Match[], thresholds: Thresholds, marketConflictLimit?: number): Match[] {
  const listed = listedCategoriesOf(dayMatches, thresholds, marketConflictLimit)
  return dayMatches.filter((m) => listed.has(m.id))
}

/**
 * Bugün listelenen maçların ligleri (bugünkü listelenen maç sayısına göre azalan, sonra ada göre) ve her ligde
 * ana 3 kategori ile diğer kategorilerin (baraj / alt tür ayrı) bütün zamanlardaki sonuçlanmış liste kayıtları. `matches`, kayıtların maçlarını içermelidir;
 * maç kaydı bulunmayan liste kaydı hiçbir lige sayılmaz.
 */
export function buildTodayLeagues(listedToday: Match[], picks: Pick[], matches: Match[]): TodayLeagueRow[] {
  const todayCount = new Map<string, number>()
  for (const m of listedToday) {
    const name = leagueNameOf(m)
    todayCount.set(name, (todayCount.get(name) ?? 0) + 1)
  }
  const leagueById = new Map(matches.map((m) => [m.id, leagueNameOf(m)]))
  for (const m of listedToday) leagueById.set(m.id, leagueNameOf(m))

  const emptyCell = (): TodayLeagueCell => ({ decided: 0, won: 0, rate: null })
  const all = [...TODAY_LEAGUE_CATEGORIES, ...TODAY_LEAGUE_OTHER_CATEGORIES]
  const counts = new Map<string, Map<string, TodayLeagueCell>>(
    [...todayCount.keys()].map((name) => [name, new Map(all.map((c) => [c.id as string, emptyCell()]))]),
  )

  for (const p of picks) {
    if (p.outcome !== 'won' && p.outcome !== 'lost') continue
    const name = leagueById.get(p.matchId)
    const cell = name === undefined ? undefined : counts.get(name)?.get(p.categoryId)
    if (!cell) continue
    cell.decided++
    if (p.outcome === 'won') cell.won++
  }
  for (const byCategory of counts.values())
    for (const cell of byCategory.values()) cell.rate = cell.decided > 0 ? (cell.won / cell.decided) * 100 : null

  const rows: TodayLeagueRow[] = [...todayCount].map(([name, n]) => {
    const byCategory = counts.get(name)!
    return {
      name,
      todayMatches: n,
      cells: Object.fromEntries(TODAY_LEAGUE_CATEGORIES.map((c) => [c.id, byCategory.get(c.id)!])) as TodayLeagueRow['cells'],
      others: TODAY_LEAGUE_OTHER_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        cell: byCategory.get(c.id)!,
      })).filter((l) => l.cell.decided > 0),
    }
  })

  return rows.sort((a, b) => b.todayMatches - a.todayMatches || a.name.localeCompare(b.name, 'en'))
}

// Sayının okunuşunun son sözcüğüne göre bulunma eki: 1'de, 3'te, 6'da, 40'ta, 100'de …
const ONES = ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da']
const TENS = ['', 'da', 'de', 'da', 'ta', 'de', 'ta', 'te', 'de', 'da']

/** "34'te", "10'da", "1'de" */
export function locative(n: number): string {
  const v = Math.abs(Math.trunc(n))
  let suffix: string
  if (v === 0) suffix = 'da'
  else if (v % 10 !== 0) suffix = ONES[v % 10]
  else if (v % 100 !== 0) suffix = TENS[(v / 10) % 10]
  else if (v % 1000 !== 0)
    suffix = 'de' // yüz
  else if (v % 1_000_000 !== 0)
    suffix = 'de' // bin
  else suffix = 'da' // milyon
  return `${v}'${suffix}`
}

/** "34'te 21 tuttu · %61,8" ya da "henüz kayıt yok" */
export const cellText = (cell: TodayLeagueCell): string =>
  cell.decided === 0 ? NO_RECORD_TEXT : `${locative(cell.decided)} ${cell.won} tuttu · ${formatRate(cell.rate)}`

/** Telegram'a yapıştırılacak düz metin: ana ve diğer kategoriler ayrı başlıklarla */
export function todayLeaguesText(rows: TodayLeagueRow[]): string {
  const main = rows.map((row) => [`⚽ ${row.name}`, ...TODAY_LEAGUE_CATEGORIES.map((c) => `${c.label}: ${cellText(row.cells[c.id])}`)].join('\n'))
  const other = rows.map((row) =>
    [`⚽ ${row.name}`, ...(row.others.length > 0 ? row.others.map((l) => `${l.label}: ${cellText(l.cell)}`) : [NO_OTHER_RECORD_TEXT])].join('\n'),
  )
  return [TODAY_LEAGUES_TITLE, MAIN_SECTION_TITLE, ...main, OTHER_SECTION_TITLE, ...other, TODAY_LEAGUES_FOOTER].join('\n\n')
}
