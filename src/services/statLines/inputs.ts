import type { LeagueTableSnapshot, Match, TeamAlias } from '../../types'
import { matchForms, verifiedTableRows, type TeamForm } from '../league/standing'
import { memberTeamOf } from '../teamData/memberTeam'
import type { TeamList } from '../teamLists/types'
import type { LeagueSummary } from './leagueSummary'
import type { StatLineInput } from './statLines'

/**
 * ÖNE ÇIKAN VERİLER satır üreticisinin girdisi: admin bölümü ve üye paketi AYNI yoldan kurar.
 * Kart (card): maçın üye kartında yazan değerler, paket kurucusuyla aynı kaynaktan (memberTeamOf ve doğrulanmış form
 * satırı); yalnızca maç başına sınırda satır seçmek için.
 * Son 5 maç: maçtan önceki doğrulanmış lig tablosu satırı (engelliyse kullanılmaz). Lig özeti: maçın ligine ait kayıt.
 */
export function statLineInputsOf(dayMatches: Match[], snapshots: LeagueTableSnapshot[], aliases: TeamAlias[], summary: LeagueSummary | null, teamLists: readonly TeamList[], teamListAliases: readonly TeamAlias[]): StatLineInput[] {
  const formOf = (f: TeamForm | null) => (f && f.blocked === null ? { last: f.last5, cs: f.cs } : null)
  return dayMatches.map((match) => {
    const rows = verifiedTableRows(match, dayMatches, snapshots, aliases)
    const last5 = (r: typeof rows.home) => (r && r.blocked === null ? (r.row.last5 ?? null) : null)
    const forms = matchForms(match, dayMatches, snapshots, aliases)
    // Logo satır seçimini etkilemez
    const card = { team: memberTeamOf(match, dayMatches, teamLists, teamListAliases, { logos: false }), form: { home: formOf(forms.home), away: formOf(forms.away) } }
    return { match, card, last5: { home: last5(rows.home), away: last5(rows.away) }, summary: (match.league && summary?.leagues[match.league]) || null }
  })
}
