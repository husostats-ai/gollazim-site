import type { BackupFile } from '../../types'

/**
 * Dosyanın bir GOLLAZIM yedeği olup olmadığını denetler. Yapay zekâ alanları
 * (aiVerdicts, aiPrompts) isteğe bağlıdır: bu özellikten önce alınmış yedekler de geçerlidir.
 */
export const isBackupFile = (data: unknown): data is BackupFile => {
  if (typeof data !== 'object' || data === null) return false
  const d = data as Record<string, unknown>
  return (
    d.app === 'gollazim' &&
    d.version === 1 &&
    ['uploads', 'matches', 'results', 'picks'].every((k) => Array.isArray(d[k])) &&
    typeof d.thresholds === 'object' &&
    d.thresholds !== null &&
    ['aiVerdicts', 'aiPrompts', 'storySelections', 'sharedPicks', 'leagueTables', 'teamAliases', 'leagueTableSnapshots', 'highlights', 'aiShares', 'streakSteps', 'matchNotes', 'teamLists', 'teamListAliases', 'memberships'].every((k) => d[k] === undefined || Array.isArray(d[k])) &&
    (d.storyTexts === undefined || (typeof d.storyTexts === 'object' && d.storyTexts !== null)) &&
    (d.marketConflictLimit === undefined || typeof d.marketConflictLimit === 'number') &&
    (d.tableApiSince === undefined || typeof d.tableApiSince === 'string') &&
    (d.ligOzeti === undefined || (typeof d.ligOzeti === 'object' && d.ligOzeti !== null))
  )
}

/** Yedek dosyasına giren alanlar. Tarayıcıya özgü kayıtlar (ör. son yedek zamanı) burada yoktur. */
export type BackupContent = Omit<BackupFile, 'app' | 'version' | 'exportedAt'>

/** Yedek dosyasının içeriğini kurar; yalnızca BackupContent alanları yazılır. */
export const assembleBackup = (content: BackupContent, now: Date): BackupFile => ({
  app: 'gollazim',
  version: 1,
  exportedAt: now.toISOString(),
  uploads: content.uploads,
  matches: content.matches,
  results: content.results,
  picks: content.picks,
  thresholds: content.thresholds,
  aiVerdicts: content.aiVerdicts,
  aiPrompts: content.aiPrompts,
  storyTexts: content.storyTexts,
  marketConflictLimit: content.marketConflictLimit,
  // API'ye geçilmediyse alan yazılmaz.
  ...(content.tableApiSince && { tableApiSince: content.tableApiSince }),
  // Lig özeti yüklenmediyse alan yazılmaz.
  ...(content.ligOzeti && { ligOzeti: content.ligOzeti }),
  storySelections: content.storySelections,
  sharedPicks: content.sharedPicks,
  leagueTables: content.leagueTables,
  teamAliases: content.teamAliases,
  // Hiç tablo yapıştırılmadıysa alan yazılmaz (aşağıdakilerle aynı gerekçe).
  ...(content.leagueTableSnapshots && content.leagueTableSnapshots.length > 0 && { leagueTableSnapshots: content.leagueTableSnapshots }),
  // Hiç seçim yoksa alan yazılmaz: seçim yapılmamış bir veritabanının yedeği eskisiyle aynı kalır.
  ...(content.highlights && content.highlights.length > 0 && { highlights: content.highlights }),
  // Hiç kayıt yoksa alan yazılmaz (yukarıdakiyle aynı gerekçe).
  ...(content.aiShares && content.aiShares.length > 0 && { aiShares: content.aiShares }),
  ...(content.streakSteps && content.streakSteps.length > 0 && { streakSteps: content.streakSteps }),
  // Maç notları görselleriyle birlikte yedeğe girer (hiç not yoksa alan yazılmaz).
  ...(content.matchNotes && content.matchNotes.length > 0 && { matchNotes: content.matchNotes }),
  // Takım listeleri ve takma adları (hiç kayıt yoksa alan yazılmaz).
  ...(content.teamLists && content.teamLists.length > 0 && { teamLists: content.teamLists }),
  ...(content.teamListAliases && content.teamListAliases.length > 0 && { teamListAliases: content.teamListAliases }),
  // Üyelik süresi takibi: yalnızca kullanıcı adı ve tarihler (anahtar yok). Hiç kayıt yoksa alan yazılmaz.
  ...(content.memberships && content.memberships.length > 0 && { memberships: content.memberships }),
})
