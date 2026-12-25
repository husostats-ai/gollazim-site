import type { TeamAlias } from '../../types'
import { aliasId } from '../league/matching'
import { API_TEAM_LIST_SOURCE, isTeamListLeague, teamListAliasId } from './matching'
import { isRateType, teamListId, TEAM_LIST_TYPES, type RateRow, type ShotsRow, type SkippedLine, type TeamList, type TeamListType } from './types'

// Yedekten okunan takım listeleri: biçimi bozuk kayıt ya da satır atlanır, eksik alan uydurulmaz.
// Listesi olmayan eski yedekte hiç liste gelmez.

const isInt = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min
const isTeam = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
/** Alt metin adı yalnızca geçerliyse taşınır (eski kayıtlarda yoktur) */
const altOf = (v: unknown): { altTeam?: string } => (isTeam(v) ? { altTeam: v } : {})

function rateRow(raw: unknown): RateRow | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Partial<RateRow>
  if (!isTeam(r.team) || !isInt(r.played, 1) || !isInt(r.hits, 0) || r.hits > r.played || !isInt(r.percent, 0) || r.percent > 100) return null
  return { team: r.team, ...altOf(r.altTeam), played: r.played, hits: r.hits, percent: r.percent }
}

function shotsRow(raw: unknown): ShotsRow | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Partial<ShotsRow>
  if (!isTeam(r.team) || !isInt(r.played, 1) || !isInt(r.shots, 0) || !isInt(r.goals, 0)) return null
  return { team: r.team, ...altOf(r.altTeam), played: r.played, shots: r.shots, goals: r.goals }
}

function skippedLines(raw: unknown): SkippedLine[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((s) => {
    if (typeof s !== 'object' || s === null) return []
    const { line, text, message } = s as Partial<SkippedLine>
    return isInt(line, 1) && typeof text === 'string' && typeof message === 'string' ? [{ line, text, message }] : []
  })
}

export function normalizeTeamLists(raw: unknown): TeamList[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, TeamList>()
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue
    const r = entry as Record<string, unknown>
    const type = r.type as TeamListType
    // Elle yapıştırılan listeler yalnızca beş büyük ligde; API listeleri (source 'API', şut hariç) açık bütün liglerde.
    const apiList = r.source === API_TEAM_LIST_SOURCE && type !== 'shots' && typeof r.league === 'string' && r.league !== ''
    if (!TEAM_LIST_TYPES.includes(type) || (!apiList && !isTeamListLeague(r.league as string | undefined))) continue
    if (typeof r.pastedAt !== 'string' || Number.isNaN(Date.parse(r.pastedAt)) || !Array.isArray(r.rows)) continue
    const league = r.league as string
    const base = { id: teamListId(type, league, r.pastedAt), league, source: typeof r.source === 'string' ? r.source : '', pastedAt: r.pastedAt, skipped: skippedLines(r.skipped) }
    const list: TeamList = isRateType(type)
      ? { ...base, type, rows: r.rows.map(rateRow).filter((x): x is RateRow => x !== null) }
      : { ...base, type: 'shots', rows: r.rows.map(shotsRow).filter((x): x is ShotsRow => x !== null) }
    byId.set(list.id, list)
  }
  return [...byId.values()]
}

/**
 * Yedekten okunan takım listesi takma adları. Kayıt bir YAZIM içindir (lig + kaynaktaki yazım); bir CSV takımının birden
 * çok yazımı olabilir. Bu yüzden lig tablosunun okuyucusu (normalizeAliases, takım başına tek kayıt) burada kullanılmaz.
 * Aynı yazım iki kez geçerse sonuncusu kalır. Bilinen iki kimlik biçimi korunur; tanınmayan ya da çakışan kimlik yazımdan kurulur.
 */
export function normalizeTeamListAliases(raw: unknown): TeamAlias[] {
  if (!Array.isArray(raw)) return []
  const bySpelling = new Map<string, TeamAlias>()
  for (const entry of raw as Partial<TeamAlias>[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const { id, league, csvTeam, tableTeam } = entry
    if (typeof league !== 'string' || typeof csvTeam !== 'string' || typeof tableTeam !== 'string') continue
    const spellingId = teamListAliasId(league, tableTeam)
    bySpelling.set(spellingId, { id: id === aliasId(league, csvTeam) ? id : spellingId, league, csvTeam, tableTeam })
  }
  const used = new Set<string>()
  return [...bySpelling].map(([spellingId, alias]) => {
    const kept = used.has(alias.id) ? { ...alias, id: spellingId } : alias
    used.add(kept.id)
    return kept
  })
}
