import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import { buildScoreSnapshot, SCORE_PICK_RULE, SCORE_PICK_RULE_SINCE, scoreForecast, snapshotToSave } from '../analysis/scoreForecast'
import { buildSideGoalsModel } from '../analysis/sideGoals/sideGoals'
import { makeMatch } from '../analysis/testUtils'
import { kickoffOf } from '../highlights/highlights'
import type { Match, MatchResult, ScoreSnapshot } from '../../types'
import { buildScoreStats, MODEL_SCORE_TEXT, SCORE_RULE_NOTE } from './scoreStats'
import { buildStatsSummary } from './statsSummary'

// Skor tahmininin seçim kuralı (6 Aralık 2026): önce en olası sonuç (1/X/2), sonra o sonucun en olası skoru.
// Olasılıklar ve "Skor olasılıkları" dağılımı (ilk 3) değişmez; yalnız tahmin skoru (best) değişir.
// Eski dondurulmuş tahminler değiştirilmez.

const NOW = '2026-12-06T18:00:00.000Z'
/** Ev sahibi favori (marjsız ~%46), ama tek hücre olarak en olası skor 1-1 */
const homeFavourite = () => makeMatch({ oddsHome: 2.1, oddsDraw: 3.3, oddsAway: 3.6, oddsOver25: 2.1, oddsUnder25: 1.75 })
const score = (s: { home: number; away: number }) => `${s.home}-${s.away}`

describe('seçim kuralı: önce en olası sonuç, sonra o sonucun en olası skoru', () => {
  it('tek hücre beraberlik en yüksek, sonuç favori galibiyeti: eski kural 1-1, yeni kural 1-0', () => {
    const f = scoreForecast(homeFavourite())!
    // Dağılım aynı: ilk 3 hücre olasılık sırasıyla, en üstte 1-1 (eski kuralın seçimi).
    expect(f.top.map(score)).toEqual(['1-1', '1-0', '2-1'])
    expect(f.outcome.home).toBeGreaterThan(f.outcome.draw)
    expect(f.outcome.home).toBeGreaterThan(f.outcome.away)
    // Yeni kural: ev galibiyeti içindeki en olası hücre.
    expect(score(f.best)).toBe('1-0')
    expect(f.best.probability).toBeLessThan(f.top[0].probability)
  })

  it('en olası hücre zaten favori sonuçtaysa iki kural aynı skoru verir', () => {
    const away = scoreForecast(makeMatch({ oddsHome: 8.5, oddsDraw: 6.3, oddsAway: 1.28, oddsOver25: 1.42, oddsUnder25: 2.62 }))!
    expect(score(away.top[0])).toBe('0-2')
    expect(score(away.best)).toBe('0-2')
  })

  it('beraberlik en olası sonuçsa beraberlik skoru seçilir (kural beraberliği yasaklamaz)', () => {
    // Çok düşük gol beklentisi ve dengeli taraflar: beraberlik 1/X/2'de en yüksek.
    const f = scoreForecast(makeMatch({ homeXg: 0.35, awayXg: 0.35 }))!
    expect(f.outcome.draw).toBeGreaterThan(f.outcome.home)
    expect(score(f.best)).toBe('0-0')
  })

  it('sonuç eşitliğinde ev > beraberlik > deplasman; xG kaynağında da aynı kural', () => {
    const even = scoreForecast(makeMatch({ homeXg: 1.3, awayXg: 1.3 }))!
    expect(even.outcome.home).toBeCloseTo(even.outcome.away, 12)
    expect(even.best.home).toBeGreaterThan(even.best.away)
    expect(even.source).toBe('xg')
  })

  it('olasılıklar, toplam gol dağılımı ve beklenen gol kuraldan etkilenmez', () => {
    const f = scoreForecast(homeFavourite())!
    expect(f.totals.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6)
    expect(f.outcome.home + f.outcome.draw + f.outcome.away).toBeCloseTo(1, 6)
    expect(f.expectedGoals).toBeCloseTo(buildSideGoalsModel(homeFavourite())!.main.home + buildSideGoalsModel(homeFavourite())!.main.away, 10)
  })
})

describe('dondurma: yalnız yeni görüntüler yeni kuralla', () => {
  it('yeni görüntü: best yeni kuralın skoru, bestRule işaretli; ilk 3 ve 1/X/2 aynen', () => {
    const snap = buildScoreSnapshot(homeFavourite(), NOW)
    expect(snap.best).toEqual({ home: 1, away: 0 })
    expect(snap.bestRule).toBe(SCORE_PICK_RULE)
    expect(snap.top!.map(score)).toEqual(['1-1', '1-0', '2-1'])
    // Veri yoksa kural alanı da yok.
    expect(buildScoreSnapshot(makeMatch({ over25Pct: 90 }), NOW)).toEqual({ source: 'none', takenAt: NOW })
  })

  it('eski dondurulmuş tahmin (bestRule yok, 1-1) değişmez: yeniden alınmaz, istatistikte aynen kullanılır', () => {
    const old: ScoreSnapshot = { source: 'market', takenAt: '2026-11-20T21:00:00.000Z', best: { home: 1, away: 1 }, top: [{ home: 1, away: 1, percent: 12.5 }, { home: 1, away: 0, percent: 11.9 }, { home: 2, away: 1, percent: 9 }], outcome: { home: 46.1, draw: 26.4, away: 27.5 }, expectedGoals: 2.4 }
    const match: Match = { ...homeFavourite(), scoreSnapshot: old }
    expect(snapshotToSave(match, 'completed', NOW)).toBeNull()
    expect(match.scoreSnapshot).toBe(old)
    expect(match.scoreSnapshot).not.toHaveProperty('bestRule')
    const result: MatchResult = { matchId: match.id, status: 'completed', htHome: 0, htAway: 0, ftHome: 1, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: NOW }
    const model = buildScoreStats({ matches: [match], results: [result], verdicts: [] }).rows.find((r) => r.id === 'model')!
    // Eski 1-1 tahmini, 1-1 biten maçta tam isabet sayılır (yeni kural 1-0 derdi).
    expect(model).toMatchObject({ n: 1, exact: 100, outcome: 100 })
  })
})

describe('metinler', () => {
  it('kart ve yorum özeti: kural notu ve "tahmin skoru" açıklaması', () => {
    expect(SCORE_PICK_RULE_SINCE).toBe('2026-12-06')
    expect(SCORE_RULE_NOTE).toBe("6 Aralık 2026'dan itibaren skor seçimi: önce en olası sonuç, sonra o sonucun en olası skoru; öncesi eski kuralla (1-1 ağırlıklı) yazıldı, iki dönem karışır.")
    expect(MODEL_SCORE_TEXT).toContain('önce en olası sonuç, sonra o sonucun en olası skoru')
    const match = homeFavourite()
    const picks = [{ id: 'p1', matchId: match.id, categoryId: 'over25' as const, date: match.date, percent: 80, threshold: 75, outcome: 'won' as const, frozenAt: NOW }]
    const summary = buildStatsSummary({ now: new Date(NOW), today: '2026-12-06', scope: { kind: 'all' }, includeGuide: false, picks, matches: [match], results: [], verdicts: [], shared: [], thresholds: defaultThresholds(), marketConflictLimit: 25 })
    expect(summary).toContain(SCORE_RULE_NOTE)
    expect(summary).toContain(`Model: ${MODEL_SCORE_TEXT}.`)
    expect(summary).not.toContain('alınan en olası skor')
  })
})

// Yerel kontrol (CI'da atlanır): 4 Aralık yedeğinde, backtest örnekleminin sınama kısmında (10 Kasım–3 Aralık,
// 499 maç) yeni kuralın sonuçları backtest raporundaki B satırıyla aynı mı: 1/X/2 %60,7 (303), tam skor %14,0 (70),
// toplam gol mutlak hata 1,3988 (698 / 499), beraberlik tahmini 0. Eski kural (top[0]) dondurulmuş görüntüyle 499/499.
// Çalıştırma: SKOR_YEDEK=<yedek dosyası> npx vitest run src/services/stats/scorePickRule.test.ts
const BACKUP = process.env.SKOR_YEDEK
it.runIf(BACKUP && existsSync(BACKUP))('backtest sınamasıyla aynı (499 maç, B)', () => {
  const d = JSON.parse(readFileSync(BACKUP!, 'utf8')) as { matches: Match[]; results: MatchResult[]; uploads: { id: string; uploadedAt: string }[] }
  const uploads = new Map(d.uploads.map((u) => [u.id, u.uploadedAt]))
  const results = new Map(d.results.map((r) => [r.matchId, r]))
  const sign = (h: number, a: number) => Math.sign(h - a)
  let n = 0, hit = 0, exact = 0, tae = 0, draws = 0, oldSame = 0
  for (const m of d.matches) {
    const r = results.get(m.id)
    if (!r || r.status !== 'completed' || r.ftHome === null || r.ftAway === null || m.date < '2026-11-10') continue
    const kickoff = kickoffOf(m), up = uploads.get(m.uploadId)
    if (!kickoff || !up || Date.parse(up) >= kickoff.getTime()) continue
    const f = scoreForecast(m)
    if (!f) continue
    n++
    hit += Number(sign(f.best.home, f.best.away) === sign(r.ftHome, r.ftAway))
    exact += Number(f.best.home === r.ftHome && f.best.away === r.ftAway)
    tae += Math.abs(f.best.home + f.best.away - r.ftHome - r.ftAway)
    draws += Number(f.best.home === f.best.away)
    oldSame += Number(m.scoreSnapshot?.best?.home === f.top[0].home && m.scoreSnapshot?.best?.away === f.top[0].away)
  }
  expect({ n, hit, exact, tae, draws, oldSame }).toEqual({ n: 499, hit: 303, exact: 70, tae: 698, draws: 0, oldSame: 499 })
})
