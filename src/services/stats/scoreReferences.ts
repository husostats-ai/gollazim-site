import type { AiVerdict, Match, MatchResult, ScoreLine, Upload } from '../../types'
import { SCORE_PICK_RULE_SINCE } from '../analysis/scoreForecast'
import { stat } from '../analysis/stat'
import { kickoffOf } from '../highlights/highlights'
import { actualScore, scorePredictor, SCORE_SOURCES, type ScoreSourceId } from './scoreStats'
import { inScope, scopeBounds } from './statsSummary'
import { wilsonInterval } from './wilson'
import { formatPlainDate } from '../../utils/format'

// Skor tahminleri deneyinin (yalnızca admin İstatistik) karşılaştırma katmanı:
// - her kaynağın KENDİ maç alt kümesinde "hep 2-1", "hep 1-1" ve "piyasa favorisi" referansları,
// - piyasa favorisi: 1X2 oranlarından marjı arındırılmış en olası sonuç (yalnızca 1/X/2 ölçülür),
// - tam skor ve sonuç oranlarının Wilson %95 aralığı ve "az veri" sınırı,
// - dönem seçici (yeni skor kuralının yürürlük günü dahil).
// Yalnızca ölçer; önerileri, dondurmayı, üye paketini, görselleri ve paylaşım metinlerini etkilemez.

/**
 * Skor deneyinde oran yazılması için en az maç sayısı. Sitenin genel "az veri" kuralı n < 20'dir
 * (statsEngine LOW_SAMPLE_LIMIT); skor deneyinde tam skor isabeti çok düşük oranlı olduğu için daha
 * sıkı tutulur: n < 30 ise yüzde ve aralık yerine "az veri" yazılır.
 */
export const SCORE_MIN_SAMPLE = 30

/** Bir isabet ölçüsü: n maçta hits isabet; n < SCORE_MIN_SAMPLE ise lowData ve oran/aralık null */
export interface ScoreMeasure {
  n: number
  hits: number
  /** Yüzde, bir ondalık; n = 0 ya da az veri ise null */
  rate: number | null
  /** Wilson %95 (0–100, bir ondalık); n = 0 ya da az veri ise null */
  interval: { low: number; high: number } | null
  lowData: boolean
}

export function scoreMeasure(hits: number, n: number): ScoreMeasure {
  const lowData = n < SCORE_MIN_SAMPLE
  return {
    n,
    hits,
    rate: lowData || n === 0 ? null : Math.round((hits / n) * 1000) / 10,
    interval: lowData ? null : wilsonInterval(hits, n),
    lowData,
  }
}

export type ScoreOutcome = 'home' | 'draw' | 'away'
const outcomeOf = (s: ScoreLine): ScoreOutcome => (s.home > s.away ? 'home' : s.home < s.away ? 'away' : 'draw')
/** Eşitlik sırası: skor modelinin seçim kuralıyla (analysis/scoreForecast) aynı, ev > beraberlik > deplasman */
const OUTCOME_ORDER: readonly ScoreOutcome[] = ['home', 'draw', 'away']

/**
 * 1X2 oranlarından marjı orantılı olarak arındırılmış olasılıklar: p_i = (1/o_i) / Σ(1/o_j).
 * Oranlardan biri yoksa ya da 1'den büyük değilse null (market.ts'deki "veri yok" kuralı).
 */
export function marketOutcomeProbs(match: Match): Record<ScoreOutcome, number> | null {
  const odds = [stat(match, 'oddsHome'), stat(match, 'oddsDraw'), stat(match, 'oddsAway')]
  if (odds.some((o) => o === null || !(o > 1))) return null
  const inverse = odds.map((o) => 1 / o!)
  const total = inverse[0] + inverse[1] + inverse[2]
  return { home: inverse[0] / total, draw: inverse[1] / total, away: inverse[2] / total }
}

/**
 * Piyasa favorisi: marjsız olasılığı en yüksek sonuç. İki (ya da üç) sonuç tam eşit olasılıklıysa
 * sıra ev > beraberlik > deplasman'dır (skor modelinin "önce en olası sonuç" kuralıyla aynı); örnek:
 * ev ve deplasman oranı aynıysa favori "ev" sayılır. Oran yoksa null.
 */
export function marketFavorite(match: Match): ScoreOutcome | null {
  const probs = marketOutcomeProbs(match)
  if (!probs) return null
  return OUTCOME_ORDER.reduce((held, o) => (probs[o] > probs[held] ? o : held))
}

/**
 * Maç kaydındaki oranların maç öncesine ait olup olmadığı. Oranlar maçı en son yazan CSV yüklemesinden
 * gelir (match.uploadId); elle düzenleme oranları değiştirmez. 'pre': yükleme başlama anından önce;
 * 'late': başlama anında ya da sonra (oranlar maç içi/sonu olabilir); 'unknown': başlama saati ya da
 * yükleme zamanı bilinmiyor. Yalnızca 'pre' ölçüme girer, diğerleri sayılıp bildirilir.
 */
export function oddsTiming(match: Match, uploadedAt: ReadonlyMap<string, string>): 'pre' | 'late' | 'unknown' {
  const kickoff = kickoffOf(match)
  const at = uploadedAt.get(match.uploadId)
  const uploaded = at ? Date.parse(at) : Number.NaN
  if (!kickoff || Number.isNaN(uploaded)) return 'unknown'
  return uploaded < kickoff.getTime() ? 'pre' : 'late'
}

/** Bir satırın ölçümü. exact ve totalGoalsError piyasa favorisinde yoktur (yalnızca sonuç tahmin eder). */
export interface ScoreCompareRow {
  id: ScoreSourceId | 'market'
  label: string
  n: number
  exact: ScoreMeasure | null
  outcome: ScoreMeasure
  /** Toplam gol ortalama mutlak hata (iki ondalık); n = 0 ya da piyasa favorisi ise null */
  totalGoalsError: number | null
  /** Yalnızca piyasa favorisi: kapsamdaki maçlardan 1X2 oranı olmayan */
  noOdds?: number
  /** Yalnızca piyasa favorisi: oranı var ama maç öncesine ait olduğu doğrulanamayan (dışarıda) */
  oddsNotPreMatch?: number
}

type Scored = { match: Match; actual: ScoreLine }

/** Sabit ya da kaynağa ait skor tahmini satırı: yalnızca tahmini olan maçlar sayılır */
export function scoreCompareRow(id: ScoreSourceId, label: string, scored: Scored[], predict: (m: Match) => ScoreLine | null | undefined): ScoreCompareRow {
  let n = 0
  let exact = 0
  let outcome = 0
  let error = 0
  for (const { match, actual } of scored) {
    const p = predict(match)
    if (!p) continue
    n++
    if (p.home === actual.home && p.away === actual.away) exact++
    if (outcomeOf(p) === outcomeOf(actual)) outcome++
    error += Math.abs(p.home + p.away - (actual.home + actual.away))
  }
  return { id, label, n, exact: scoreMeasure(exact, n), outcome: scoreMeasure(outcome, n), totalGoalsError: n === 0 ? null : Math.round((error / n) * 100) / 100 }
}

export const MARKET_FAVORITE_LABEL = 'Referans: piyasa favorisi'

/** Piyasa favorisinin sonuç (1/X/2) isabeti; oranı olmayan ve oranı maç öncesine ait olmayan maçlar dışarıda */
export function marketFavoriteRow(scored: Scored[], uploadedAt: ReadonlyMap<string, string>, label = MARKET_FAVORITE_LABEL): ScoreCompareRow {
  let n = 0
  let hits = 0
  let noOdds = 0
  let notPre = 0
  for (const { match, actual } of scored) {
    const favorite = marketFavorite(match)
    if (!favorite) {
      noOdds++
      continue
    }
    if (oddsTiming(match, uploadedAt) !== 'pre') {
      notPre++
      continue
    }
    n++
    if (favorite === outcomeOf(actual)) hits++
  }
  return { id: 'market', label, n, exact: null, outcome: scoreMeasure(hits, n), totalGoalsError: null, noOdds, oddsNotPreMatch: notPre }
}

export interface SourceComparison {
  source: ScoreCompareRow
  /** Kaynağın tahmini olan maçların AYNISINDA referanslar */
  same: { ref21: ScoreCompareRow; ref11: ScoreCompareRow; market: ScoreCompareRow }
}

export interface ScoreComparison {
  /** Model ve yapay zekâlar; her biri kendi maç alt kümesindeki referanslarla */
  sources: SourceComparison[]
  /** Skoru girilmiş tüm maçlarda referanslar (hep 1-1, hep 2-1, piyasa favorisi) */
  references: ScoreCompareRow[]
  scored: number
  late: number
}

export interface ScoreComparisonInput {
  /** Kapsamdaki maçlar (dönem filtresi çağıran tarafta uygulanır) */
  matches: Match[]
  results: MatchResult[]
  verdicts: AiVerdict[]
  /** Oranların maç öncesine ait olduğunu doğrulamak için yükleme zamanları */
  uploads: Pick<Upload, 'id' | 'uploadedAt'>[]
}

const REF = (id: 'ref11' | 'ref21') => SCORE_SOURCES.find((s) => s.id === id)!

/** Skor deneyi tablosu: kaynak satırları, alt küme referansları ve genel referanslar */
export function buildScoreComparison({ matches, results, verdicts, uploads }: ScoreComparisonInput): ScoreComparison {
  const resultById = new Map(results.map((r) => [r.matchId, r]))
  const uploadedAt = new Map(uploads.map((u) => [u.id, u.uploadedAt]))
  const scored: Scored[] = matches.flatMap((match) => {
    const actual = actualScore(resultById.get(match.id))
    return actual ? [{ match, actual }] : []
  })
  const scoredIds = new Set(scored.map((s) => s.match.id))
  const ref11 = REF('ref11')
  const ref21 = REF('ref21')
  const sources = SCORE_SOURCES.filter((s) => !s.reference).map((source) => {
    const predict = scorePredictor(source, verdicts)
    const subset = scored.filter(({ match }) => predict(match))
    return {
      source: scoreCompareRow(source.id, source.label, scored, predict),
      same: {
        ref21: scoreCompareRow('ref21', 'aynı maçlarda hep 2-1', subset, scorePredictor(ref21, verdicts)),
        ref11: scoreCompareRow('ref11', 'aynı maçlarda hep 1-1', subset, scorePredictor(ref11, verdicts)),
        market: marketFavoriteRow(subset, uploadedAt, 'aynı maçlarda piyasa favorisi'),
      },
    }
  })
  return {
    sources,
    references: [
      scoreCompareRow('ref11', ref11.label, scored, scorePredictor(ref11, verdicts)),
      scoreCompareRow('ref21', ref21.label, scored, scorePredictor(ref21, verdicts)),
      marketFavoriteRow(scored, uploadedAt),
    ],
    scored: scored.length,
    late: verdicts.filter((v) => v.score && v.scoreLate && scoredIds.has(v.matchId)).length,
  }
}

/** Skor deneyinin dönem seçenekleri. 'rule': yeni skor kuralının yürürlüğe girdiği gün (dahil) ve sonrası. */
export type ScorePeriod = 'rule' | 'all' | 'last7' | 'last30'

export const SCORE_PERIODS: { kind: ScorePeriod; label: string }[] = [
  { kind: 'rule', label: `${formatPlainDate(SCORE_PICK_RULE_SINCE)} sonrası (yeni skor kuralı)` },
  { kind: 'all', label: 'Tümü' },
  { kind: 'last7', label: 'Son 7 gün' },
  { kind: 'last30', label: 'Son 30 gün' },
]

/** Varsayılan dönem: yeni skor kuralı (eski ve yeni kural tek satırda karışmasın) */
export const DEFAULT_SCORE_PERIOD: ScorePeriod = 'rule'

/**
 * Dönemin maç günü sınırları. 'rule' SCORE_PICK_RULE_SINCE (analysis/scoreForecast) gününü DAHİL eder:
 * İstatistik notundaki "6 Aralık'tan itibaren" ifadesiyle aynı. Diğerleri sayfanın ortak kapsam hesabıdır.
 */
export function scorePeriodBounds(period: ScorePeriod, today: string): { from: string | null; to: string | null } {
  if (period === 'rule') return { from: SCORE_PICK_RULE_SINCE, to: null }
  return scopeBounds({ kind: period }, today)
}

/** Dönemdeki maçlar (maçın gününe göre) */
export const matchesInScorePeriod = (matches: Match[], period: ScorePeriod, today: string): Match[] => {
  const bounds = scorePeriodBounds(period, today)
  return matches.filter((m) => inScope(m.date, bounds))
}
