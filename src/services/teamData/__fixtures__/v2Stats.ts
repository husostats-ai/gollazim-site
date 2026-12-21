import type { Match, MatchTeamExtras, TeamApiStats } from '../../../types'

// Bir tarafın v2 alanları: maç sayısı n, 2.5 ÜST / KG / kale kapatma sayıları, gol, ilk yarı yüzdeleri, 15 dk dilimleri
const nulls = { failedToScorePct: null, cleanSheetPct: null, scoredPct: null, concededPct: null, scoredAvg: null, concededAvg: null, scored: null, conceded: null }
const noRates = { played: null, over25: { count: null, percent: null }, btts: { count: null, percent: null }, cleanSheet: { count: null, percent: null } }
const noMinutes = { recorded: null, scored: [], conceded: [] }
export function statsFor(side: 'home' | 'away', v: { n: number; over25: number; btts: number; cs: number; gf: number; ga: number; fhFor: number; fhAgainst: number; recorded: number; scored: number[]; conceded: number[] }): TeamApiStats {
  const rates = { played: v.n, over25: { count: v.over25, percent: 0 }, btts: { count: v.btts, percent: 0 }, cleanSheet: { count: v.cs, percent: 0 } }
  return {
    homeAway: { home: side === 'home' ? { played: v.n, scored: v.gf, conceded: v.ga, source: 'table' } : null, away: side === 'away' ? { played: v.n, scored: v.gf, conceded: v.ga, source: 'table' } : null },
    firstHalf: { overall: nulls, home: side === 'home' ? { ...nulls, scoredPct: v.fhFor, concededPct: v.fhAgainst } : nulls, away: side === 'away' ? { ...nulls, scoredPct: v.fhFor, concededPct: v.fhAgainst } : nulls },
    minutes15: { buckets: ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90'], overall: noMinutes, home: side === 'home' ? { recorded: v.recorded, scored: v.scored, conceded: v.conceded } : noMinutes, away: side === 'away' ? { recorded: v.recorded, scored: v.scored, conceded: v.conceded } : noMinutes },
    rates: { overall: noRates, home: side === 'home' ? rates : noRates, away: side === 'away' ? rates : noRates },
    homeForm: null,
    awayForm: null,
  }
}
export const HOME = { n: 12, over25: 7, btts: 6, cs: 3, gf: 20, ga: 11, fhFor: 58, fhAgainst: 33, recorded: 12, scored: [2, 3, 4, 3, 4, 4], conceded: [1, 2, 2, 1, 2, 3] }
export const AWAY = { n: 11, over25: 5, btts: 4, cs: 2, gf: 13, ga: 15, fhFor: 45, fhAgainst: 55, recorded: 11, scored: [1, 1, 2, 3, 2, 4], conceded: [2, 1, 3, 2, 3, 4] }
/** Maçın takım verisi: ev sahibinin ev, deplasmanın dış saha v2 alanları (isteğe bağlı düzeltmeyle) */
export const matchOf = (home = HOME, away = AWAY, edit?: (e: MatchTeamExtras) => void): Pick<Match, 'teamExtras'> => {
  const teamExtras: MatchTeamExtras = { at: '2026-12-21T03:15:06.000Z', home: { stats: statsFor('home', home) }, away: { stats: statsFor('away', away) } }
  edit?.(teamExtras)
  return { teamExtras }
}
