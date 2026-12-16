import { describe, expect, it } from 'vitest'
import type { AiVerdict, Match, MatchResult, ScoreLine } from '../../types'
import { SCORE_PICK_RULE_SINCE } from '../analysis/scoreForecast'
import {
  buildScoreComparison,
  DEFAULT_SCORE_PERIOD,
  marketFavorite,
  marketFavoriteRow,
  marketOutcomeProbs,
  matchesInScorePeriod,
  oddsTiming,
  SCORE_MIN_SAMPLE,
  SCORE_PERIODS,
  scoreMeasure,
  scorePeriodBounds,
} from './scoreReferences'
import { buildScoreStats } from './scoreStats'
import { LOW_SAMPLE_LIMIT } from './statsEngine'
import { wilsonInterval } from './wilson'

const NOW = '2026-12-07T12:00:00.000Z'
// Maçlar 2026-12-07 20:00 (TR) = 17:00 UTC'de başlar; yükleme "pre" 09:00 UTC, "late" 18:00 UTC
const UPLOADS = [
  { id: 'pre', uploadedAt: '2026-12-07T09:00:00.000Z' },
  { id: 'late', uploadedAt: '2026-12-07T18:00:00.000Z' },
]
const ODDS_HOME_FAV = { oddsHome: 1.5, oddsDraw: 4, oddsAway: 6 }
const ODDS_AWAY_FAV = { oddsHome: 5, oddsDraw: 4, oddsAway: 1.7 }

const match = (id: string, opts: { best?: ScoreLine; odds?: Record<string, number>; uploadId?: string; date?: string; time?: string } = {}): Match => ({
  id,
  uploadId: opts.uploadId ?? 'pre',
  date: opts.date ?? '2026-12-07',
  time: 'time' in opts ? opts.time : '20:00',
  home: `Ev ${id}`,
  away: `Dep ${id}`,
  stats: { ...(opts.odds ?? {}) },
  ...(opts.best && { scoreSnapshot: { source: 'market' as const, takenAt: NOW, best: opts.best } }),
})
const result = (matchId: string, ftHome: number, ftAway: number): MatchResult => ({
  matchId,
  status: 'completed',
  htHome: 0,
  htAway: 0,
  ftHome,
  ftAway,
  cornersHome: null,
  cornersAway: null,
  cardsHome: null,
  cardsAway: null,
  updatedAt: NOW,
})
const ai = (matchId: string, provider: AiVerdict['provider'], score: ScoreLine): AiVerdict => ({
  id: `${matchId}|${provider}`,
  matchId,
  date: '2026-12-07',
  provider,
  decision: 'strong',
  reason: '',
  risk: '',
  savedAt: NOW,
  score,
  scoreLate: false,
})

describe('Wilson aralığı ve az veri sınırı', () => {
  it(`n < ${SCORE_MIN_SAMPLE}: oran ve aralık yok, "az veri"`, () => {
    expect(SCORE_MIN_SAMPLE).toBe(30)
    // Sitenin genel kuralından (n < 20) daha sıkı
    expect(SCORE_MIN_SAMPLE).toBeGreaterThan(LOW_SAMPLE_LIMIT)
    expect(scoreMeasure(10, 29)).toEqual({ n: 29, hits: 10, rate: null, interval: null, lowData: true })
    expect(scoreMeasure(0, 0)).toMatchObject({ rate: null, interval: null, lowData: true })
  })

  it('n = 30: oran yazılır ve aralık mevcut Wilson yardımcısıyla aynıdır', () => {
    const m = scoreMeasure(12, 30)
    expect(m.lowData).toBe(false)
    expect(m.rate).toBe(40)
    expect(m.interval).toEqual(wilsonInterval(12, 30))
    expect(scoreMeasure(1, 3 * 10 + 7).rate).toBe(2.7)
  })
})

describe('piyasa favorisi', () => {
  it('1X2 oranlarından orantılı marj arındırma: olasılıklar toplamı 1', () => {
    const p = marketOutcomeProbs(match('x', { odds: { oddsHome: 2, oddsDraw: 4, oddsAway: 4 } }))!
    // 1/2 + 1/4 + 1/4 = 1 (marj yok) → 0,5 / 0,25 / 0,25
    expect(p.home).toBeCloseTo(0.5, 12)
    expect(p.draw).toBeCloseTo(0.25, 12)
    const q = marketOutcomeProbs(match('y', { odds: { oddsHome: 1.8, oddsDraw: 3.6, oddsAway: 4.5 } }))!
    const inv = 1 / 1.8 + 1 / 3.6 + 1 / 4.5
    expect(q.home).toBeCloseTo(1 / 1.8 / inv, 12)
    expect(q.home + q.draw + q.away).toBeCloseTo(1, 12)
    expect(marketFavorite(match('z', { odds: ODDS_AWAY_FAV }))).toBe('away')
  })

  it('oran eksik ya da 1\'den büyük değilse favori yok', () => {
    expect(marketFavorite(match('a', { odds: { oddsHome: 1.5, oddsDraw: 4 } }))).toBeNull()
    expect(marketFavorite(match('b', { odds: { oddsHome: 1, oddsDraw: 4, oddsAway: 6 } }))).toBeNull()
  })

  it('eşitlik: ev > beraberlik > deplasman', () => {
    expect(marketFavorite(match('e1', { odds: { oddsHome: 2.6, oddsDraw: 4, oddsAway: 2.6 } }))).toBe('home')
    expect(marketFavorite(match('e2', { odds: { oddsHome: 4, oddsDraw: 2.6, oddsAway: 2.6 } }))).toBe('draw')
    expect(marketFavorite(match('e3', { odds: { oddsHome: 3, oddsDraw: 3, oddsAway: 3 } }))).toBe('home')
  })

  it('oranın maç öncesine ait olduğu yükleme zamanından doğrulanır', () => {
    const at = new Map(UPLOADS.map((u) => [u.id, u.uploadedAt]))
    expect(oddsTiming(match('p'), at)).toBe('pre')
    expect(oddsTiming(match('l', { uploadId: 'late' }), at)).toBe('late')
    expect(oddsTiming(match('u', { uploadId: 'yok' }), at)).toBe('unknown')
    expect(oddsTiming(match('t', { time: undefined }), at)).toBe('unknown')
  })

  it('oranı olmayan ve maç öncesine ait olmayan maçlar dışarıda, sayıları bildirilir', () => {
    const at = new Map(UPLOADS.map((u) => [u.id, u.uploadedAt]))
    const row = marketFavoriteRow(
      [
        { match: match('1', { odds: ODDS_HOME_FAV }), actual: { home: 2, away: 0 } }, // isabet
        { match: match('2', { odds: ODDS_AWAY_FAV }), actual: { home: 1, away: 1 } }, // ıska
        { match: match('3'), actual: { home: 0, away: 1 } }, // oran yok
        { match: match('4', { odds: ODDS_HOME_FAV, uploadId: 'late' }), actual: { home: 3, away: 0 } }, // maç sonrası
      ],
      at,
    )
    expect(row).toMatchObject({ n: 2, noOdds: 1, oddsNotPreMatch: 1, exact: null, totalGoalsError: null })
    expect(row.outcome).toMatchObject({ n: 2, hits: 1, lowData: true })
  })
})

describe('aynı maçlarda referans', () => {
  // Elle hesaplanmış örnek. Gerçek skorlar: a 2-1, b 1-1, c 0-2, d 2-1, e 1-0
  // Model tahmini a, b, c'de; ChatGPT yalnızca d'de; Gemini ve Claude hiç yok.
  const matches = [
    match('a', { best: { home: 2, away: 1 }, odds: ODDS_HOME_FAV }),
    match('b', { best: { home: 1, away: 0 }, odds: ODDS_HOME_FAV }),
    match('c', { best: { home: 1, away: 1 } }), // oran yok
    match('d', { odds: ODDS_AWAY_FAV }),
    match('e', { odds: ODDS_HOME_FAV, uploadId: 'late' }),
  ]
  const results = [result('a', 2, 1), result('b', 1, 1), result('c', 0, 2), result('d', 2, 1), result('e', 1, 0)]
  const verdicts = [ai('d', 'chatgpt', { home: 1, away: 1 })]
  const cmp = buildScoreComparison({ matches, results, verdicts, uploads: UPLOADS })
  const source = (id: string) => cmp.sources.find((s) => s.source.id === id)!

  it('kaynak satırı mevcut buildScoreStats ile aynı sayıları verir', () => {
    const old = buildScoreStats({ matches, results, verdicts })
    for (const s of cmp.sources) {
      const o = old.rows.find((r) => r.id === s.source.id)!
      expect(s.source.n).toBe(o.n)
      expect(s.source.totalGoalsError).toBe(o.totalGoalsError)
      if (o.n > 0) expect(s.source.exact!.hits / o.n).toBeCloseTo(o.exact! / 100, 3)
    }
    expect(cmp.scored).toBe(5)
  })

  it('Model alt kümesi (a, b, c): hep 2-1, hep 1-1 ve piyasa favorisi', () => {
    const { same } = source('model')
    // hep 2-1: a tam + sonuç; b ıska (beraberlik); c ıska. Gol hatası |3-3|+|3-2|+|3-2| = 2 → 0,67
    expect(same.ref21).toMatchObject({ n: 3, totalGoalsError: 0.67 })
    expect(same.ref21.exact).toMatchObject({ hits: 1, n: 3 })
    expect(same.ref21.outcome).toMatchObject({ hits: 1, n: 3 })
    // hep 1-1: b tam; sonuç yalnızca b. Gol hatası 1 + 0 + 0 = 1 → 0,33
    expect(same.ref11).toMatchObject({ n: 3, totalGoalsError: 0.33 })
    expect(same.ref11.exact).toMatchObject({ hits: 1 })
    expect(same.ref11.outcome).toMatchObject({ hits: 1 })
    // piyasa: a (ev favori, ev kazandı: isabet), b (ev favori, beraberlik: ıska), c oran yok
    expect(same.market).toMatchObject({ n: 2, noOdds: 1, oddsNotPreMatch: 0 })
    expect(same.market.outcome).toMatchObject({ hits: 1, n: 2 })
  })

  it('ChatGPT alt kümesi (yalnızca d); tahmini olmayan kaynakta referans da 0 maç', () => {
    const { same } = source('chatgpt')
    expect(same.ref21).toMatchObject({ n: 1, totalGoalsError: 0 })
    expect(same.ref21.exact).toMatchObject({ hits: 1 })
    expect(same.market.outcome).toMatchObject({ hits: 0, n: 1 }) // deplasman favori, ev kazandı
    expect(source('gemini').same.ref21.n).toBe(0)
    expect(source('gemini').same.market).toMatchObject({ n: 0, noOdds: 0 })
  })

  it('genel referanslar skoru girilmiş tüm maçlarda; piyasa favorisinde maç sonrası oran dışarıda', () => {
    const [ref11, ref21, market] = cmp.references
    expect(ref11).toMatchObject({ id: 'ref11', n: 5 })
    expect(ref21).toMatchObject({ id: 'ref21', n: 5 })
    expect(ref21.exact).toMatchObject({ hits: 2 })
    // a isabet, b ıska, d ıska; c oran yok; e maç sonrası yüklenmiş
    expect(market).toMatchObject({ id: 'market', label: 'Referans: piyasa favorisi', n: 3, noOdds: 1, oddsNotPreMatch: 1 })
    expect(market.outcome).toMatchObject({ hits: 1, n: 3 })
  })
})

describe('dönem seçici', () => {
  it('varsayılan yeni skor kuralı dönemidir ve kesim günü dahildir', () => {
    expect(DEFAULT_SCORE_PERIOD).toBe('rule')
    expect(SCORE_PERIODS.map((p) => p.label)).toEqual(['6 Aralık 2026 sonrası (yeni skor kuralı)', 'Tümü', 'Son 7 gün', 'Son 30 gün'])
    expect(scorePeriodBounds('rule', '2026-12-16')).toEqual({ from: SCORE_PICK_RULE_SINCE, to: null })
    const ms = [match('m1', { date: '2026-12-05' }), match('m2', { date: '2026-12-06' }), match('m3', { date: '2026-12-15' })]
    expect(matchesInScorePeriod(ms, 'rule', '2026-12-16').map((m) => m.id)).toEqual(['m2', 'm3'])
    expect(matchesInScorePeriod(ms, 'all', '2026-12-16')).toHaveLength(3)
    expect(matchesInScorePeriod(ms, 'last7', '2026-12-16').map((m) => m.id)).toEqual(['m3'])
    expect(matchesInScorePeriod(ms, 'last30', '2026-12-16')).toHaveLength(3)
  })
})
