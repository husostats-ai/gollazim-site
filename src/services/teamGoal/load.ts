import type { LeagueTableSnapshot, Match, TeamAlias } from '../../types'
import { leagueRepo, matchesRepo, resultsRepo } from '../data'
import { buildTeamGoalPool, teamGoalInfo, type TeamGoalInfo, type TeamGoalPoolMatch, type TeamsByLeague } from './info'

/** Takım golü bilgisinin girdisi: havuz ve maçın kendi endeksi için tablo geçmişi, takma adlar, ligin CSV takımları */
export interface TeamGoalData {
  pool: TeamGoalPoolMatch[]
  snapshots: LeagueTableSnapshot[]
  aliases: TeamAlias[]
  teamsByLeague: TeamsByLeague
}

/** Skoru girilmiş bütün maçlardan havuzu kurar (yalnızca tamamlanan maçların kayıtları okunur). */
export async function loadTeamGoalData(): Promise<TeamGoalData> {
  const [results, snapshots, aliases, teamsByLeague] = await Promise.all([resultsRepo.listAll(), leagueRepo.listSnapshots(), leagueRepo.listAliases(), matchesRepo.listTeamsByLeague()])
  const completed = results.filter((r) => r.status === 'completed' && r.ftHome !== null && r.ftAway !== null)
  const matches = await matchesRepo.getMany(completed.map((r) => r.matchId))
  return { pool: buildTeamGoalPool(matches, completed, snapshots, aliases, teamsByLeague), snapshots, aliases, teamsByLeague }
}

export const teamGoalInfoFor = (match: Match, data: TeamGoalData): TeamGoalInfo | null => teamGoalInfo(match, data.pool, data.snapshots, data.aliases, data.teamsByLeague)
