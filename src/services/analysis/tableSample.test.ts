import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { LeagueTableRow, LeagueTableSnapshot, Match, MatchResult } from '../../types'
import { verifiedSampleFloor } from '../league/standing'
import { memberInput } from '../member/__fixtures__/rawData'
import { buildMemberPayload } from '../member/payload'
import { buildPicksForResult } from '../results/freeze'
import { analyzeDay, withSampleFloors } from './engine'
import { assessReliability, estimateSampleSize, tableSampleFloor, withReliabilityFloor, withSampleFloor } from './reliability'
import { makeMatch } from './testUtils'

// "En az N saha maçı": doğrulanmış lig tablosu varsa N, (ev oynanan + dep oynanan) / 2'nin altına düşmez;
// seviye (Az/Orta/Çok, 8 / 16 eşikleri) yeni N'den hesaplanır.
// Takımlar ve değerler uydurma; yüzdeler 1 + 5 ve 8 + 9 maçlık örneklemlere göre hesaplandı.

const PCT = ['bttsPct', 'over05Pct', 'over15Pct', 'over25Pct', 'over35Pct', 'over45Pct', 'ht05Pct', 'ht15Pct', 'sh05Pct', 'sh15Pct'] as const
const pcts = (values: number[]) => Object.fromEntries(PCT.map((k, i) => [k, values[i]]))

const BUNDESLIGA = 'Germany · Bundesliga'
const falkenried = (): Match =>
  makeMatch(
    { ...pcts([50, 100, 100, 90, 60, 50, 80, 60, 100, 70]), homePpg: 1, awayPpg: 2.2, homeOverallPpg: 1.55, awayOverallPpg: 1.27, gameWeek: 12 },
    { id: 'falkenried-moorbach', home: 'Falkenried', away: 'Moorbach 07', league: BUNDESLIGA, date: '2026-12-05', time: '14:30' },
  )
const falkenriedTable: LeagueTableRow[] = [
  { team: 'Falkenried', rank: 5, played: 11, points: 17, ppg: 1.55 },
  { team: 'Moorbach 07', rank: 8, played: 11, points: 14, ppg: 1.27 },
]

const EERSTE = 'Netherlands · Eerste Divisie'
const waterland = (): Match =>
  makeMatch(
    { ...pcts([65, 100, 88, 65, 35, 12, 76, 30, 83, 53]), homePpg: 1.88, awayPpg: 1.11, homeOverallPpg: 1.44, awayOverallPpg: 1.13, gameWeek: 18 },
    { id: 'waterland-duinstad2', home: 'Waterland', away: 'Duinstad II', league: EERSTE, date: '2026-12-04', time: '19:00' },
  )
const waterlandTable: LeagueTableRow[] = [
  { team: 'Waterland', rank: 7, played: 16, points: 23, ppg: 1.44 },
  { team: 'Duinstad II', rank: 12, played: 16, points: 18, ppg: 1.13 },
]

const snap = (league: string, rows: LeagueTableRow[], pastedAt: string): LeagueTableSnapshot => ({ id: `${league}|${pastedAt}`, league, pastedAt, rows })
const FALKENRIED_SNAP = snap(BUNDESLIGA, falkenriedTable, '2026-12-04T09:00:00.000Z')
const WATERLAND_SNAP = snap(EERSTE, waterlandTable, '2026-12-03T09:00:00.000Z')

describe('tablo tabanı: tableSampleFloor ve withSampleFloor', () => {
  it('taban (ev + dep) / 2, aşağı yuvarlanır', () => {
    expect(tableSampleFloor(11, 11)).toBe(11)
    expect(tableSampleFloor(11, 12)).toBe(11)
    expect(tableSampleFloor(16, 16)).toBe(16)
  })

  it('tahmin tabanın altındaysa taban, üstündeyse tahmin; biri null ise tahmin aynen', () => {
    expect(withSampleFloor(6, 11)).toBe(11)
    expect(withSampleFloor(17, 16)).toBe(17)
    expect(withSampleFloor(6, null)).toBe(6)
    expect(withSampleFloor(null, 11)).toBeNull()
  })

  it('seviye yeni sayıdan: 6 → 11 Orta, 6 → 16 Çok; taban etkisizse aynı nesne; örneklem dışı seviye değişmez', () => {
    expect(withReliabilityFloor({ level: 'low', sampleSize: 6 }, 11)).toEqual({ level: 'medium', sampleSize: 11 })
    expect(withReliabilityFloor({ level: 'low', sampleSize: 6 }, 16)).toEqual({ level: 'high', sampleSize: 16 })
    expect(withReliabilityFloor({ level: 'low', sampleSize: 6 }, 7)).toEqual({ level: 'low', sampleSize: 7 })
    const same = { level: 'high' as const, sampleSize: 17 }
    expect(withReliabilityFloor(same, 16)).toBe(same)
    const low = { level: 'low' as const, sampleSize: 6 }
    expect(withReliabilityFloor(low, null)).toBe(low)
    const unmeasured = { level: 'unmeasured' as const, sampleSize: null }
    expect(withReliabilityFloor(unmeasured, 11)).toBe(unmeasured)
  })
})

describe('Falkenried – Moorbach 07: Az · 6 → Orta · 11', () => {
  it('puan/yüzde tahmini 6; doğrulanmış tablo (11 + 11 maç) ile 11', () => {
    const match = falkenried()
    expect(estimateSampleSize(match)).toBe(6)
    expect(verifiedSampleFloor(match, [match], [FALKENRIED_SNAP], [])).toBe(11)
    expect(withSampleFloor(estimateSampleSize(match), verifiedSampleFloor(match, [match], [FALKENRIED_SNAP], []))).toBe(11)
  })

  it('analizde sayı ve seviye değişir (Az → Orta); yıldız, sıra ve temkinli yüzde aynı kalır', () => {
    const match = falkenried()
    const base = analyzeDay([match], defaultThresholds())
    const floored = withSampleFloors(base, (m) => verifiedSampleFloor(m, [match], [FALKENRIED_SNAP], []))
    let changed = 0
    for (const [id, category] of Object.entries(floored)) {
      const before = base[id as keyof typeof base]
      expect(category.predictions.map((p) => p.match.id)).toEqual(before.predictions.map((p) => p.match.id))
      category.predictions.forEach((p, i) => {
        const old = before.predictions[i]
        expect(p.stars).toBe(old.stars)
        expect(p.cautiousPercent).toBe(old.cautiousPercent)
        if (old.reliability.sampleSize === 6) {
          expect(old.reliability.level).toBe('low')
          expect(p.reliability).toEqual({ level: 'medium', sampleSize: 11 })
          changed++
        } else expect(p.reliability).toBe(old.reliability)
      })
    }
    expect(changed).toBeGreaterThan(0)
    expect(assessReliability(match)).toEqual({ level: 'low', sampleSize: 6 })
  })

  it('yeni dondurma tabanı ve yeni seviyeyi yazar; taban verilmezse eskisi gibi 6 · Az', () => {
    const match = falkenried()
    const result: MatchResult = { matchId: match.id, status: 'completed', htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: '' }
    const freeze = (sampleFloor?: number | null) =>
      buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing: [], now: '2026-12-05T18:00:00.000Z', record: { appCommit: 'test', statsUploadedAt: null, sampleFloor } })
    const withTable = freeze(verifiedSampleFloor(match, [match], [FALKENRIED_SNAP], []))
    const without = freeze()
    expect(withTable.length).toBeGreaterThan(0)
    expect(withTable.every((p) => p.sampleAtFreeze === 11)).toBe(true)
    expect(without.every((p) => p.sampleAtFreeze === 6)).toBe(true)
    // Seviye yeni sayıdan (Orta); yıldız ve sıra tahminden kalır. Örneklemi ölçülmeyen kategoriler değişmez.
    expect(withTable.map((p) => p.id)).toEqual(without.map((p) => p.id))
    withTable.forEach((p, i) => {
      const old = without[i]
      expect(p.stars).toBe(old.stars)
      expect(p.rankAtFreeze).toBe(old.rankAtFreeze)
      expect(p.reliability).toBe(old.reliability === 'low' ? 'medium' : old.reliability)
    })
    expect(withTable.some((p) => p.reliability === 'medium')).toBe(true)
    expect(without.some((p) => p.reliability === 'low')).toBe(true)
  })

  it('eski donmuş kayıtlar değişmez: kayıt varsa tablo tabanı verilse de seviye ve sayı aynen kalır', () => {
    const match = falkenried()
    const result: MatchResult = { matchId: match.id, status: 'completed', htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: '' }
    const existing = buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing: [], now: '2026-12-01T18:00:00.000Z', record: { appCommit: 'eski', statsUploadedAt: null } })
    const again = buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing, now: '2026-12-05T18:00:00.000Z', record: { appCommit: 'yeni', statsUploadedAt: null, sampleFloor: 11 } })
    expect(again).toEqual(existing)
    expect(again.every((p) => p.sampleAtFreeze === 6)).toBe(true)
  })
})

describe('üye paketi: kartla aynı sayı ve seviye', () => {
  const itemsOf = (snapshots: LeagueTableSnapshot[]) => {
    const match = falkenried()
    const day = buildMemberPayload(memberInput({ days: [{ date: match.date, matches: [match], results: [] }], picks: [], shared: [], leagueTables: [], leagueTableSnapshots: snapshots })).days[0]
    return day.lists.flatMap((l) => l.items).filter((i) => i.sample !== undefined)
  }

  it('doğrulanmış tabloyla Orta · 11; tablo yoksa eskisi gibi Az · 6', () => {
    const withTable = itemsOf([FALKENRIED_SNAP])
    const without = itemsOf([])
    expect(withTable.length).toBeGreaterThan(0)
    expect(withTable.every((i) => i.sample === 11 && i.reliability === 'medium')).toBe(true)
    expect(without.every((i) => i.sample === 6 && i.reliability === 'low')).toBe(true)
    expect(withTable.map((i) => i.stars)).toEqual(without.map((i) => i.stars))
  })
})

describe('Waterland – Duinstad II: 17 → 17 (değişmez)', () => {
  it('tahmin 17, tablo tabanı 16; sonuç 17', () => {
    const match = waterland()
    expect(estimateSampleSize(match)).toBe(17)
    expect(verifiedSampleFloor(match, [match], [WATERLAND_SNAP], [])).toBe(16)
    expect(withSampleFloor(17, 16)).toBe(17)
    const base = analyzeDay([match], defaultThresholds())
    expect(withSampleFloors(base, (m) => verifiedSampleFloor(m, [match], [WATERLAND_SNAP], []))).toEqual(base)
  })
})

describe('tablo yok ya da doğrulanmamış: birebir aynı', () => {
  const cases: [string, LeagueTableSnapshot[]][] = [
    ['tablo yok', []],
    ['başka lig', [snap('Spain · La Liga', falkenriedTable, '2026-12-04T09:00:00.000Z')]],
    ['maçtan sonra yapıştırılmış', [snap(BUNDESLIGA, falkenriedTable, '2026-12-06T09:00:00.000Z')]],
    ['eski görüntü (7 günden eski)', [snap(BUNDESLIGA, falkenriedTable, '2026-11-20T09:00:00.000Z')]],
    ['PPG tutmuyor, tur da tutmuyor (tablo eski olabilir)', [snap(BUNDESLIGA, falkenriedTable.map((r) => ({ ...r, played: 9, ppg: r.ppg! + 0.5 })), '2026-12-04T09:00:00.000Z')]],
    ['tablo PPG yok (doğrulanamaz)', [snap(BUNDESLIGA, falkenriedTable.map((r) => ({ ...r, ppg: null })), '2026-12-04T09:00:00.000Z')]],
    ['tek takım eşleşiyor', [snap(BUNDESLIGA, falkenriedTable.slice(0, 1), '2026-12-04T09:00:00.000Z')]],
  ]
  it.each(cases)('%s: taban null, analiz birebir aynı', (_name, snapshots) => {
    const match = falkenried()
    expect(verifiedSampleFloor(match, [match], snapshots, [])).toBeNull()
    const base = analyzeDay([match], defaultThresholds())
    expect(withSampleFloors(base, (m) => verifiedSampleFloor(m, [match], snapshots, []))).toEqual(base)
  })
})
