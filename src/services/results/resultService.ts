import type { MatchResult, MatchStatus, Pick } from '../../types'
import { aiRepo, leagueRepo, matchesRepo, picksRepo, resultsRepo, settingsRepo, teamListsRepo, uploadsRepo } from '../data'
import { snapshotToSave } from '../analysis/scoreForecast'
import { verifiedSampleFloor } from '../league/standing'
import { frozenTeamNotes } from '../teamLists/freeze'
import { loadTeamGoalData, teamGoalInfoFor } from '../teamGoal/load'
import { buildPicksForResult } from './freeze'
import { parseScores, type ScoreDraft } from './validation'

export class ScoreValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join(' '))
  }
}

/**
 * Skoru doğrular, kaydeder ve maçın önerilerini dondurur / yeniden değerlendirir.
 * Tutarsız skor ScoreValidationError fırlatır ve hiçbir şey kaydedilmez.
 * source 'api': kayıt "API sonuçlarını içe aktar"dan geldi (kayda işaretlenir); verilmezse elle giriş.
 */
export async function saveResult(matchId: string, draft: ScoreDraft, status: MatchStatus, source?: 'api'): Promise<Pick[]> {
  const parsed = parseScores(draft, status)
  if (!parsed.ok) throw new ScoreValidationError(parsed.errors)

  const match = await matchesRepo.get(matchId)
  if (!match) throw new Error('Maç bulunamadı.')

  const now = new Date().toISOString()
  const result: MatchResult = { matchId, status, ...parsed.scores, updatedAt: now, ...(source ? { source } : {}) }
  const [dayMatches, thresholds, existing, marketConflictLimit, uploads, teamLists, teamListAliases, leagueSnapshots, leagueAliases] = await Promise.all([
    matchesRepo.listByDate(match.date),
    settingsRepo.getThresholds(),
    picksRepo.listByMatch(matchId),
    settingsRepo.getMarketConflictLimit(),
    uploadsRepo.list(),
    teamListsRepo.list(),
    teamListsRepo.listAliases(),
    leagueRepo.listSnapshots(),
    leagueRepo.listAliases(),
  ])
  // Ölçüm kaydı (davranışı etkilemez). Elle düzenlenmiş maçın değerleri CSV'den gelmediği için yükleme anı yazılmaz.
  const statsUploadedAt = match.edited ? null : (uploads.find((u) => u.id === match.uploadId)?.uploadedAt ?? null)
  // Takım notları: maçtan önce yapıştırılmış son listelerden, kartla aynı kural (yalnızca admin ölçümü).
  const record = {
    appCommit: __APP_COMMIT__,
    statsUploadedAt,
    teamLists: (categoryId: Pick['categoryId']) => frozenTeamNotes(categoryId, match, dayMatches, teamLists, teamListAliases, new Date(now)),
    // "En az N saha maçı": kartla aynı kural, maçtan önceki doğrulanmış tablo görüntüsünden.
    sampleFloor: verifiedSampleFloor(match, dayMatches, leagueSnapshots, leagueAliases),
  }
  const picks = buildPicksForResult({ match, dayMatches, thresholds, result, existing, now, marketConflictLimit, record })

  await resultsRepo.save(result)
  await picksRepo.replaceForMatch(matchId, picks)
  // Skor modelinin tahmini, maç ilk kez "tamamlandı" kaydedilirken bir kez yazılır (deney ölçümü için).
  const scoreSnapshot = snapshotToSave(match, status, now)
  if (scoreSnapshot) await matchesRepo.update(matchId, { scoreSnapshot })
  // Takım golü bilgisi (yalnızca admin ölçümü): ilk "tamamlandı" kaydında bir kez, kartla aynı kural. Havuz maçın
  // başlama saatine göre kesildiği için değer kaydın yapıldığı andan bağımsızdır.
  if (status === 'completed' && !match.teamGoalInfoAtFreeze) {
    const teamGoalInfoAtFreeze = teamGoalInfoFor(match, await loadTeamGoalData())
    if (teamGoalInfoAtFreeze) await matchesRepo.update(matchId, { teamGoalInfoAtFreeze })
  }
  return picks
}

/** Skoru ve maçın dondurulmuş önerilerini siler; maç yeniden canlı analize döner. */
export async function deleteResult(matchId: string): Promise<void> {
  await resultsRepo.remove(matchId)
  await picksRepo.replaceForMatch(matchId, [])
}

/** Maçın tarihi düzenlenirse dondurulmuş önerileri ve yapay zekâ kararlarını da yeni güne taşır. */
export async function movePicksToDate(matchId: string, date: string): Promise<void> {
  const picks = await picksRepo.listByMatch(matchId)
  if (picks.length > 0) await picksRepo.replaceForMatch(matchId, picks.map((p) => ({ ...p, date })))
  const verdicts = (await aiRepo.listVerdicts()).filter((v) => v.matchId === matchId)
  if (verdicts.length > 0) await aiRepo.saveVerdicts(verdicts.map((v) => ({ ...v, date })))
}
