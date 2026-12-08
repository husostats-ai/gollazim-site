import type { Match, Pick, Thresholds } from '../../types'
import { analyzeDay, listedCategoriesByMatch } from '../analysis/engine'
import { formatRate } from '../../utils/format'
import { leagueNameOf } from './leagueStats'

// "Bugünün ligleri" (yalnızca admin İstatistik sayfası; okur, hiçbir kaydı değiştirmez).
// Bugün listelenen maçların ligleri için ana 3 kategoride bütün zamanların sonuçlanmış liste kayıtları.
// Lig anahtarı leagueNameOf ("ülke · lig adı"): CSV'nin ülke / lig sütunu ile "Ülke · Lig" yazımı tek lig sayılır.
// Yalnızca tuttu / tutmadı sayılır; sonucu girilmemiş (pending) ve değerlendirilemeyen (void) kayıtlar sayılmaz.

/** Kartta ve metinde bu sırayla; etiketler kısa yazımdır */
export const TODAY_LEAGUE_CATEGORIES = [
  { id: 'over25', label: '2.5 ÜST' },
  { id: 'btts', label: 'KG VAR' },
  { id: 'ht05', label: 'İY 0.5 ÜST' },
] as const satisfies readonly { id: Pick['categoryId']; label: string }[]

export type TodayLeagueCategoryId = (typeof TODAY_LEAGUE_CATEGORIES)[number]['id']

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
}

export const TODAY_LEAGUES_TITLE = '📊 BUGÜNÜN LİGLERİ · geçmiş listeleme sonuçları'
export const TODAY_LEAGUES_FOOTER =
  'Bu oranlar bizim geçmiş listelerimizde gerçekleşme sıklığıdır; olasılık ya da tavsiye değildir. 18+'
export const NO_RECORD_TEXT = 'henüz kayıt yok'

/** Günün listesine (herhangi bir kategoride, yüzde sırasıyla ilk 15) giren maçlar; AppContext'teki liste kuralıyla aynı */
export function listedMatchesOf(dayMatches: Match[], thresholds: Thresholds, marketConflictLimit?: number): Match[] {
  const listed = listedCategoriesByMatch(analyzeDay(dayMatches, thresholds, 'percent', marketConflictLimit))
  return dayMatches.filter((m) => listed.has(m.id))
}

/**
 * Bugün listelenen maçların ligleri (bugünkü listelenen maç sayısına göre azalan, sonra ada göre) ve her ligde
 * ana 3 kategorinin bütün zamanlardaki sonuçlanmış liste kayıtları. `matches`, kayıtların maçlarını içermelidir;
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

  const empty = (): TodayLeagueRow['cells'] =>
    Object.fromEntries(TODAY_LEAGUE_CATEGORIES.map((c) => [c.id, { decided: 0, won: 0, rate: null }])) as TodayLeagueRow['cells']
  const rows = new Map<string, TodayLeagueRow>([...todayCount].map(([name, n]) => [name, { name, todayMatches: n, cells: empty() }]))

  const ids: readonly string[] = TODAY_LEAGUE_CATEGORIES.map((c) => c.id)
  for (const p of picks) {
    if (p.outcome !== 'won' && p.outcome !== 'lost') continue
    if (!ids.includes(p.categoryId)) continue
    const name = leagueById.get(p.matchId)
    const row = name === undefined ? undefined : rows.get(name)
    if (!row) continue
    const cell = row.cells[p.categoryId as TodayLeagueCategoryId]
    cell.decided++
    if (p.outcome === 'won') cell.won++
  }
  for (const row of rows.values())
    for (const cell of Object.values(row.cells)) cell.rate = cell.decided > 0 ? (cell.won / cell.decided) * 100 : null

  return [...rows.values()].sort((a, b) => b.todayMatches - a.todayMatches || a.name.localeCompare(b.name, 'en'))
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
  else if (v % 1000 !== 0) suffix = 'de' // yüz
  else if (v % 1_000_000 !== 0) suffix = 'de' // bin
  else suffix = 'da' // milyon
  return `${v}'${suffix}`
}

/** "34'te 21 tuttu · %61,8" ya da "henüz kayıt yok" */
export const cellText = (cell: TodayLeagueCell): string =>
  cell.decided === 0 ? NO_RECORD_TEXT : `${locative(cell.decided)} ${cell.won} tuttu · ${formatRate(cell.rate)}`

/** Telegram'a yapıştırılacak düz metin */
export function todayLeaguesText(rows: TodayLeagueRow[]): string {
  const blocks = rows.map((row) =>
    [`⚽ ${row.name}`, ...TODAY_LEAGUE_CATEGORIES.map((c) => `${c.label}: ${cellText(row.cells[c.id])}`)].join('\n'),
  )
  return [TODAY_LEAGUES_TITLE, ...blocks, TODAY_LEAGUES_FOOTER].join('\n\n')
}
