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
// Değerler 4 Aralık / 5 Aralık 2026 CSV'lerinden (matches_expanded …0412 / …0512).

const PCT = ['bttsPct', 'over05Pct', 'over15Pct', 'over25Pct', 'over35Pct', 'over45Pct', 'ht05Pct', 'ht15Pct', 'sh05Pct', 'sh15Pct'] as const
const pcts = (values: number[]) => Object.fromEntries(PCT.map((k, i) => [k, values[i]]))

const BUNDESLIGA = 'Germany · Bundesliga'
const leipzig = (): Match =>
  makeMatch(
    { ...pcts([40, 100, 90, 90, 80, 60, 90, 70, 90, 90]), homePpg: 3, awayPpg: 1.8, homeOverallPpg: 2, awayOverallPpg: 1.18, gameWeek: 12 },
    { id: 'leipzig-mainz', home: 'RB Leipzig', away: 'Mainz 05', league: BUNDESLIGA, date: '2026-12-05', time: '14:30' },
  )
const leipzigTable: LeagueTableRow[] = [
  { team: 'RB Leipzig', rank: 3, played: 11, points: 22, ppg: 2 },
  { team: 'Mainz 05', rank: 9, played: 11, points: 13, ppg: 1.18 },
]

const EERSTE = 'Netherlands · Eerste Divisie'
const rkc = (): Match =>
  makeMatch(
    { ...pcts([83, 100, 100, 82, 60, 35, 89, 41, 95, 71]), homePpg: 1.63, awayPpg: 1.22, homeOverallPpg: 1.25, awayOverallPpg: 1.25, gameWeek: 18 },
    { id: 'rkc-az2', home: 'RKC Waalwijk', away: 'AZ II', league: EERSTE, date: '2026-12-04', time: '19:00' },
  )
const rkcTable: LeagueTableRow[] = [
  { team: 'RKC Waalwijk', rank: 10, played: 16, points: 20, ppg: 1.25 },
  { team: 'AZ II', rank: 11, played: 16, points: 20, ppg: 1.25 },
]

const snap = (league: string, rows: LeagueTableRow[], pastedAt: string): LeagueTableSnapshot => ({ id: `${league}|${pastedAt}`, league, pastedAt, rows })
const LEIPZIG_SNAP = snap(BUNDESLIGA, leipzigTable, '2026-12-04T09:00:00.000Z')
const RKC_SNAP = snap(EERSTE, rkcTable, '2026-12-03T09:00:00.000Z')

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

describe('Leipzig – Mainz 05: Az · 6 → Orta · 11', () => {
  it('puan/yüzde tahmini 6; doğrulanmış tablo (11 + 11 maç) ile 11', () => {
    const match = leipzig()
    expect(estimateSampleSize(match)).toBe(6)
    expect(verifiedSampleFloor(match, [match], [LEIPZIG_SNAP], [])).toBe(11)
    expect(withSampleFloor(estimateSampleSize(match), verifiedSampleFloor(match, [match], [LEIPZIG_SNAP], []))).toBe(11)
  })

  it('analizde sayı ve seviye değişir (Az → Orta); yıldız, sıra ve temkinli yüzde aynı kalır', () => {
    const match = leipzig()
    const base = analyzeDay([match], defaultThresholds())
    const floored = withSampleFloors(base, (m) => verifiedSampleFloor(m, [match], [LEIPZIG_SNAP], []))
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
    const match = leipzig()
    const result: MatchResult = { matchId: match.id, status: 'completed', htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: '' }
    const freeze = (sampleFloor?: number | null) =>
      buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing: [], now: '2026-12-05T18:00:00.000Z', record: { appCommit: 'test', statsUploadedAt: null, sampleFloor } })
    const withTable = freeze(verifiedSampleFloor(match, [match], [LEIPZIG_SNAP], []))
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
    const match = leipzig()
    const result: MatchResult = { matchId: match.id, status: 'completed', htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: '' }
    const existing = buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing: [], now: '2026-12-01T18:00:00.000Z', record: { appCommit: 'eski', statsUploadedAt: null } })
    const again = buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing, now: '2026-12-05T18:00:00.000Z', record: { appCommit: 'yeni', statsUploadedAt: null, sampleFloor: 11 } })
    expect(again).toEqual(existing)
    expect(again.every((p) => p.sampleAtFreeze === 6)).toBe(true)
  })
})

describe('üye paketi: kartla aynı sayı ve seviye', () => {
  const itemsOf = (snapshots: LeagueTableSnapshot[]) => {
    const match = leipzig()
    const day = buildMemberPayload(memberInput({ days: [{ date: match.date, matches: [match], results: [] }], picks: [], shared: [], leagueTables: [], leagueTableSnapshots: snapshots })).days[0]
    return day.lists.flatMap((l) => l.items).filter((i) => i.sample !== undefined)
  }

  it('doğrulanmış tabloyla Orta · 11; tablo yoksa eskisi gibi Az · 6', () => {
    const withTable = itemsOf([LEIPZIG_SNAP])
    const without = itemsOf([])
    expect(withTable.length).toBeGreaterThan(0)
    expect(withTable.every((i) => i.sample === 11 && i.reliability === 'medium')).toBe(true)
    expect(without.every((i) => i.sample === 6 && i.reliability === 'low')).toBe(true)
    expect(withTable.map((i) => i.stars)).toEqual(without.map((i) => i.stars))
  })
})

describe('RKC Waalwijk – AZ II: 17 → 17 (değişmez)', () => {
  it('tahmin 17, tablo tabanı 16; sonuç 17', () => {
    const match = rkc()
    expect(estimateSampleSize(match)).toBe(17)
    expect(verifiedSampleFloor(match, [match], [RKC_SNAP], [])).toBe(16)
    expect(withSampleFloor(17, 16)).toBe(17)
    const base = analyzeDay([match], defaultThresholds())
    expect(withSampleFloors(base, (m) => verifiedSampleFloor(m, [match], [RKC_SNAP], []))).toEqual(base)
  })
})

describe('tablo yok ya da doğrulanmamış: birebir aynı', () => {
  const cases: [string, LeagueTableSnapshot[]][] = [
    ['tablo yok', []],
    ['başka lig', [snap('Spain · La Liga', leipzigTable, '2026-12-04T09:00:00.000Z')]],
    ['maçtan sonra yapıştırılmış', [snap(BUNDESLIGA, leipzigTable, '2026-12-06T09:00:00.000Z')]],
    ['eski görüntü (7 günden eski)', [snap(BUNDESLIGA, leipzigTable, '2026-11-20T09:00:00.000Z')]],
    ['PPG tutmuyor, tur da tutmuyor (tablo eski olabilir)', [snap(BUNDESLIGA, leipzigTable.map((r) => ({ ...r, played: 9, ppg: r.ppg! + 0.5 })), '2026-12-04T09:00:00.000Z')]],
    ['tablo PPG yok (doğrulanamaz)', [snap(BUNDESLIGA, leipzigTable.map((r) => ({ ...r, ppg: null })), '2026-12-04T09:00:00.000Z')]],
    ['tek takım eşleşiyor', [snap(BUNDESLIGA, leipzigTable.slice(0, 1), '2026-12-04T09:00:00.000Z')]],
  ]
  it.each(cases)('%s: taban null, analiz birebir aynı', (_name, snapshots) => {
    const match = leipzig()
    expect(verifiedSampleFloor(match, [match], snapshots, [])).toBeNull()
    const base = analyzeDay([match], defaultThresholds())
    expect(withSampleFloors(base, (m) => verifiedSampleFloor(m, [match], snapshots, []))).toEqual(base)
  })
})
