import { buildMatchId } from '../csv/importer'
import { snapshotId } from '../league/history'
import { normalizeTeam } from '../league/matching'
import { API_TEAM_LIST_SOURCE } from '../teamLists/matching'
import { teamListId, type RateRow, type TeamList } from '../teamLists/types'
import type { CountRate, FirstHalfStats, GoalRecord, Minutes15Stats, SeasonRates, SideForm, StatSide, TeamApiStats, First30Share, H2hSummary, LeagueTable, LeagueTableRow, LeagueTableSnapshot, Match, MatchTableSource, MatchTeamExtras, PlayerNote, TeamExtra, AssistNote } from '../../types'

// API takım verisi dosyası (npm run api-gun: ~/gollazim-analiz/api-csv/takim-verisi-YYYY-MM-DD.json).
// Elle yapıştırılan lig tablosunun ve takım listelerinin (2.5 ÜST, kalesini kapatma) yerine geçer; kayıtlar
// aynı yapılara (LeagueTable / LeagueTableSnapshot / TeamList) yazılır, hesaplar mevcut kodla yapılır.
// Maç başı şut listesi elle kalır (API'nin şut tanımı farklı). Ham API yanıtı dosyada yoktur.

export const TEAM_DATA_FILE_TYPE = 'gollazim-takim-verisi'
/** Yazılan sürüm; okunanlar TEAM_DATA_FILE_VERSIONS (1: eski dosyalar, ek alanlar yok) */
export const TEAM_DATA_FILE_VERSION = 2
export const TEAM_DATA_FILE_VERSIONS: readonly number[] = [1, 2]

export interface ApiTableLine {
  sira: number | null
  O: number | null
  G: number | null
  B: number | null
  M: number | null
  A: number | null
  Y: number | null
  averaj: number | null
  puan: number | null
}

export interface ApiTeamEntry {
  id: number
  ad: string | null
  adlar: string[]
  tablo: { genel: ApiTableLine | null; ic: ApiTableLine | null; dis: ApiTableLine | null }
  son5: string
  son5Mac: number
  sezonGol: { atilan: number; yenilen: number; mac: number | null } | null
  golYemedigi: { sayi: number; mac: number; yuzde: number | null } | null
  ust25: { sayi: number; mac: number; apiSayi: number | null }
  /** Takım görseli adresi; eski dosyalarda yok */
  logo?: string | null
  /** league-players'tan; kupa ya da başlamış maç görüntüsünde null, eski dosyalarda yok */
  ilk30?: { mac: number; kayitli: number; atilan: ApiFirst30Part; yenilen: ApiFirst30Part } | null
  oyuncular?: { esik: string | null; golculer: ApiPlayer[]; atlanan: ApiPlayer[]; eksikler: ApiPlayer[]; asistciler?: ApiAssister[] } | null
  // Sürüm 2 ek alanları; sürüm 1 dosyalarında yok. Yalnızca saklanır (TeamExtra.stats).
  evdeDisarida?: { ev: ApiGoalRecord | null; dis: ApiGoalRecord | null }
  ilkYari?: Record<ApiSide, ApiFirstHalf>
  dakika15?: { dilimler: string[] } & Record<ApiSide, ApiMinutes15>
  sezonOranlari?: Record<ApiSide, ApiSeasonRates>
  son5Ev?: ApiSideForm | null
  son5Dis?: ApiSideForm | null
}

export type ApiSide = 'genel' | 'ev' | 'dis'
export interface ApiGoalRecord {
  mac: number
  atilan: number
  yenilen: number
  kaynak: 'tablo' | 'istatistik'
}
export interface ApiFirstHalf {
  golAtamadigiYuzde: number | null
  golYemedigiYuzde: number | null
  golAttigiYuzde: number | null
  golYedigiYuzde: number | null
  atilanOrt: number | null
  yenilenOrt: number | null
  atilan: number | null
  yenilen: number | null
}
export interface ApiMinutes15 {
  kayitliMac: number | null
  atilan: (number | null)[]
  yenilen: (number | null)[]
}
export interface ApiCountRate {
  sayi: number | null
  yuzde: number | null
}
export interface ApiSeasonRates {
  mac: number | null
  ust25: ApiCountRate
  kgVar: ApiCountRate
  golYemedigi: ApiCountRate
}
export interface ApiSideForm {
  form: string
  mac: number
}

/** TEST: oyuncular.asistciler (eski dosyalarda yok) */
export interface ApiAssister {
  id: number
  ad: string
  asist: number
  mac: number
}

export interface ApiPlayer {
  id: number
  ad: string
  gol: number
  mac: number
  dk: number
  sonMac: string | null
}

export interface ApiLeagueView {
  anahtar: string
  lig: string
  veriAni: string
  takimlar: ApiTeamEntry[]
}

export interface ApiFileMatch {
  id: number
  lig: string
  veri: string
  ev: { id: number; ad: string }
  dep: { id: number; ad: string }
  /** match ucundan, maç anından önceki son karşılaşmalar; eski dosyalarda yok */
  h2h?: ApiH2h | null
}

export interface ApiH2h {
  mac: number
  evGalibiyet: number
  berabere: number
  depGalibiyet: number
  gol: number
  ust25: number
  kgVar: number
  ilk: string
  son: string
}

export interface ApiFirst30Part {
  gol?: number
  toplam?: number
  yuzde?: number
  yok?: string
}

export interface TeamDataFile {
  tarih: string
  uretildi: string
  ligler: ApiLeagueView[]
  maclar: ApiFileMatch[]
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

/** Dosyayı okur; GOLLAZIM takım verisi değilse açıklamalı hata fırlatır */
export function parseTeamDataFile(text: string): TeamDataFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Takım verisi dosyası okunamadı (JSON değil).')
  }
  if (!isObj(data) || data.tur !== TEAM_DATA_FILE_TYPE) throw new Error('Bu dosya API takım verisi değil (takim-verisi-YYYY-MM-DD.json bekleniyor).')
  if (typeof data.surum !== 'number' || !TEAM_DATA_FILE_VERSIONS.includes(data.surum)) throw new Error(`Takım verisi dosyasının sürümü desteklenmiyor (${String(data.surum)}).`)
  if (typeof data.tarih !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.tarih) || !isIso(data.uretildi) || !Array.isArray(data.ligler) || !Array.isArray(data.maclar))
    throw new Error('Takım verisi dosyası eksik ya da bozuk.')
  const ligler = data.ligler.filter((l): l is ApiLeagueView => isObj(l) && typeof l.anahtar === 'string' && typeof l.lig === 'string' && isIso(l.veriAni) && Array.isArray(l.takimlar))
  const maclar = data.maclar.filter(
    (m): m is ApiFileMatch => isObj(m) && typeof m.lig === 'string' && typeof m.veri === 'string' && isObj(m.ev) && isObj(m.dep) && typeof m.ev.ad === 'string' && typeof m.dep.ad === 'string',
  )
  return { tarih: data.tarih, uretildi: data.uretildi, ligler, maclar }
}

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0
const round2 = (n: number): number => Math.round(n * 100) / 100
const pct = (hits: number, played: number): number => Math.round((100 * hits) / played)

/** API takımının tablo satırı (admin biçimi); genel satır eksikse null */
export function tableRowOf(entry: ApiTeamEntry, team: string): LeagueTableRow | null {
  const g = entry.tablo?.genel
  if (!g || !isCount(g.sira) || !isCount(g.O) || !isCount(g.puan)) return null
  const row: LeagueTableRow = { team, rank: g.sira, played: g.O, points: g.puan, ppg: g.O > 0 ? round2(g.puan / g.O) : null }
  if (isCount(g.G)) row.won = g.G
  if (isCount(g.B)) row.drawn = g.B
  if (isCount(g.M)) row.lost = g.M
  if (isCount(g.A)) row.goalsFor = g.A
  if (isCount(g.Y)) row.goalsAgainst = g.Y
  if (Number.isInteger(g.averaj)) row.goalDiff = g.averaj!
  if (typeof entry.son5 === 'string' && /^[WDL]{1,5}$/.test(entry.son5)) row.last5 = entry.son5
  const cs = entry.golYemedigi
  if (cs && isCount(cs.mac) && cs.mac > 0 && isCount(cs.sayi)) row.cs = isCount(cs.yuzde) && cs.yuzde <= 100 ? cs.yuzde : pct(cs.sayi, cs.mac)
  const o = entry.ust25
  if (o && isCount(o.mac) && o.mac > 0 && isCount(o.sayi)) row.over25 = pct(o.sayi, o.mac)
  return row
}

/** Takım listesi satırları: kalesini gole kapatma (gol yemediği maç) ve 2.5 ÜST biten maç */
export function rateRowsOf(entry: ApiTeamEntry, team: string): { cleanSheet: RateRow | null; over25: RateRow | null } {
  const cs = entry.golYemedigi
  const o = entry.ust25
  return {
    cleanSheet: cs && isCount(cs.mac) && cs.mac > 0 && isCount(cs.sayi) ? { team, played: cs.mac, hits: cs.sayi, percent: isCount(cs.yuzde) && cs.yuzde <= 100 ? cs.yuzde : pct(cs.sayi, cs.mac) } : null,
    over25: o && isCount(o.mac) && o.mac > 0 && isCount(o.sayi) ? { team, played: o.mac, hits: o.sayi, percent: pct(o.sayi, o.mac) } : null,
  }
}

const LOGO_URL = /^https:\/\/[^\s"'<>]+\.(png|jpe?g|webp|svg)$/i

const playerNote = (p: ApiPlayer): PlayerNote | null =>
  typeof p?.ad === 'string' && p.ad.trim() !== '' && isCount(p.gol) && isCount(p.mac)
    ? { name: p.ad, goals: p.gol, apps: p.mac, lastMatch: isIso(p.sonMac) ? p.sonMac : null }
    : null

/** TEST: asistçi satırı için en az asist (betikteki MIN_ASSISTS ile aynı) ve en fazla oyuncu */
export const ASSISTS_MIN = 2
export const ASSISTS_MAX = 2
const assistNote = (p: ApiAssister): AssistNote | null =>
  typeof p?.ad === 'string' && p.ad.trim() !== '' && isCount(p.asist) && p.asist >= ASSISTS_MIN && isCount(p.mac) && p.mac > 0
    ? { name: p.ad, assists: p.asist, apps: p.mac }
    : null

/** İlk 30 dakika notu için en az sezon golü */
export const FIRST30_MIN_GOALS = 10

function first30Part(p: ApiFirst30Part | undefined): First30Share | null {
  if (!p || !isCount(p.gol) || !isCount(p.toplam) || p.toplam < FIRST30_MIN_GOALS || p.gol > p.toplam) return null
  return { goals: p.gol, total: p.toplam, percent: Math.round((100 * p.gol) / p.toplam) }
}

/** H2H: maç tarihinden önceki son bu kadar yıl (api-gun ile aynı) */
export const H2H_YEARS = 8

/**
 * Dosyadaki H2H özeti; tutarsız, 3'ten az maç ya da en eski karşılaşma maç gününden 8 yıldan eskiyse null
 * (8 yıl kuralından önce üretilmiş dosyalar için koruma: o not gösterilmez).
 */
export function h2hOf(h: ApiH2h | null | undefined, matchDay?: string): H2hSummary | null {
  if (!h || !isCount(h.mac) || h.mac < 3 || h.mac > 10) return null
  if (matchDay && isIso(h.ilk)) {
    const since = new Date(`${matchDay}T00:00:00Z`)
    since.setUTCFullYear(since.getUTCFullYear() - H2H_YEARS)
    // gün sınırında saat dilimi payı: bir gün geriye
    if (Date.parse(h.ilk) < since.getTime() - 86_400_000) return null
  }
  const nums = [h.evGalibiyet, h.berabere, h.depGalibiyet, h.gol, h.ust25, h.kgVar]
  if (!nums.every(isCount) || h.evGalibiyet + h.berabere + h.depGalibiyet !== h.mac || h.ust25 > h.mac || h.kgVar > h.mac) return null
  if (!isIso(h.ilk) || !isIso(h.son)) return null
  return { matches: h.mac, homeWins: h.evGalibiyet, draws: h.berabere, awayWins: h.depGalibiyet, goals: h.gol, over25: h.ust25, btts: h.kgVar, first: h.ilk, last: h.son }
}

// ---------------------------------------------------------------- sürüm 2 ek alanları (yalnızca saklanır)

const SIDE_MAP: [ApiSide, StatSide][] = [['genel', 'overall'], ['ev', 'home'], ['dis', 'away']]
const MIN15_BUCKETS = ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90']
const countOrNull = (v: unknown): number | null => (isCount(v) ? v : null)
const pctOrNull = (v: unknown): number | null => (isCount(v) && v <= 100 ? v : null)
const decOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const sides = <T, U>(src: Record<ApiSide, T> | undefined, f: (x: T | undefined) => U): Record<StatSide, U> =>
  Object.fromEntries(SIDE_MAP.map(([tr, en]) => [en, f(isObj(src) ? src[tr] : undefined)])) as Record<StatSide, U>

const goalRecord = (r: ApiGoalRecord | null | undefined): GoalRecord | null =>
  isObj(r) && isCount(r.mac) && isCount(r.atilan) && isCount(r.yenilen)
    ? { played: r.mac, scored: r.atilan, conceded: r.yenilen, source: r.kaynak === 'istatistik' ? 'stats' : 'table' }
    : null

function firstHalf(h: ApiFirstHalf | undefined): FirstHalfStats {
  const o: Partial<ApiFirstHalf> = isObj(h) ? h : {}
  const fts = pctOrNull(o.golAtamadigiYuzde)
  const cs = pctOrNull(o.golYemedigiYuzde)
  return {
    failedToScorePct: fts,
    cleanSheetPct: cs,
    // Türetilmiş: dosyadaki değer yerine her zaman 100 − kaynak (tutarlılık)
    scoredPct: fts === null ? null : 100 - fts,
    concededPct: cs === null ? null : 100 - cs,
    scoredAvg: decOrNull(o.atilanOrt),
    concededAvg: decOrNull(o.yenilenOrt),
    scored: countOrNull(o.atilan),
    conceded: countOrNull(o.yenilen),
  }
}

const bucketList = (v: unknown): (number | null)[] => MIN15_BUCKETS.map((_, i) => (Array.isArray(v) ? countOrNull(v[i]) : null))
const minutes15 = (m: ApiMinutes15 | undefined): Minutes15Stats => ({
  recorded: countOrNull(isObj(m) ? m.kayitliMac : null),
  scored: bucketList(isObj(m) ? m.atilan : null),
  conceded: bucketList(isObj(m) ? m.yenilen : null),
})

const countRate = (r: ApiCountRate | undefined): CountRate => ({ count: countOrNull(isObj(r) ? r.sayi : null), percent: pctOrNull(isObj(r) ? r.yuzde : null) })
const seasonRates = (r: ApiSeasonRates | undefined): SeasonRates => {
  const o: Partial<ApiSeasonRates> = isObj(r) ? r : {}
  return { played: countOrNull(o.mac), over25: countRate(o.ust25), btts: countRate(o.kgVar), cleanSheet: countRate(o.golYemedigi) }
}

const sideForm = (f: ApiSideForm | null | undefined): SideForm | null =>
  isObj(f) && typeof f.form === 'string' && /^[WDL]{0,5}$/.test(f.form) && isCount(f.mac) && f.mac === f.form.length ? { form: f.form, played: f.mac } : null

/**
 * Sürüm 2 ek alanları (admin biçimi). Dosyada bu alanların hiçbiri yoksa (sürüm 1) null; eksik ya da bozuk
 * tek değerler null olur, hata vermez. Kart, prompt ve hesaplar kullanmaz; yalnızca maç kaydında saklanır.
 */
export function teamStatsOf(entry: ApiTeamEntry): TeamApiStats | null {
  const keys = ['evdeDisarida', 'ilkYari', 'dakika15', 'sezonOranlari', 'son5Ev', 'son5Dis'] as const
  if (!keys.some((k) => entry[k] !== undefined)) return null
  const ha = isObj(entry.evdeDisarida) ? entry.evdeDisarida : undefined
  return {
    homeAway: { home: goalRecord(ha?.ev), away: goalRecord(ha?.dis) },
    firstHalf: sides(entry.ilkYari, firstHalf),
    minutes15: { buckets: [...MIN15_BUCKETS], ...sides(entry.dakika15, minutes15) },
    rates: sides(entry.sezonOranlari, seasonRates),
    homeForm: sideForm(entry.son5Ev),
    awayForm: sideForm(entry.son5Dis),
  }
}

/** Takımın kart ekleri (logo, golcüler, olası eksikler); veri olmayan alan yazılmaz */
export function teamExtraOf(entry: ApiTeamEntry | null): TeamExtra {
  const out: TeamExtra = {}
  if (!entry) return out
  if (typeof entry.logo === 'string' && LOGO_URL.test(entry.logo)) out.logo = entry.logo
  const i = entry.ilk30
  if (i && isCount(i.mac) && isCount(i.kayitli) && i.kayitli >= i.mac && i.mac > 0) {
    const scored = first30Part(i.atilan)
    const conceded = first30Part(i.yenilen)
    if (scored || conceded) out.first30 = { ...(scored ? { scored } : {}), ...(conceded ? { conceded } : {}) }
  }
  const o = entry.oyuncular
  if (o && Array.isArray(o.golculer)) {
    const scorers = o.golculer.map(playerNote).filter((p): p is PlayerNote => p !== null).slice(0, 2)
    if (scorers.length > 0) out.scorers = scorers
    const absences = (Array.isArray(o.eksikler) ? o.eksikler : []).map(playerNote).filter((p): p is PlayerNote => p !== null)
    if (absences.length > 0) out.absences = absences
    // Bozuk tek kayıt atlanır; sıra dosyadaki gibi (betik asist sayısına göre sıralar)
    const assists = (Array.isArray(o.asistciler) ? o.asistciler : []).map(assistNote).filter((p): p is AssistNote => p !== null).slice(0, ASSISTS_MAX)
    if (assists.length > 0) out.assists = assists
  }
  const stats = teamStatsOf(entry)
  if (stats) out.stats = stats
  return out
}

export interface TeamDataPlan {
  date: string
  /** Dosyadaki maç -> admin maçı */
  matched: { file: ApiFileMatch; match: Match; how: 'id' | 'normalize' }[]
  /** Admin'de karşılığı bulunamayan dosya maçları (takımları eşleşmedi) */
  unmatched: ApiFileMatch[]
  /** O günün, dosyada karşılığı olmayan admin maçları (takım verisi gelmez, elle tablo kalır) */
  adminWithout: Match[]
  tables: LeagueTable[]
  snapshots: LeagueTableSnapshot[]
  lists: TeamList[]
  /** Maç kimliği -> tablo kaynağı */
  sources: Map<string, MatchTableSource>
  /** Maç kimliği -> logolar, golcüler, olası eksikler */
  extras: Map<string, MatchTeamExtras>
  /** Dosyadaki görüntülerin takım satırı sayısı (yazılanlar) */
  teamCount: number
}

/**
 * Dosyayı admin kayıtlarına çevirir (yazmaz). Takımlar maç üzerinden eşlenir: önce dosyadaki ad
 * (league-teams cleanName, API CSV'sindeki ad) ile maç kimliği, olmazsa aynı ligde normalize edilmiş
 * ev ve deplasman adları (takımın diğer API yazımları dahil, tek anlamlı olmalı). Eşlenen takımın
 * tablo ve liste satırına admin'deki (CSV) adı yazılır; o gün oynamayan takımlar API adıyla kalır.
 */
export function planTeamData(file: TeamDataFile, dayMatches: readonly Match[], appliedAt: string): TeamDataPlan {
  const views = new Map(file.ligler.map((l) => [l.anahtar, l]))
  const entryOf = (key: string, id: number) => views.get(key)?.takimlar.find((t) => t.id === id) ?? null
  const byId = new Map(dayMatches.map((m) => [m.id, m]))
  const used = new Set<string>()
  const matched: TeamDataPlan['matched'] = []
  const unmatched: ApiFileMatch[] = []
  const names = (key: string, side: ApiFileMatch['ev']) => new Set([side.ad, ...(entryOf(key, side.id)?.adlar ?? [])].map(normalizeTeam))
  for (const fm of file.maclar) {
    const direct = byId.get(buildMatchId(file.tarih, fm.ev.ad, fm.dep.ad))
    if (direct && !used.has(direct.id)) {
      used.add(direct.id)
      matched.push({ file: fm, match: direct, how: 'id' })
      continue
    }
    const home = names(fm.veri, fm.ev)
    const away = names(fm.veri, fm.dep)
    const candidates = dayMatches.filter((m) => !used.has(m.id) && m.league === fm.lig && home.has(normalizeTeam(m.home)) && away.has(normalizeTeam(m.away)))
    if (candidates.length === 1) {
      used.add(candidates[0].id)
      matched.push({ file: fm, match: candidates[0], how: 'normalize' })
    } else unmatched.push(fm)
  }
  const adminWithout = dayMatches.filter((m) => !used.has(m.id))

  // Lig başına: API takım kimliği -> admin adı (o günün eşlenen maçlarından); görüntü -> admin lig adı
  const adminName = new Map<string, Map<number, string>>()
  const leagueOf = new Map<string, string>()
  for (const { file: fm, match } of matched) {
    if (!match.league) continue
    const map = adminName.get(match.league) ?? new Map<number, string>()
    map.set(fm.ev.id, match.home)
    map.set(fm.dep.id, match.away)
    adminName.set(match.league, map)
    leagueOf.set(fm.veri, match.league)
  }

  const snapshots: LeagueTableSnapshot[] = []
  const lists: TeamList[] = []
  let teamCount = 0
  for (const view of file.ligler) {
    const league = leagueOf.get(view.anahtar)
    if (!league) continue
    const map = adminName.get(league)!
    const rows: LeagueTableRow[] = []
    const cleanSheet: RateRow[] = []
    const over25: RateRow[] = []
    for (const entry of view.takimlar) {
      const team = map.get(entry.id) ?? entry.ad
      if (!team) continue
      const row = tableRowOf(entry, team)
      if (row) rows.push(row)
      const rates = rateRowsOf(entry, team)
      if (rates.cleanSheet) cleanSheet.push(rates.cleanSheet)
      if (rates.over25) over25.push(rates.over25)
    }
    if (rows.length === 0) continue
    rows.sort((a, b) => a.rank - b.rank)
    teamCount += rows.length
    const pastedAt = new Date(view.veriAni).toISOString()
    snapshots.push({ id: snapshotId(league, pastedAt), league, pastedAt, rows, source: 'api' })
    for (const [type, rateRows] of [['cleanSheet', cleanSheet], ['over25', over25]] as const) {
      if (rateRows.length > 0) lists.push({ id: teamListId(type, league, pastedAt), type, league, source: API_TEAM_LIST_SOURCE, pastedAt, skipped: [], rows: rateRows })
    }
  }

  // Güncel tablo: ligin en yeni API görüntüsü
  const latest = new Map<string, LeagueTableSnapshot>()
  for (const s of snapshots) if (!latest.has(s.league) || Date.parse(s.pastedAt) > Date.parse(latest.get(s.league)!.pastedAt)) latest.set(s.league, s)
  const tables: LeagueTable[] = [...latest.values()].map((s) => ({ id: s.league, league: s.league, pastedAt: s.pastedAt, rows: s.rows, source: 'api' }))

  const sources = new Map<string, MatchTableSource>()
  for (const { file: fm, match } of matched) {
    const view = views.get(fm.veri)
    if (!view || !leagueOf.has(fm.veri)) continue
    const homeHome = entryOf(fm.veri, fm.ev.id)?.tablo?.ic?.O
    const awayAway = entryOf(fm.veri, fm.dep.id)?.tablo?.dis?.O
    const hh = isCount(homeHome) ? homeHome : null
    const aa = isCount(awayAway) ? awayAway : null
    sources.set(match.id, { source: 'api', at: new Date(view.veriAni).toISOString(), appliedAt, homeHome: hh, awayAway: aa, sample: hh !== null && aa !== null ? hh + aa : null })
  }
  const extras = new Map<string, MatchTeamExtras>()
  for (const { file: fm, match } of matched) {
    const view = views.get(fm.veri)
    if (!view) continue
    const home = teamExtraOf(entryOf(fm.veri, fm.ev.id))
    const away = teamExtraOf(entryOf(fm.veri, fm.dep.id))
    const h2h = h2hOf(fm.h2h, file.tarih)
    if (Object.keys(home).length > 0 || Object.keys(away).length > 0 || h2h)
      extras.set(match.id, { at: new Date(view.veriAni).toISOString(), home, away, ...(h2h ? { h2h } : {}) })
  }
  return { date: file.tarih, matched, unmatched, adminWithout, tables, snapshots, lists, sources, extras, teamCount }
}
