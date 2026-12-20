import { LEAGUE_GROUPS } from '../../config/leagueGroups'
import type { Match, TeamAlias } from '../../types'
import { kickoffOf } from '../highlights/highlights'
import { ageGroup, NOT_IN_TABLE, normalizeTeam } from '../league/matching'
import { type RateRow, type ShotsRow, type TeamList, type TeamListType, TEAM_LIST_TYPES } from './types'

// Takım listesi satırlarını maçlara bağlar: lig + takım adı (listeler ligin tamamını içerir, tarih yoktur).
// Eşleştirme sırası her liste türünde aynıdır ve bir listenin yazımı diğerini etkilemez:
//   1) satırdaki ad (önce görünen ad, sonra varsa resim alt metnindeki yazım) verideki (CSV) bir takımla
//      tam ya da tek anlamlı normalize eşleşiyorsa o takım (iki yazım farklı takımlara uyarsa belirsiz)
//      (FC/AFC, aksan, kesme işareti farkı normalizasyonla tolere edilir);
//   2) eşleşmiyorsa takma ad: "kaynaktaki yazım -> CSV takımı" (lig içinde); hedef de 1. adımdan geçer;
//   3) yoksa eşleşmez, nedeni yazılır.
// Takma adlar lig tablosununkinden ayrı tablodadır (teamListAliases). Eski kayıtların kimliği
// "lig|CSV takımı" idi; alanları (csvTeam, tableTeam) aynı anlamda olduğu için olduğu gibi çalışır.

/** Takım listelerinin kapsamı: yalnızca beş büyük lig */
export const TEAM_LIST_LEAGUES: readonly string[] = LEAGUE_GROUPS.find((g) => g.id === 'big5')!.leagues

export const isTeamListLeague = (league: string | undefined): league is string => league !== undefined && TEAM_LIST_LEAGUES.includes(league)

/** API takım verisinden üretilen listelerin kaynağı: 2.5 ÜST ve kalesini kapatma, açık bütün liglerde (şut yok) */
export const API_TEAM_LIST_SOURCE = 'API'

/** Maç için liste aranır mı: beş büyük lig ya da ligde API listesi var */
const hasListScope = (league: string | undefined, lists: readonly TeamList[]): league is string =>
  isTeamListLeague(league) || (league !== undefined && lists.some((l) => l.league === league && l.source === API_TEAM_LIST_SOURCE))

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
 * no-team: verideki hiçbir takıma uymuyor (takma ad da yok). ambiguous: ad verideki birden çok takıma
 * uyuyor ya da aynı yazımın takma adları farklı takımları gösteriyor. shared: verideki aynı takıma bu
 * listede başka bir satır da bağlandı (daha güçlü eşleşme ona gitti ya da eşitler).
 */
export type UnmatchedReason = 'no-team' | 'ambiguous' | 'shared'

export const UNMATCHED_REASONS: readonly UnmatchedReason[] = ['no-team', 'ambiguous', 'shared']

export const UNMATCHED_TEXT: Record<UnmatchedReason, string> = {
  'no-team': 'takım adı bulunamadı',
  ambiguous: 'verideki birden çok takıma uyuyor (belirsiz)',
  shared: 'verideki aynı takıma başka bir satır da bağlandı',
}

/** exact: adlar aynı; normalized: ekler/aksanlar atılınca aynı; alias: kaynaktaki yazım için kayıtlı takma ad */
export type RowMatchKind = 'exact' | 'normalized' | 'alias'

export interface ResolvedRow<R extends { team: string }> {
  row: R
  /** Eşleşen CSV takımı; yoksa null */
  csvTeam: string | null
  kind?: RowMatchKind
  reason?: UnmatchedReason
}

/** Takma ad kimliği: lig + kaynaktaki yazım (bir CSV takımının birden çok yazımı olabilir) */
export const teamListAliasId = (league: string, tableTeam: string): string => `${league}|yazım:${tableTeam}`

const sameText = (a: string, b: string): boolean => a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr')
const keyOf = (name: string) => `${normalizeTeam(name)}|${ageGroup(name) ?? ''}`
/** İki yazım aynı mı (takma ad aramasında) */
export const sameSpelling = (a: string, b: string): boolean => sameText(a, b) || (normalizeTeam(a) !== '' && keyOf(a) === keyOf(b))

/** 1. adım: ad -> CSV takımı (tam ya da tek anlamlı normalize; yaş grubu eki aynı olmalı) */
function directResolver(csvTeams: readonly string[]) {
  const teams = [...new Set(csvTeams)]
  const byKey = new Map<string, string[]>()
  for (const team of teams) if (normalizeTeam(team) !== '') byKey.set(keyOf(team), [...(byKey.get(keyOf(team)) ?? []), team])
  return (name: string): { csvTeam: string | null; kind?: RowMatchKind; reason?: UnmatchedReason } => {
    const exact = teams.filter((t) => sameText(t, name))
    if (exact.length === 1) return { csvTeam: exact[0], kind: 'exact' }
    if (normalizeTeam(name) === '') return { csvTeam: null, reason: 'no-team' }
    const candidates = byKey.get(keyOf(name)) ?? []
    if (candidates.length === 1) return { csvTeam: candidates[0], kind: 'normalized' }
    return { csvTeam: null, reason: candidates.length > 1 ? 'ambiguous' : 'no-team' }
  }
}

const RANK: Record<RowMatchKind, number> = { exact: 0, normalized: 1, alias: 2 }

/**
 * Listenin satırlarını verideki takımlara bağlar (kart, dondurma ve yapıştırma ekranı aynı fonksiyonu
 * kullanır). Verideki bir takıma en çok bir satır bağlanır: çakışmada daha güçlü eşleşme kalır, eşitse
 * hiçbiri bağlanmaz ("shared").
 */
export function resolveRows<R extends { team: string; altTeam?: string }>(league: string, csvTeams: readonly string[], rows: readonly R[], aliases: readonly TeamAlias[]): ResolvedRow<R>[] {
  const direct = directResolver(csvTeams)
  const leagueAliases = aliases.filter((a) => a.league === league && a.csvTeam !== NOT_IN_TABLE)
  const resolved: ResolvedRow<R>[] = rows.map((row) => {
    // Görünen ad önce, resim alt metnindeki yazım (varsa) sonra; ikisi farklı takımlara uyarsa belirsiz.
    const spellings = row.altTeam ? [row.team, row.altTeam] : [row.team]
    const directs = spellings.map(direct)
    const found = [...new Set(directs.flatMap((d) => (d.csvTeam ? [d.csvTeam] : [])))]
    if (found.length === 1) return { row, ...directs.find((d) => d.csvTeam)! }
    if (found.length > 1) return { row, csvTeam: null, reason: 'ambiguous' }
    const targets = new Set<string>()
    for (const alias of leagueAliases) {
      if (!spellings.some((name) => sameSpelling(alias.tableTeam, name))) continue
      const target = direct(alias.csvTeam).csvTeam
      if (target) targets.add(target)
    }
    if (targets.size === 1) return { row, csvTeam: [...targets][0], kind: 'alias' }
    if (targets.size > 1) return { row, csvTeam: null, reason: 'ambiguous' }
    return { row, csvTeam: null, reason: directs.some((d) => d.reason === 'ambiguous') ? 'ambiguous' : 'no-team' }
  })
  const claims = new Map<string, number[]>()
  resolved.forEach((r, i) => r.csvTeam && claims.set(r.csvTeam, [...(claims.get(r.csvTeam) ?? []), i]))
  for (const indexes of claims.values()) {
    if (indexes.length < 2) continue
    const best = Math.min(...indexes.map((i) => RANK[resolved[i].kind!]))
    const winners = indexes.filter((i) => RANK[resolved[i].kind!] === best)
    for (const i of indexes) if (winners.length > 1 || i !== winners[0]) resolved[i] = { row: resolved[i].row, csvTeam: null, reason: 'shared' }
  }
  return resolved
}

/**
 * Maçın iki takımının listelerdeki satırları (lig + takım adı). Beş büyük lig dışında yalnızca API listeleri vardır.
 * before: yalnızca bu andan önce yapıştırılmış listeler (maçın başlama anı).
 */
export function matchListing(match: Match, dayMatches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], before?: Date): MatchListing {
  if (lists.length === 0 || !hasListScope(match.league, lists)) return EMPTY
  const league = match.league
  const available = TEAM_LIST_TYPES.map((type) => listFor(lists, type, league, before)).filter((l): l is TeamList => l !== null)
  if (available.length === 0) return EMPTY
  // Normalize eşleşmenin tek anlamlı olup olmadığı, ligin o günkü takımlarıyla denetlenir (form satırıyla aynı).
  const leagueTeams = [...new Set([...dayMatches.filter((m) => m.league === league).flatMap((m) => [m.home, m.away]), match.home, match.away])]
  const listed: ListedTeam[] = []
  for (const list of available) {
    const resolved = resolveRows<RateRow | ShotsRow>(league, leagueTeams, list.rows, aliases)
    for (const [side, csvTeam] of [['home', match.home], ['away', match.away]] as const) {
      const row = resolved.find((r) => r.csvTeam === csvTeam)?.row
      if (row) listed.push({ side, csvTeam, list, row })
    }
  }
  return { lists: available, listed }
}

export interface RowMatch {
  team: string
  /** Eşleşen CSV takımı; yoksa null */
  csvTeam: string | null
  kind?: RowMatchKind
  reason?: UnmatchedReason
}

/**
 * Yapıştırma ekranı ve kayıtlı liste için: her satırın verideki (CSV) takımla eşleşmesi. Okuma anında
 * hesaplanır (kayıtta saklanmaz): kural ya da takma ad değişince kayıtlı listeler yeniden yapıştırılmadan
 * yeni eşleşmeyi kullanır. csvTeams: listenin ligindeki bilinen bütün takımlar.
 */
export function rowMatches(list: Pick<TeamList, 'league' | 'rows'>, csvTeams: readonly string[], aliases: readonly TeamAlias[]): RowMatch[] {
  return resolveRows<RateRow | ShotsRow>(list.league, csvTeams, list.rows, aliases).map(({ row, csvTeam, kind, reason }) =>
    csvTeam ? { team: row.team, csvTeam, kind } : { team: row.team, csvTeam: null, reason },
  )
}

/** Maçın başlama anı (maçtan önceki son liste için); saat bilinmiyorsa null */
export const listCutoff = (match: Pick<Match, 'date' | 'time'>): Date | null => kickoffOf(match)
