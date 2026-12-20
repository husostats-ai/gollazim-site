import { leagueRepo, matchesRepo, settingsRepo, teamListsRepo } from '../data'
import { parseTeamDataFile, planTeamData, type TeamDataPlan } from './apiTeamData'

export interface TeamDataSummary {
  fileName: string
  date: string
  leagues: number
  teams: number
  matched: number
  /** Dosyada olup admin'de eşleşmeyen maçlar: "Ev - Dep (lig)" */
  unmatched: string[]
  /** Admin'de olup dosyada olmayan maçlar: elle tablo / eski kaynak kalır */
  adminWithout: string[]
  /** Kesin örneklemi çıkmayan (iç/dış tablo satırı eksik) eşlenmiş maçlar */
  noSample: string[]
  /** Normalize adla eşlenen maçlar (ad farkı) */
  renamed: string[]
}

const label = (home: string, away: string, league?: string) => `${home} - ${away}${league ? ` (${league})` : ''}`

/**
 * API takım verisi dosyasını uygular: tablo görüntüleri, güncel tablo (daha yeni elle tablo yoksa),
 * API takım listeleri ve maçların tablo kaynağı. Aynı dosya yeniden yüklenirse aynı kayıtlar üzerine yazılır.
 * İlk yüklemede "API'ye geçiş" anı ayarlara yazılır.
 */
export async function applyTeamDataFile(file: File, now = new Date()): Promise<TeamDataSummary> {
  const data = parseTeamDataFile(await file.text())
  const dayMatches = await matchesRepo.listByDate(data.tarih)
  if (dayMatches.length === 0) throw new Error(`Takım verisi ${data.tarih} için; bu günün maçları admin'de yok. Önce günün CSV dosyasını yükleyin.`)
  const appliedAt = now.toISOString()
  const plan: TeamDataPlan = planTeamData(data, dayMatches, appliedAt)
  await leagueRepo.saveApiTables(plan.tables, plan.snapshots)
  for (const list of plan.lists) await teamListsRepo.save(list)
  await Promise.all([...plan.sources].map(([id, tableSource]) => matchesRepo.update(id, { tableSource })))
  if (plan.matched.length > 0 && !(await settingsRepo.getTableApiSince())) await settingsRepo.setTableApiSince(appliedAt)
  return {
    fileName: file.name,
    date: data.tarih,
    leagues: new Set(plan.snapshots.map((s) => s.league)).size,
    teams: plan.teamCount,
    matched: plan.matched.length,
    unmatched: plan.unmatched.map((m) => label(m.ev.ad, m.dep.ad, m.lig)),
    adminWithout: plan.adminWithout.map((m) => label(m.home, m.away, m.league)),
    noSample: plan.matched.filter(({ match }) => plan.sources.get(match.id)?.sample == null).map(({ match }) => label(match.home, match.away, match.league)),
    renamed: plan.matched.filter((m) => m.how === 'normalize').map(({ file: f, match }) => `${label(match.home, match.away)} ← API: ${label(f.ev.ad, f.dep.ad)}`),
  }
}
