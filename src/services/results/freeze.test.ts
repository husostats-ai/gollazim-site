import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { MatchResult, Pick } from '../../types'
import { estimateSampleSize } from '../analysis/reliability'
import { makeMatch } from '../analysis/testUtils'
import { buildPicksForResult } from './freeze'

const NOW = '2026-10-05T21:00:00Z'
const result = (values: Partial<MatchResult>): MatchResult => ({
  matchId: 'x',
  status: 'completed',
  htHome: null,
  htAway: null,
  ftHome: null,
  ftAway: null,
  cornersHome: null,
  cornersAway: null,
  cardsHome: null,
  cardsAway: null,
  updatedAt: NOW,
  ...values,
})

describe('buildPicksForResult', () => {
  // 2.5 Üst %80 (eşik 75: önerilir), KG Var %60 (eşik 80: önerilmez), korner 8.5 %90 (önerilir)
  const match = makeMatch({ over25Pct: 80, bttsPct: 60, corners85Pct: 90 })
  const other = makeMatch({ over25Pct: 95 })
  const base = { match, dayMatches: [match, other], thresholds: defaultThresholds(), now: NOW }
  const win = result({ htHome: 1, htAway: 0, ftHome: 3, ftAway: 1 })

  it('sadece maçın o an önerildiği kategorileri, o anki yüzde ve eşikle dondurur', () => {
    const picks = buildPicksForResult({ ...base, result: win, existing: [] })
    expect(picks.map((p) => [p.categoryId, p.percent, p.threshold, p.outcome])).toEqual([
      ['over25', 80, 75, 'won'],
      ['corners85', 90, 70, 'void'], // korner girilmedi
    ])
    expect(picks.every((p) => p.date === match.date && p.frozenAt === NOW)).toBe(true)
    expect(picks.map((p) => p.reliability)).toEqual(['unknown', 'unmeasured'])
  })

  it('Taraf & Gol önerisinde çelişki bilgisi ve piyasa rozeti de dondurulur', () => {
    const side = makeMatch({ oddsHome: 1.4, oddsDraw: 5, oddsAway: 8, oddsOver25: 1.6, oddsUnder25: 2.3, homeXg: 0.8, awayXg: 1.9 })
    const picks = buildPicksForResult({ ...base, match: side, dayMatches: [side], result: win, existing: [] })
    const home15 = picks.find((p) => p.categoryId === 'homeWin15')!
    expect(home15).toMatchObject({ conflict: true, reliability: 'market', outcome: 'won', threshold: 55 })
    // diğer kategorilerde çelişki alanı yoktur
    expect(buildPicksForResult({ ...base, result: win, existing: [] })[0].conflict).toBeUndefined()
  })

  it('ana gol kategorilerinde model yüzdesi ve çelişki bilgisi dondurulur', () => {
    // 2.5 Üst hazır %90, model %58 (fark 32: çelişki); KG Var hazır %85, model %58 (fark 27: çelişki)
    const m = makeMatch({ over25Pct: 90, bttsPct: 85, ht05Pct: 95, homeXg: 1.8, awayXg: 1.2 })
    const picks = buildPicksForResult({ ...base, match: m, dayMatches: [m], result: win, existing: [] })
    const by = (id: string) => picks.find((p) => p.categoryId === id)!
    expect(by('over25')).toMatchObject({ percent: 90, secondPercent: 58, conflict: true })
    expect(by('btts')).toMatchObject({ percent: 85, secondPercent: 58, conflict: true })
    // ilk yarı kategorisinde model alanı yoktur
    expect(by('ht05').secondPercent).toBeUndefined()
    expect(by('ht05').conflict).toBeUndefined()
    // model hesaplanamayan maçta alan null olarak kaydedilir
    expect(buildPicksForResult({ ...base, result: win, existing: [] })[0]).toMatchObject({ categoryId: 'over25', secondPercent: null })
  })

  it('tamamlanmamış maçta hiçbir şey dondurmaz', () => {
    for (const status of ['pending', 'postponed', 'cancelled'] as const) {
      expect(buildPicksForResult({ ...base, result: result({ status }), existing: [] })).toEqual([])
    }
  })

  it('eşik sonradan değişse de dondurulmuş öneri seti, yüzde ve eşik aynı kalır', () => {
    const frozen = buildPicksForResult({ ...base, result: win, existing: [] })
    // Eşik 90'a çıktı (maç artık önerilmezdi) ve KG Var eşiği 50'ye indi (artık önerilirdi)
    const thresholds = { ...defaultThresholds(), over25: 90, btts: 50 }
    const again = buildPicksForResult({ ...base, thresholds, result: win, existing: frozen })
    expect(again).toEqual(frozen)
  })

  it('skor düzeltilince sadece sonuç yeniden hesaplanır', () => {
    const frozen = buildPicksForResult({ ...base, result: win, existing: [] })
    const corrected = result({ htHome: 1, htAway: 0, ftHome: 1, ftAway: 1, cornersHome: 5, cornersAway: 4 })
    const picks = buildPicksForResult({ ...base, result: corrected, existing: frozen, now: '2026-10-06T08:00:00Z' })
    expect(picks.map((p) => [p.categoryId, p.percent, p.threshold, p.outcome, p.frozenAt])).toEqual([
      ['over25', 80, 75, 'lost', NOW],
      ['corners85', 90, 70, 'won', NOW],
    ])
  })

  it('tamamlanan maç sonradan ertelendi yapılırsa öneriler beklemeye döner', () => {
    const frozen = buildPicksForResult({ ...base, result: win, existing: [] })
    const picks = buildPicksForResult({ ...base, result: result({ status: 'postponed' }), existing: frozen })
    expect(picks.map((p) => p.outcome)).toEqual(['pending', 'pending'])
  })

  it('ilk 15 dışında kalan maç için öneri dondurulmaz', () => {
    const stronger = Array.from({ length: 15 }, () => makeMatch({ over25Pct: 99 }))
    const weak = makeMatch({ over25Pct: 80 })
    const picks = buildPicksForResult({ ...base, match: weak, dayMatches: [...stronger, weak], result: win, existing: [] })
    expect(picks).toEqual([])
  })
})

describe('dondurmada ölçüm kaydı (davranışı değiştirmez)', () => {
  const NOW = '2026-10-05T21:00:00Z'
  const win: MatchResult = { matchId: 'x', status: 'completed', htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: NOW }
  const m = makeMatch({ over25Pct: 90, bttsPct: 85, ht05Pct: 95, homeXg: 1.8, awayXg: 1.2 })
  const top = makeMatch({ over25Pct: 97 })
  const base = { match: m, dayMatches: [top, m], thresholds: defaultThresholds(), now: NOW, result: win, existing: [] }
  const record = { appCommit: 'abc1234', statsUploadedAt: '2026-10-05T04:15:00.000Z' }
  const RECORD_KEYS = ['sampleAtFreeze', 'rankAtFreeze', 'appCommit', 'statsUploadedAt', 'tableSourceAtFreeze'] as const

  it('örneklem, kategori içi sıra, admin commit\'i ve CSV yükleme anı yazılır', () => {
    const picks = buildPicksForResult({ ...base, record })
    const over25 = picks.find((p) => p.categoryId === 'over25')!
    // 2.5 Üst listesinde %97'lik maç önde: bu maç 2. sırada
    expect(over25).toMatchObject({ rankAtFreeze: 2, appCommit: 'abc1234', statsUploadedAt: '2026-10-05T04:15:00.000Z' })
    expect(picks.find((p) => p.categoryId === 'btts')!.rankAtFreeze).toBe(1)
    expect(over25.sampleAtFreeze).toBe(estimateSampleSize(m))
    // Yükleme anı olduğu gibi (UTC "Z") saklanır; yerel saate çevrilmez.
    expect(picks.every((p) => p.statsUploadedAt === record.statsUploadedAt)).toBe(true)
  })

  it('kayıt alanları dışında öneriler birebir aynıdır (seçim, yüzde, eşik, yıldız, sonuç)', () => {
    const plain = buildPicksForResult(base)
    const recorded = buildPicksForResult({ ...base, record })
    const strip = (p: Pick) => Object.fromEntries(Object.entries(p).filter(([k]) => !(RECORD_KEYS as readonly string[]).includes(k)))
    expect(recorded.map(strip)).toEqual(plain)
    for (const p of plain) for (const key of RECORD_KEYS) expect(p[key], key).toBeUndefined()
  })

  it('yükleme anı bilinmiyorsa alan yazılmaz; örneklem çıkarılamıyorsa null', () => {
    const bare = makeMatch({ over25Pct: 90 })
    const [pick] = buildPicksForResult({ ...base, match: bare, dayMatches: [bare], record: { appCommit: 'bilinmiyor', statsUploadedAt: null } })
    expect(pick).toMatchObject({ appCommit: 'bilinmiyor', sampleAtFreeze: null, rankAtFreeze: 1 })
    expect('statsUploadedAt' in pick).toBe(false)
  })

  it('daha önce dondurulmuş öneriler geriye dönük güncellenmez', () => {
    const old = buildPicksForResult(base)
    const again = buildPicksForResult({ ...base, existing: old, record })
    expect(again).toEqual(old)
  })
})
