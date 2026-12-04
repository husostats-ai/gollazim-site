// "Takım golü bilgisi": yalnızca admin kartında görünen bilgi notu (tahmin değildir).
// Ev ≥2 ve deplasman ≥2 gol için, maçtan önce sonuçlanmış "benzer" maçlardaki gerçekleşme oranı.
// Analize, yüzdeye, yıldıza, sıralamaya, üye paketine, görsellere ve AI prompt'una girmez.
//
// Yöntem (docs/takim-golu-bilgi-plan.md; ön ölçüm ~/gollazim-analiz/takim-golu-endeks-olcumu-2026-12-04.md):
// - Endeks: ev ≥2 → (ev GF/MP + dep GA/MP) / 2 ; dep ≥2 → (dep GF/MP + ev GA/MP) / 2. Tablo, maçın başlama
//   saatinden ÖNCE yapıştırılmış, gol sütunlu son görüntüdür. Maçın tablosu yoksa ev/dep maç öncesi xG'si.
// - Havuz: skoru girilmiş (tamamlandı) ve bu maçtan en az 150 dk önce başlamış maçlar. Kural yalnızca başlama
//   saatlerine bakar; "şimdi"ye ve skorun giriliş anına bakmaz. Havuz maçının endeksi de kendi başlamasından
//   önceki tablodandır. Tablo havuzu ile xG havuzu ayrıdır.
// - Dilim: 5 eşit sayılı dilim (eşit değerler bölünmez); en alt ve en üst dilim, iki yarısı da n ≥ 50 ise
//   ikiye bölünür. Maçın dilimi n < 50 ya da değeri havuzun aralığı dışında ise satır gösterilmez; tablo
//   yolunda n yetmezse xG'ye DÜŞÜLMEZ.
// Aynı takımın maçları havuzda tekrar eder (bağımsız gözlem değildir); n bu yüzden olduğundan büyük görünür.

import type { LeagueTableRow, LeagueTableSnapshot, Match, MatchResult, TeamAlias } from '../../types'
import { stat } from '../analysis/stat'
import { kickoffOf } from '../highlights/highlights'
import { matchTeams } from '../league/matching'

export const TEAM_GOAL_MIN_N = 50
export const TEAM_GOAL_BINS = 5
/** Havuz maçı bu maçtan en az bu kadar dakika önce başlamış olmalı (maç bitmiş olsun) */
export const TEAM_GOAL_POOL_GAP_MINUTES = 150

export const TEAM_GOAL_TITLE = 'Takım golü bilgisi'
export const TEAM_GOAL_DISCLAIMER = 'bilgi notu, tahmin değildir'

export type TeamGoalSideKey = 'home2' | 'away2'
export type TeamGoalSource = 'table' | 'xg'

/** Havuzdaki bir maçın hafif özeti */
export interface TeamGoalPoolMatch {
  id: string
  /** Başlama anı (ms) */
  kickoff: number
  homeGoals: number
  awayGoals: number
  /** Maçtan önceki tablodan endeksler; tablo yoksa null */
  table: Record<TeamGoalSideKey, number> | null
  /** Maç öncesi xG (ikisi de > 0 ise); yoksa null */
  xg: Record<TeamGoalSideKey, number> | null
}

/** Bir satırın gösterilen (ve dondurulan) değerleri */
export interface TeamGoalSide {
  source: TeamGoalSource
  /** Maçın endeksi (tablo) ya da xG'si */
  value: number
  binLo: number
  binHi: number
  hits: number
  n: number
  /** Aynı havuzun tamamı (taban) */
  baseHits: number
  baseN: number
}

export interface TeamGoalInfo {
  /** Havuzun kesim anı: maçın başlaması − 150 dk (ISO) */
  poolCutoff: string
  /** Tablo yolunda kullanılan görüntünün yapıştırılma anı */
  tablePastedAt?: string
  home2?: TeamGoalSide
  away2?: TeamGoalSide
}

/** Takımların CSV'deki tüm adları (normalize eşleşmenin tek anlamlı olması için), lig → adlar */
export type TeamsByLeague = Record<string, string[]>

const round2 = (x: number): number => Math.round(x * 100) / 100

const hasGoals = (s: LeagueTableSnapshot): boolean => s.rows.some((r) => r.goalsFor !== undefined && r.goalsAgainst !== undefined)

/** Verilen andan ÖNCE yapıştırılmış, gol sütunlu son görüntü */
function snapshotWithGoals(snapshots: LeagueTableSnapshot[], league: string, before: number): LeagueTableSnapshot | null {
  let best: LeagueTableSnapshot | null = null
  for (const s of snapshots) {
    if (s.league !== league || !hasGoals(s)) continue
    const at = Date.parse(s.pastedAt)
    if (!(at < before)) continue
    if (!best || at > Date.parse(best.pastedAt) || (at === Date.parse(best.pastedAt) && s.id > best.id)) best = s
  }
  return best
}

const perGame = (row: LeagueTableRow | null | undefined): { gf: number; ga: number } | null =>
  row && row.played > 0 && row.goalsFor !== undefined && row.goalsAgainst !== undefined ? { gf: row.goalsFor / row.played, ga: row.goalsAgainst / row.played } : null

/** Görüntü kimliği → CSV takımı → tablo satırı (aynı ligin takım listesiyle eşleşme bir kez yapılır) */
type RowCache = Map<string, Map<string, LeagueTableRow | null>>

function rowsOf(snapshot: LeagueTableSnapshot, teams: string[], aliases: TeamAlias[], cache?: RowCache): Map<string, LeagueTableRow | null> {
  const key = `${snapshot.id}|${teams.length}`
  const cached = cache?.get(key)
  if (cached) return cached
  const rows = new Map(matchTeams(snapshot.league, teams, snapshot.rows, aliases).map((m) => [m.csvTeam, m.row]))
  cache?.set(key, rows)
  return rows
}

/** Maçın tablo endeksleri: başlamadan önceki gol sütunlu son görüntü, iki takım da eşleşmiş ve MP ≥ 1 */
export function tableIndex(
  match: Match,
  snapshots: LeagueTableSnapshot[],
  aliases: TeamAlias[],
  teamsByLeague: TeamsByLeague,
  cache?: RowCache,
): { index: Record<TeamGoalSideKey, number>; pastedAt: string } | null {
  const kickoff = kickoffOf(match)
  if (!match.league || !kickoff) return null
  const snapshot = snapshotWithGoals(snapshots, match.league, kickoff.getTime())
  if (!snapshot) return null
  const known = teamsByLeague[match.league] ?? []
  // Ligin CSV takım listesi maçın takımlarını zaten içeriyorsa önbellek kullanılabilir (liste maçtan maça değişmez).
  const complete = known.includes(match.home) && known.includes(match.away)
  const teams = complete ? known : [...new Set([...known, match.home, match.away])]
  const rows = rowsOf(snapshot, teams, aliases, complete ? cache : undefined)
  const home = perGame(rows.get(match.home))
  const away = perGame(rows.get(match.away))
  if (!home || !away) return null
  return { index: { home2: (home.gf + away.ga) / 2, away2: (away.gf + home.ga) / 2 }, pastedAt: snapshot.pastedAt }
}

/** Maç öncesi xG; ikisinden biri yoksa ya da 0 ise null */
export function xgIndex(match: Match): Record<TeamGoalSideKey, number> | null {
  const home = stat(match, 'homeXg')
  const away = stat(match, 'awayXg')
  return home !== null && away !== null && home > 0 && away > 0 ? { home2: home, away2: away } : null
}

/** Skoru girilmiş, saati bilinen maçlardan havuz */
export function buildTeamGoalPool(
  matches: Match[],
  results: MatchResult[],
  snapshots: LeagueTableSnapshot[],
  aliases: TeamAlias[],
  teamsByLeague: TeamsByLeague,
): TeamGoalPoolMatch[] {
  const byId = new Map(matches.map((m) => [m.id, m]))
  const cache: RowCache = new Map()
  const pool: TeamGoalPoolMatch[] = []
  for (const r of results) {
    if (r.status !== 'completed' || r.ftHome === null || r.ftAway === null) continue
    const match = byId.get(r.matchId)
    const kickoff = match && kickoffOf(match)
    if (!match || !kickoff) continue
    pool.push({
      id: match.id,
      kickoff: kickoff.getTime(),
      homeGoals: r.ftHome,
      awayGoals: r.ftAway,
      table: tableIndex(match, snapshots, aliases, teamsByLeague, cache)?.index ?? null,
      xg: xgIndex(match),
    })
  }
  // Girdi sırasından bağımsız olsun.
  return pool.sort((a, b) => a.kickoff - b.kickoff || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export interface TeamGoalBin {
  lo: number
  hi: number
  /** Dilimdeki maçların sıralı indeksleri (values dizisine göre) */
  members: number[]
}

/** 5 eşit sayılı dilim, eşit değerler aynı dilimde; uç dilimler iki yarısı da ≥ 50 ise bölünür */
export function makeBins(values: number[]): TeamGoalBin[] {
  const n = values.length
  if (n === 0) return []
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b] || a - b)
  const v = order.map((i) => values[i])
  const cuts = [0]
  for (let q = 1; q < TEAM_GOAL_BINS; q++) {
    let k = Math.round((q * n) / TEAM_GOAL_BINS)
    while (k > 0 && k < n && v[k] === v[k - 1]) k++
    if (k > cuts[cuts.length - 1] && k < n) cuts.push(k)
  }
  cuts.push(n)
  let groups: number[][] = []
  for (let j = 0; j + 1 < cuts.length; j++) if (cuts[j + 1] > cuts[j]) groups.push(order.slice(cuts[j], cuts[j + 1]))
  const split = (group: number[]): number[][] => {
    let k = Math.floor(group.length / 2)
    while (k > 0 && k < group.length && values[group[k]] === values[group[k - 1]]) k++
    return k < TEAM_GOAL_MIN_N || group.length - k < TEAM_GOAL_MIN_N ? [group] : [group.slice(0, k), group.slice(k)]
  }
  if (groups.length > 1) groups = [...split(groups[0]), ...groups.slice(1, -1), ...split(groups[groups.length - 1])]
  return groups.map((members) => ({ lo: values[members[0]], hi: values[members[members.length - 1]], members }))
}

/** Değerin dilimi: aralıkta ise o dilim, iki dilim arasındaki boşlukta ise yakın olan (eşitlikte alttaki); havuz aralığı dışında null */
export function locateBin(bins: TeamGoalBin[], x: number): number | null {
  if (bins.length === 0 || x < bins[0].lo || x > bins[bins.length - 1].hi) return null
  for (let i = 0; i < bins.length; i++) {
    if (x <= bins[i].hi) return x >= bins[i].lo || x - bins[i - 1].hi > bins[i].lo - x ? i : i - 1
  }
  return null
}

const HITS: Record<TeamGoalSideKey, (m: TeamGoalPoolMatch) => boolean> = {
  home2: (m) => m.homeGoals >= 2,
  away2: (m) => m.awayGoals >= 2,
}

function sideInfo(pool: TeamGoalPoolMatch[], source: TeamGoalSource, side: TeamGoalSideKey, value: number): TeamGoalSide | null {
  const usable = pool.filter((m) => (source === 'table' ? m.table : m.xg) !== null)
  const values = usable.map((m) => (source === 'table' ? m.table! : m.xg!)[side])
  const bins = makeBins(values)
  const i = locateBin(bins, value)
  if (i === null) return null
  const bin = bins[i]
  if (bin.members.length < TEAM_GOAL_MIN_N) return null
  const hit = HITS[side]
  return {
    source,
    value: round2(value),
    binLo: round2(bin.lo),
    binHi: round2(bin.hi),
    hits: bin.members.filter((j) => hit(usable[j])).length,
    n: bin.members.length,
    baseHits: usable.filter(hit).length,
    baseN: usable.length,
  }
}

/**
 * Maçın takım golü bilgisi. Saat bilinmiyorsa null. Kaynak maç düzeyindedir: tablo endeksi varsa tablo
 * (n yetmeyen satır gizlenir, xG'ye düşülmez), yoksa xG, o da yoksa satır yok.
 */
export function teamGoalInfo(
  match: Match,
  pool: TeamGoalPoolMatch[],
  snapshots: LeagueTableSnapshot[],
  aliases: TeamAlias[],
  teamsByLeague: TeamsByLeague,
): TeamGoalInfo | null {
  const kickoff = kickoffOf(match)
  if (!kickoff) return null
  const cutoff = kickoff.getTime() - TEAM_GOAL_POOL_GAP_MINUTES * 60_000
  const past = pool.filter((m) => m.id !== match.id && m.kickoff <= cutoff)
  const info: TeamGoalInfo = { poolCutoff: new Date(cutoff).toISOString() }
  const table = tableIndex(match, snapshots, aliases, teamsByLeague)
  const xg = table ? null : xgIndex(match)
  const source: TeamGoalSource | null = table ? 'table' : xg ? 'xg' : null
  if (!source) return info
  if (table) info.tablePastedAt = table.pastedAt
  for (const side of ['home2', 'away2'] as const) {
    const value = table ? table.index[side] : xg![side]
    const line = sideInfo(past, source, side, value)
    if (line) info[side] = line
  }
  return info
}

// ---------- Metin ----------

const SIDE_TEXT: Record<TeamGoalSideKey, string> = { home2: 'ev ≥2', away2: 'dep ≥2' }
const percent = (hits: number, n: number): number => Math.round((100 * hits) / n)
const num = (x: number): string => x.toFixed(2).replace('.', ',')

/** "Benzer maçlarda ev ≥2 gol oranı %58 (n=112)" ; xG yolunda "Benzer maçlarda (xG'ye göre) …" */
export const teamGoalLine = (side: TeamGoalSideKey, s: TeamGoalSide): string =>
  `Benzer maçlarda${s.source === 'xg' ? ' (xG’ye göre)' : ''} ${SIDE_TEXT[side]} gol oranı %${percent(s.hits, s.n)} (n=${s.n})`

/** "endeks 1,90–2,40 · Taban %52 · seçilmiş örnek" */
export const teamGoalDetail = (s: TeamGoalSide): string =>
  `${s.source === 'xg' ? 'xG' : 'endeks'} ${num(s.binLo)}–${num(s.binHi)} · Taban %${percent(s.baseHits, s.baseN)} · seçilmiş örnek`

export const teamGoalSides = (info: TeamGoalInfo | null): [TeamGoalSideKey, TeamGoalSide][] =>
  info ? (['home2', 'away2'] as const).flatMap((k) => (info[k] ? [[k, info[k]] as [TeamGoalSideKey, TeamGoalSide]] : [])) : []
