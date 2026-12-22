import type { LeagueTableSnapshot, Match, TeamAlias } from '../../types'
import { verifiedTableRows } from '../league/standing'
import type { LeagueSummary } from './leagueSummary'
import type { StatLineInput } from './statLines'

/**
 * ÖNE ÇIKAN VERİLER satır üreticisinin girdisi: admin sekmesi ve üye paketi AYNI yoldan kurar.
 * Son 5 maç: maçtan önceki doğrulanmış lig tablosu satırı (engelliyse kullanılmaz). Lig özeti: maçın ligine ait kayıt.
 */
export function statLineInputsOf(dayMatches: Match[], snapshots: LeagueTableSnapshot[], aliases: TeamAlias[], summary: LeagueSummary | null): StatLineInput[] {
  return dayMatches.map((match) => {
    const rows = verifiedTableRows(match, dayMatches, snapshots, aliases)
    const last5 = (r: typeof rows.home) => (r && r.blocked === null ? (r.row.last5 ?? null) : null)
    return { match, last5: { home: last5(rows.home), away: last5(rows.away) }, summary: (match.league && summary?.leagues[match.league]) || null }
  })
}
