import { kickoffOf } from '../highlights/highlights'
import type { LeagueTableSnapshot, Match, MatchTableSource } from '../../types'

// API takım verisinden sonra elle tablo yapıştırılırsa: o ligin henüz başlamamış maçlarının tablo kaynağı
// "elle" olur (kart da maçtan önceki son görüntü olarak elle tabloyu gösterir). Başlamış maç etkilenmez:
// maçtan sonra yapıştırılan tablo o maçın maç öncesi verisi değildir.

/** Elle tablonun kaynağı "elle" yaptığı maçlar ve yeni kaynak bilgisi */
export function manualOverrides(matches: readonly Match[], league: string, pastedAt: string): { id: string; tableSource: MatchTableSource }[] {
  const at = Date.parse(pastedAt)
  return matches.flatMap((m) => {
    const ts = m.tableSource
    if (m.league !== league || ts?.source !== 'api' || Date.parse(ts.at) >= at) return []
    const kickoff = kickoffOf(m)
    if (!kickoff || kickoff.getTime() <= at) return []
    return [{ id: m.id, tableSource: { ...ts, source: 'elle' as const, manualAt: pastedAt } }]
  })
}

/**
 * API verisi yeniden yüklenirken: maçtan önce, API verisinin anından SONRA yapıştırılmış elle görüntü varsa
 * o elle tablonun anı (kaynak "elle" kalır); yoksa null.
 */
export function laterManualAt(match: Match, apiAt: string, snapshots: readonly LeagueTableSnapshot[]): string | null {
  const kickoff = kickoffOf(match)
  if (!kickoff || !match.league) return null
  const from = Date.parse(apiAt)
  const later = snapshots
    .filter((s) => s.league === match.league && s.source !== 'api' && Date.parse(s.pastedAt) > from && Date.parse(s.pastedAt) < kickoff.getTime())
    .map((s) => s.pastedAt)
    .sort()
  return later.at(-1) ?? null
}
