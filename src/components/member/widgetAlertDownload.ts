import type { SortMode } from '../../services/analysis/types'
import { matchesRepo, picksRepo } from '../../services/data'
import { alertFileText, buildAlertFileWithTargets, UYARI_FILE_NAME, type AlertFile } from '../../services/widgetAlert/build'
import { uyariFreezeUpdates } from '../../services/widgetAlert/freeze'
import { applyUyariFreeze } from '../../services/widgetAlert/freezeStore'
import type { Thresholds } from '../../types'
import { downloadText } from './useMemberAdmin'

/**
 * "Widget uyarı dosyası indir" işinin tamamı: dosyayı kurar, uyari-ham.json olarak indirir ve dosyadaki maçlarda
 * uyarıyı dondurur (uyariAtFreeze). Hem WidgetAlertPanel hem "Günlük dosyaları indir" bunu çağırır.
 */
export async function downloadWidgetAlert(opts: { day: string; thresholds: Thresholds; sortMode: SortMode; marketConflictLimit: number }): Promise<{ file: AlertFile; frozen: number }> {
  const [picks, dayMatches] = await Promise.all([picksRepo.listAll(), matchesRepo.listByDate(opts.day)])
  const matches = await matchesRepo.getMany([...new Set(picks.map((p) => p.matchId))])
  const now = new Date().toISOString()
  const { file, targets, listedCategories } = buildAlertFileWithTargets({ day: opts.day, now, dayMatches, picks, matches, thresholds: opts.thresholds, sortMode: opts.sortMode, marketConflictLimit: opts.marketConflictLimit })
  downloadText(UYARI_FILE_NAME, alertFileText(file), 'application/json')
  // Uyarı istatistikleri için: dosyadaki maçlarda uyarı bilgisi dondurulur (yalnızca bu günün maçları).
  const frozen = await applyUyariFreeze(uyariFreezeUpdates(opts.day, targets, dayMatches, now, listedCategories))
  return { file, frozen }
}
