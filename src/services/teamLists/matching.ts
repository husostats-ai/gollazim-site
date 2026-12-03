import { LEAGUE_GROUPS } from '../../config/leagueGroups'
import type { Match, TeamAlias } from '../../types'
import { kickoffOf } from '../highlights/highlights'
import { matchTeams, normalizeTeam } from '../league/matching'
import { type RateRow, type ShotsRow, type TeamList, type TeamListType, TEAM_LIST_TYPES } from './types'

// Takım listesi satırlarını maçlara bağlar: lig + takım adı (listeler ligin tamamını içerir, tarih yoktur).
// Takım adı eşleşmesi lig tablosuyla AYNI kuraldır (matchTeams: takma ad, tam eşleşme, tek anlamlı
// normalize eşleşme; FC/AFC farkı normalizasyonla tolere edilir). Takma adlar ayrı tablodadır
// (teamListAliases), çünkü kaynak sitenin yazımı lig tablosununkinden farklı olabilir.

/** Takım listelerinin kapsamı: yalnızca beş büyük lig */
export const TEAM_LIST_LEAGUES: readonly string[] = LEAGUE_GROUPS.find((g) => g.id === 'big5')!.leagues

export const isTeamListLeague = (league: string | undefined): league is string => league !== undefined && TEAM_LIST_LEAGUES.includes(league)

/**
 * Bir tür ve lig için kullanılacak liste. before verilirse ondan ÖNCE yapıştırılmış son liste
 * (maçtan sonra yapıştırılan liste kullanılmaz), verilmezse en son yapıştırılan liste.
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
  row: RateRow | ShotsRow
}

export interface MatchListing {
  /** Maç için kullanılabilen listeler (kapsam): liste var ama takım yoksa "listede değil" demektir */
  lists: TeamList[]
  /** Maçın takımlarının bu listelerdeki satırları */
  listed: ListedTeam[]
}

const EMPTY: MatchListing = { lists: [], listed: [] }

/**
 * Maçın iki takımının listelerdeki satırları (lig + takım adı). Beş büyük lig dışında boş.
 * before: yalnızca bu andan önce yapıştırılmış listeler (maçın başlama anı).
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
    const matched = matchTeams<RateRow | ShotsRow>(league, leagueTeams, list.rows, leagueAliases)
    for (const [side, csvTeam] of [['home', match.home], ['away', match.away]] as const) {
      const row = matched.find((m) => m.csvTeam === csvTeam)?.row
      if (row) listed.push({ side, csvTeam, list, row })
    }
  }
  return { lists: available, listed }
}

/** no-team: verideki hiçbir takıma benzemiyor. ambiguous: birden çok takıma ya da takma adı olan bir takıma denk geliyor. */
export type UnmatchedReason = 'no-team' | 'ambiguous'

export const UNMATCHED_TEXT: Record<UnmatchedReason, string> = {
  'no-team': 'takım adı bulunamadı',
  ambiguous: 'birden çok aday var (belirsiz)',
}

export interface RowMatch {
  team: string
  /** Eşleşen CSV takımı; yoksa null */
  csvTeam: string | null
  reason?: UnmatchedReason
}

/**
 * Yapıştırma ekranı ve kayıtlı liste için: her satırın verideki (CSV) takımla eşleşmesi.
 * csvTeams: listenin ligindeki bilinen bütün takımlar.
 */
export function rowMatches(list: Pick<TeamList, 'league' | 'rows'>, csvTeams: readonly string[], aliases: readonly TeamAlias[]): RowMatch[] {
  const matched = matchTeams<RateRow | ShotsRow>(
    list.league,
    [...csvTeams],
    list.rows,
    aliases.filter((a) => a.league === list.league),
  )
  const csvOf = new Map<RateRow | ShotsRow, string>()
  for (const m of matched) if (m.row && !csvOf.has(m.row)) csvOf.set(m.row, m.csvTeam)
  const csvNorms = new Set(csvTeams.map(normalizeTeam))
  return list.rows.map((row) => {
    const csvTeam = csvOf.get(row)
    if (csvTeam !== undefined) return { team: row.team, csvTeam }
    return { team: row.team, csvTeam: null, reason: csvNorms.has(normalizeTeam(row.team)) ? 'ambiguous' : 'no-team' }
  })
}

/** Maçın başlama anı (maçtan önceki son liste için); saat bilinmiyorsa null */
export const listCutoff = (match: Pick<Match, 'date' | 'time'>): Date | null => kickoffOf(match)
