import { LEAGUE_GROUPS } from '../../config/leagueGroups'
import type { Match, TeamAlias } from '../../types'
import { kickoffOf } from '../highlights/highlights'
import { matchTeams } from '../league/matching'
import { isRatioType, type RatioRow, type ShotsRow, type TeamList, type TeamListType, TEAM_LIST_TYPES } from './types'

// Takım listesi satırlarını maçlara bağlar. Takım adı eşleşmesi lig tablosuyla AYNI kuraldır
// (matchTeams: takma ad, tam eşleşme, tek anlamlı normalize eşleşme); yalnızca takma adlar ayrı
// tablodadır (teamListAliases), çünkü kaynak sitenin yazımı lig tablosununkinden farklı olabilir.

/** Takım listelerinin kapsamı: yalnızca beş büyük lig */
export const TEAM_LIST_LEAGUES: readonly string[] = LEAGUE_GROUPS.find((g) => g.id === 'big5')!.leagues

export const isTeamListLeague = (league: string | undefined): league is string => league !== undefined && TEAM_LIST_LEAGUES.includes(league)

/**
 * Bir tür ve lig için kullanılacak liste. before verilirse ondan ÖNCE yapıştırılmış son liste
 * (dondurma: maçtan sonra yapıştırılan liste kullanılmaz), verilmezse en son yapıştırılan liste.
 */
export function listFor(lists: readonly TeamList[], type: TeamListType, league: string, before?: Date): TeamList | null {
  let best: TeamList | null = null
  for (const list of lists) {
    if (list.type !== type || list.league !== league) continue
    const at = Date.parse(list.pastedAt)
    if (Number.isNaN(at) || (before && at >= before.getTime())) continue
    if (!best || at > Date.parse(best.pastedAt)) best = list
  }
  return best
}

export interface ListedTeam {
  side: 'home' | 'away'
  /** Maçtaki (CSV) takım adı */
  csvTeam: string
  list: TeamList
  row: RatioRow | ShotsRow
}

export interface MatchListing {
  /** Maç için kullanılabilen listeler (kapsam): liste var ama takım yoksa "listede değil" demektir */
  lists: TeamList[]
  /** Maçın takımlarının bu listelerdeki satırları */
  listed: ListedTeam[]
}

const EMPTY: MatchListing = { lists: [], listed: [] }

/**
 * Maçın iki takımının listelerdeki satırları. Beş büyük lig dışında boş.
 * Oran listelerinde satır yalnızca sıradaki maç günü kartın maç günüyse (Match.date) sayılır;
 * şut listesinde tarih yoktur, lig + takım yeter.
 * before: yalnızca bu andan önce yapıştırılmış listeler (dondurmada maçın başlama anı).
 */
export function matchListing(match: Match, dayMatches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], before?: Date): MatchListing {
  if (!isTeamListLeague(match.league) || lists.length === 0) return EMPTY
  const league = match.league
  const available = TEAM_LIST_TYPES.map((type) => listFor(lists, type, league, before)).filter((l): l is TeamList => l !== null)
  if (available.length === 0) return EMPTY
  // Normalize eşleşmenin tek anlamlı olup olmadığı, ligin o günkü takımlarıyla denetlenir (form satırıyla aynı).
  const leagueTeams = [...new Set([...dayMatches.filter((m) => m.league === league).flatMap((m) => [m.home, m.away]), match.home, match.away])]
  const leagueAliases = aliases.filter((a) => a.league === league)
  const listed: ListedTeam[] = []
  for (const list of available) {
    const matched = matchTeams<RatioRow | ShotsRow>(league, leagueTeams, list.rows, leagueAliases)
    for (const [side, csvTeam] of [['home', match.home], ['away', match.away]] as const) {
      const row = matched.find((m) => m.csvTeam === csvTeam)?.row
      if (!row) continue
      if (isRatioType(list.type) && (row as RatioRow).nextMatch !== match.date) continue
      listed.push({ side, csvTeam, list, row })
    }
  }
  return { lists: available, listed }
}

/** no-team: hiçbir CSV takımıyla eşleşmedi. no-match: takım bulundu ama sıradaki maç gününde verimizde maçı yok. */
export type UnmatchedReason = 'no-team' | 'no-match'

export const UNMATCHED_TEXT: Record<UnmatchedReason, string> = {
  'no-team': 'takım adı bulunamadı',
  'no-match': 'hiçbir maçla eşleşmedi',
}

export interface UnmatchedRow {
  team: string
  reason: UnmatchedReason
}

/**
 * Yapıştırma ekranı ve kayıtlı liste için: hiçbir maça bağlanamayan satırlar.
 * leagueMatches: listenin ligindeki bilinen bütün maçlar.
 */
export function unmatchedRows(list: TeamList, leagueMatches: readonly Match[], aliases: readonly TeamAlias[]): UnmatchedRow[] {
  const own = leagueMatches.filter((m) => m.league === list.league)
  const leagueTeams = [...new Set(own.flatMap((m) => [m.home, m.away]))]
  const matched = matchTeams<RatioRow | ShotsRow>(
    list.league,
    leagueTeams,
    list.rows,
    aliases.filter((a) => a.league === list.league),
  )
  const csvTeamsOf = new Map<RatioRow | ShotsRow, string[]>()
  for (const m of matched) if (m.row) csvTeamsOf.set(m.row, [...(csvTeamsOf.get(m.row) ?? []), m.csvTeam])
  const out: UnmatchedRow[] = []
  for (const row of list.rows) {
    const teams = csvTeamsOf.get(row)
    if (!teams) {
      out.push({ team: row.team, reason: 'no-team' })
      continue
    }
    if (isRatioType(list.type)) {
      const day = (row as RatioRow).nextMatch
      if (!own.some((m) => m.date === day && (teams.includes(m.home) || teams.includes(m.away)))) out.push({ team: row.team, reason: 'no-match' })
    }
  }
  return out
}

/** Maçın başlama anı (dondurmada "maçtan önceki son liste" için); saat bilinmiyorsa null */
export const listCutoff = (match: Pick<Match, 'date' | 'time'>): Date | null => kickoffOf(match)
