import type { H2hSummary, Match, TeamApiStats, TeamExtra } from '../../types'
import { memberShortName } from '../member/labels'
import type { LeagueMetric, LeagueSummaryEntry, MetricSpread } from './leagueSummary'

// "ÖNE ÇIKAN VERİLER" (yalnızca admin): maçın takım verisinden, yalnızca BETİMLEYİCİ kısa satırlar.
// Saf fonksiyon: hesaplara, eşiklere, yıldıza, sıralamaya, elemelere ve üye paketine GİRMEZ.
// Sıralama tarafsızdır: maçlar başlama saatine göre, maç içinde satırlar sabit tür sırasıyla. Puanlama yoktur.
// Koşulu sağlamayan ya da örneklem eşiğinin altındaki satır hiç üretilmez.

/** Sekmenin sabit uyarısı */
export const STAT_LINES_DISCLAIMER = 'Betimleyici bilgi; tahmin ya da öneri değildir. Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+'
/** Kopyalanan metnin sabit dipnotu */
export const STAT_LINES_COPY_NOTE = 'Bilgi notu, tahmin değildir'
/** Hiç satır yoksa */
export const STAT_LINES_EMPTY = 'Bugün için kriteri sağlayan veri yok'
/** Günlük sınır aşıldığında */
export const statLinesLimitNote = (shown: number, total: number): string => `Bugünkü sınır: ${total} satırın ilk ${shown} satırı gösteriliyor (maç saatine göre erken olanlar).`
/** Tümü açıkken (yalnızca admin sekmesi) */
export const statLinesAllNote = (total: number): string => `Günün ${total} satırının tümü gösteriliyor (maç saatine göre).`

export const MAX_LINES_PER_MATCH = 3
export const MAX_LINES_PER_DAY = 12
/** Maç sayısına dayanan satırlar (2.5 ÜST, KG VAR, gol yemediği maç, ilk yarı): ilgili ev / dış maç sayısı en az */
export const MIN_SIDE_MATCHES = 8
/** Gol payı satırları (ilk 30 dk, 15 dk dilimi) ve golcü payı: ilgili toplam gol en az */
export const MIN_GOALS = 15
/** Lig ortalamasından en az sapma (yüzde puanı) */
export const MIN_GAP = 8
/** Golcü payı en az (%) */
export const MIN_SCORER_SHARE = 40
/** H2H: en az karşılaşma */
export const MIN_H2H = 3

/** Sabit tür sırası (maç içinde satırlar bu sırayla) */
export const STAT_LINE_KINDS = ['first30', 'sideRate', 'cleanSheet', 'firstHalf', 'minutes15', 'scorer', 'last5', 'h2h'] as const
export type StatLineKind = (typeof STAT_LINE_KINDS)[number]

export interface StatLine {
  kind: StatLineKind
  text: string
}

export interface StatLineInput {
  match: Pick<Match, 'id' | 'date' | 'time' | 'league' | 'home' | 'away' | 'teamExtras'>
  /** Doğrulanmış lig tablosu satırındaki son 5 maç ("WDLWW", soldan sağa eskiden yeniye); yoksa null */
  last5: { home: string | null; away: string | null }
  /** Maçın ligi için lig özeti; yoksa null (lig dağılımına dayanan satırlar üretilmez) */
  summary: LeagueSummaryEntry | null
}

type Side = 'home' | 'away'
const SIDES: Side[] = ['home', 'away']
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const round = (n: number): number => Math.round(n)
const pctOf = (part: number, whole: number): number => (100 * part) / whole

// ---------------------------------------------------------------- Türkçe ek: "%41'i", "%30'u", "%50'si"

const ONES = ['ı', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'] // 0 (sıfır), 1 bir, 2 iki, 3 üç, 4 dört, 5 beş, 6 altı, 7 yedi, 8 sekiz, 9 dokuz
const TENS = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'] // 10 on, 20 yirmi, 30 otuz, 40 kırk, 50 elli, 60 altmış, 70 yetmiş, 80 seksen, 90 doksan
/** Yüzdenin iyelik eki ile yazımı: 41 → "%41'i", 30 → "%30'u", 100 → "%100'ü" */
export function percentOf(n: number): string {
  const v = Math.round(n)
  const suffix = v === 100 ? 'ü' : v % 10 !== 0 || v === 0 ? ONES[v % 10] : TENS[Math.floor(v / 10) % 10]
  return `%${v}'${suffix}`
}
/** Belirtme hâli: 40 → "%40'ını", 50 → "%50'sini", 41 → "%41'ini" */
export function percentOfAcc(n: number): string {
  const base = percentOf(n)
  return `${base}n${base.slice(-1)}`
}

// ---------------------------------------------------------------- lig dağılımı koşulu

/** Değer lig dağılımının en üst ya da en alt %10'unda VE lig ortalamasından en az MIN_GAP puan uzaksa true */
export function standsOut(share: number, s: MetricSpread | undefined): boolean {
  if (!s || !Number.isFinite(share)) return false
  const edge = share >= s.p90 || share <= s.p10
  return edge && Math.abs(share - s.mean) >= MIN_GAP
}
const avgText = (s: MetricSpread): string => `lig ort. %${round(s.mean)}`

const sideTeam = (m: StatLineInput['match'], side: Side): string => (side === 'home' ? m.home : m.away)
const sidePlace = (m: StatLineInput['match'], side: Side): string => (side === 'home' ? `${m.home} evinde` : `${m.away} deplasmanda`)
const statsOf = (m: StatLineInput['match'], side: Side): TeamApiStats | undefined => m.teamExtras?.[side]?.stats
const extraOf = (m: StatLineInput['match'], side: Side): TeamExtra | undefined => m.teamExtras?.[side]

// ---------------------------------------------------------------- türler

/** 1) İlk 30 dk'da atılan / yenen gol payı (takımın tüm lig maçları) */
function first30Lines({ match, summary }: StatLineInput): string[] {
  const out: string[] = []
  for (const side of SIDES) {
    const f = extraOf(match, side)?.first30
    for (const [kind, label, metric] of [
      ['scored', 'attığı', 'first30_scored'],
      ['conceded', 'yediği', 'first30_conceded'],
    ] as const) {
      const part = f?.[kind]
      if (!part || !isCount(part.goals) || !isCount(part.total) || part.total < MIN_GOALS || part.goals > part.total) continue
      const share = pctOf(part.goals, part.total)
      const s = summary?.metrics[metric]
      if (!standsOut(share, s)) continue
      out.push(`${sideTeam(match, side)}: ${label} golün ${percentOf(share)} ilk 30 dk'da (${part.goals}/${part.total}) · ${avgText(s!)}`)
    }
  }
  return out
}

/** Ev sahibinin iç saha, deplasmanın dış saha maç sayısı (MIN_SIDE_MATCHES altındaysa null) */
const sidePlayed = (stats: TeamApiStats | undefined, side: Side): number | null => {
  const n = stats?.rates[side].played
  return isCount(n) && n >= MIN_SIDE_MATCHES ? n : null
}

/** 2) Ev sahibi evinde / deplasman dışarıda 2.5 ÜST ve KG VAR biten maç */
function sideRateLines({ match, summary }: StatLineInput): string[] {
  const out: string[] = []
  for (const side of SIDES) {
    const stats = statsOf(match, side)
    const n = sidePlayed(stats, side)
    if (!stats || n === null) continue
    for (const [key, label] of [
      ['over25', '2.5 ÜST'],
      ['btts', 'KG VAR'],
    ] as const) {
      const c = stats.rates[side][key].count
      if (!isCount(c) || c > n) continue
      const share = pctOf(c, n)
      const s = summary?.metrics[`${side}_${key}` as LeagueMetric]
      if (!standsOut(share, s)) continue
      out.push(`${sidePlace(match, side)}: ${label} biten maç %${round(share)} (${c}/${n}) · ${avgText(s!)}`)
    }
  }
  return out
}

/** 3) Gol yemediği maç (ev sahibi evinde / deplasman dışarıda) */
function cleanSheetLines({ match, summary }: StatLineInput): string[] {
  const out: string[] = []
  for (const side of SIDES) {
    const stats = statsOf(match, side)
    const n = sidePlayed(stats, side)
    if (!stats || n === null) continue
    const c = stats.rates[side].cleanSheet.count
    if (!isCount(c) || c > n) continue
    const share = pctOf(c, n)
    const s = summary?.metrics[`${side}_cs` as LeagueMetric]
    if (!standsOut(share, s)) continue
    out.push(`${sidePlace(match, side)}: gol yemediği maç %${round(share)} (${c}/${n}) · ${avgText(s!)}`)
  }
  return out
}

/**
 * Takım verisi ilk yarı için yalnız yüzde verir: pay = yüzde × n / 100 (yuvarlanmış). Pay geri hesaplanınca aynı
 * yüzdeyi vermiyorsa (yüzde farklı bir paydadan gelmiş) pay uydurulmaz, "(n maç)" yazılır.
 */
export function fractionOf(percent: number, n: number): string {
  const hits = Math.round((percent * n) / 100)
  return n > 0 && hits <= n && Math.round((100 * hits) / n) === percent ? `${hits}/${n}` : `${n} maç`
}

/** 4) İlk yarıda gol attığı / yediği maç (ev sahibi evinde / deplasman dışarıda) */
function firstHalfLines({ match, summary }: StatLineInput): string[] {
  const out: string[] = []
  for (const side of SIDES) {
    const stats = statsOf(match, side)
    const n = sidePlayed(stats, side)
    if (!stats || n === null) continue
    const f = stats.firstHalf[side]
    for (const [share, label, key] of [
      [f.scoredPct, 'attığı', 'fh_scored'],
      [f.concededPct, 'yediği', 'fh_conceded'],
    ] as const) {
      if (!isCount(share) || share > 100) continue
      const s = summary?.metrics[`${side}_${key}` as LeagueMetric]
      if (!standsOut(share, s)) continue
      out.push(`${sidePlace(match, side)}: ilk yarıda gol ${label} maç %${share} (${fractionOf(share, n)}) · ${avgText(s!)}`)
    }
  }
  return out
}

/** 5) Maçlarındaki gollerin (attığı + yediği) en yoğun 15 dk dilimine düşen payı (tüm lig maçları) */
function minutes15Lines({ match, summary }: StatLineInput): string[] {
  const out: string[] = []
  for (const side of SIDES) {
    const stats = statsOf(match, side)
    if (!stats) continue
    const m = stats.minutes15.overall
    const buckets = stats.minutes15.buckets
    if (m.scored.length !== buckets.length || m.conceded.length !== buckets.length || buckets.length === 0) continue
    const goals = buckets.map((_, i) => (isCount(m.scored[i]) && isCount(m.conceded[i]) ? m.scored[i]! + m.conceded[i]! : null))
    if (goals.some((g) => g === null)) continue
    const list = goals as number[]
    const total = list.reduce((a, b) => a + b, 0)
    if (total < MIN_GOALS) continue
    // En yoğun dilim; eşitlikte erken olan
    const top = list.reduce((best, g, i) => (g > list[best] ? i : best), 0)
    const share = pctOf(list[top], total)
    const s = summary?.metrics.top15_share
    if (!standsOut(share, s)) continue
    out.push(`${sideTeam(match, side)}: maçlarındaki gollerin ${percentOf(share)} ${buckets[top].replace('-', '–')} dk diliminde (${list[top]}/${total}) · en yoğun dilim lig ort. %${round(s!.mean)}`)
  }
  return out
}

/** 6) Golcü payı: takımın lig gollerinin en az %40'ı tek oyuncudan ve takım golü en az 15 */
function scorerLines({ match }: StatLineInput): string[] {
  const out: string[] = []
  for (const side of SIDES) {
    const extra = extraOf(match, side)
    const ha = extra?.stats?.homeAway
    const top = extra?.scorers?.[0]
    if (!top || !ha?.home || !ha.away || !isCount(top.goals) || !isCount(ha.home.scored) || !isCount(ha.away.scored)) continue
    const teamGoals = ha.home.scored + ha.away.scored
    if (teamGoals < MIN_GOALS || top.goals > teamGoals) continue
    const share = pctOf(top.goals, teamGoals)
    if (share < MIN_SCORER_SHARE) continue
    out.push(`${memberShortName(top.name)}, ${sideTeam(match, side)} takımının lig gollerinin ${percentOfAcc(share)} attı (${top.goals}/${teamGoals})`)
  }
  return out
}

/** 7) Son 5 maç serisi (yalnızca 5 maç tam doluysa): sabit kalıplar, en özel olan */
export function last5Text(form: string | null): string | null {
  if (!form || !/^[WDL]{5}$/.test(form)) return null
  if (form === 'WWWWW') return 'son 5 maçının hepsini kazandı'
  if (form === 'LLLLL') return 'son 5 maçının hepsini kaybetti'
  if (form === 'DDDDD') return 'son 5 maçının hepsi berabere bitti'
  if (!form.includes('L')) return '5 maçtır yenilmiyor'
  if (!form.includes('W')) return '5 maçtır kazanamıyor'
  return null
}
function last5Lines({ match, last5 }: StatLineInput): string[] {
  return SIDES.flatMap((side) => {
    const t = last5Text(last5[side])
    return t ? [`${sideTeam(match, side)}: ${t}`] : []
  })
}

/** 8) H2H: son karşılaşmaların (en az 3) HEPSİNDE aynı yönde sabit kalıplar */
export function h2hTexts(h: H2hSummary | undefined, home: string, away: string): string[] {
  if (!h || !isCount(h.matches) || h.matches < MIN_H2H) return []
  const n = h.matches
  if (h.homeWins + h.draws + h.awayWins !== n || h.over25 > n || h.btts > n) return []
  const head = `Son ${n} karşılaşma`
  const out: string[] = []
  if (h.homeWins === n) out.push(`${head}: hepsini ${home} kazandı (${n}/${n})`)
  if (h.awayWins === n) out.push(`${head}: hepsini ${away} kazandı (${n}/${n})`)
  if (h.draws === n) out.push(`${head}: hepsi berabere bitti (${n}/${n})`)
  if (h.over25 === n) out.push(`${head}: hepsi 2.5 ÜST bitti (${n}/${n})`)
  if (h.over25 === 0) out.push(`${head}: hiçbiri 2.5 ÜST bitmedi (0/${n})`)
  if (h.btts === n) out.push(`${head}: hepsinde iki takım da gol attı (${n}/${n})`)
  if (h.btts === 0) out.push(`${head}: hiçbirinde iki takım birden gol atmadı (0/${n})`)
  return out
}
const h2hLines = ({ match }: StatLineInput): string[] => h2hTexts(match.teamExtras?.h2h, match.home, match.away)

const BUILDERS: Record<StatLineKind, (input: StatLineInput) => string[]> = {
  first30: first30Lines,
  sideRate: sideRateLines,
  cleanSheet: cleanSheetLines,
  firstHalf: firstHalfLines,
  minutes15: minutes15Lines,
  scorer: scorerLines,
  last5: last5Lines,
  h2h: h2hLines,
}

/** Maçın satırları: sabit tür sırasıyla, en fazla MAX_LINES_PER_MATCH */
export function matchStatLines(input: StatLineInput): StatLine[] {
  return STAT_LINE_KINDS.flatMap((kind) => BUILDERS[kind](input).map((text) => ({ kind, text }))).slice(0, MAX_LINES_PER_MATCH)
}

export interface DayStatLines {
  matches: { match: StatLineInput['match']; lines: StatLine[] }[]
  /** Günlük sınır yüzünden kesildiyse kesilmeden önceki toplam satır */
  truncatedFrom: number | null
}

/** Maç sırası: başlama saati (saatsiz maçlar sonda), sonra lig, ev sahibi, deplasman, kimlik */
export const byKickoff = (a: StatLineInput['match'], b: StatLineInput['match']): number =>
  (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || (a.league ?? '').localeCompare(b.league ?? '') || a.home.localeCompare(b.home) || a.away.localeCompare(b.away) || a.id.localeCompare(b.id)

/**
 * Günün satırları: maçlar saat sırasıyla; satırı olmayan maç yok; günde en fazla maxLines (erken maçlar kalır).
 * Üye paketi her zaman varsayılan sınırı kullanır; yalnızca admin sekmesi "Tümünü göster" için sınırsız (Infinity) çağırır.
 */
export function dayStatLines(inputs: readonly StatLineInput[], maxLines: number = MAX_LINES_PER_DAY): DayStatLines {
  const all = [...inputs]
    .sort((a, b) => byKickoff(a.match, b.match))
    .map((input) => ({ match: input.match, lines: matchStatLines(input) }))
    .filter((m) => m.lines.length > 0)
  const total = all.reduce((n, m) => n + m.lines.length, 0)
  if (total <= maxLines) return { matches: all, truncatedFrom: null }
  const out: DayStatLines['matches'] = []
  let left = maxLines
  for (const m of all) {
    if (left <= 0) break
    const lines = m.lines.slice(0, left)
    out.push({ match: m.match, lines })
    left -= lines.length
  }
  return { matches: out, truncatedFrom: total }
}

/** Satır kopyası: maç adı + satır + sabit dipnot */
export const lineCopyText = (match: StatLineInput['match'], line: StatLine): string => `${match.home} – ${match.away}: ${line.text}\n${STAT_LINES_COPY_NOTE}`
/** Maçın bütün satırlarının kopyası */
export const matchCopyText = (match: StatLineInput['match'], lines: readonly StatLine[]): string =>
  [`${match.home} – ${match.away}`, ...lines.map((l) => `• ${l.text}`), STAT_LINES_COPY_NOTE].join('\n')
