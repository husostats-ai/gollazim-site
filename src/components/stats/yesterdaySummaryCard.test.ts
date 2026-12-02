/**
 * YesterdaySummaryCard mantık testleri — React bağımlılığı olmayan saf hesap katmanı.
 *
 * (a) Dünün özeti kategori toplamları "Zaman içinde başarı" ile birebir aynı mı?
 * (b) Sonuçsuz (pending) maç başarı oranını bozmuyor mu?
 * (c) Gece yarısı sonrası biten maçlar için gün anahtarı doğru mu?
 * (d) n < 20 → "az veri" notunun tetiklendiği görünüyor mu?
 * (e) Boş gün durumu doğru mu?
 */

import { describe, expect, it } from 'vitest'
import type { CategoryId } from '../../config/categories'
import type { Pick, PickOutcome } from '../../types'
import { buildStats, LOW_SAMPLE_LIMIT, tally } from '../../services/stats/statsEngine'
import { shiftDate } from '../../utils/format'

// ---------------------------------------------------------------------------
// Test yardımcıları
// ---------------------------------------------------------------------------
const DAY = '2026-12-01'
const PREV_DAY = '2026-11-30'
const NEXT_DAY = '2026-12-02'
let n = 0
const pick = (outcome: PickOutcome, categoryId: CategoryId = 'over25', date = DAY, matchId?: string): Pick => ({
  id: `p${++n}`,
  matchId: matchId ?? `m${n}`,
  categoryId,
  date,
  percent: 80,
  threshold: 75,
  outcome,
  frozenAt: `${date}T21:00:00Z`,
})
const many = (count: number, outcome: PickOutcome, categoryId: CategoryId = 'over25', date = DAY) =>
  Array.from({ length: count }, () => pick(outcome, categoryId, date))

// ---------------------------------------------------------------------------
// (a) Kategori toplamları — "Zaman içinde başarı" tutarlılığı
// ---------------------------------------------------------------------------
describe('(a) dünün özeti kategori toplamları — Zaman içinde başarı ile tutarlılık', () => {
  it('günün genel tally değeri, tüm önerilerin daily bucket değeriyle birebir aynıdır', () => {
    const allPicks = [
      ...many(5, 'won', 'over25', DAY),
      ...many(2, 'lost', 'over25', DAY),
      ...many(3, 'won', 'btts', DAY),
      ...many(1, 'void', 'ht05', DAY),
      ...many(10, 'won', 'over25', PREV_DAY),
      ...many(4, 'lost', 'over25', NEXT_DAY),
    ]
    // Dünün özeti — bileşen bu şekilde hesaplar
    const dayPicks = allPicks.filter(p => p.date === DAY)
    const daySummary = buildStats(dayPicks)

    // "Zaman içinde başarı" — aynı motorsun daily bucket'ı
    const periodStats = buildStats(allPicks)
    const dailyBucket = periodStats.daily.find(b => b.key === DAY)!

    expect(daySummary.overall).toEqual(dailyBucket.tally)
  })

  it('her kategorinin günlük tally değeri, tüm önerilerde aynı gün + kategori filtresiyle birebir aynıdır', () => {
    const allPicks = [
      ...many(4, 'won', 'over25', DAY),
      ...many(2, 'lost', 'over25', DAY),
      ...many(3, 'won', 'btts', DAY),
      ...many(1, 'lost', 'ht05', DAY),
      ...many(2, 'void', 'over25btts', DAY),
      ...many(5, 'won', 'over25', PREV_DAY),
    ]
    const dayPicks = allPicks.filter(p => p.date === DAY)
    const daySummary = buildStats(dayPicks)

    for (const bucket of daySummary.byCategory) {
      const expected = tally(allPicks.filter(p => p.date === DAY && p.categoryId === bucket.key))
      expect(bucket.tally).toEqual(expected)
    }
  })

  it('kategorilerin decided toplamı genel decided ile birebir aynıdır', () => {
    const dayPicks = [
      ...many(3, 'won', 'over25'),
      ...many(2, 'lost', 'over25'),
      ...many(4, 'won', 'btts'),
      ...many(1, 'lost', 'corners85'),
    ]
    const stats = buildStats(dayPicks)
    const sumDecided = stats.byCategory.reduce((s, b) => s + b.tally.decided, 0)
    expect(stats.overall.decided).toBe(sumDecided)
  })

  it('tüm kategorileri içerir, yalnızca ana 3 kategori değil', () => {
    const dayPicks = [
      ...many(2, 'won', 'over25'),
      ...many(2, 'won', 'corners85'),   // ana kategori değil
      ...many(2, 'won', 'cards35'),     // ana kategori değil
      ...many(2, 'won', 'homeWin15'),   // ana kategori değil
    ]
    const stats = buildStats(dayPicks)
    // Genel toplam tüm 4 kategorideki 8 öneriyi saymalı
    expect(stats.overall.decided).toBe(8)
    // Farklı kategorilerin hepsi görünmeli
    const catIds = stats.byCategory.filter(b => b.tally.decided > 0).map(b => b.key)
    expect(catIds).toContain('over25')
    expect(catIds).toContain('corners85')
    expect(catIds).toContain('cards35')
    expect(catIds).toContain('homeWin15')
  })
})

// ---------------------------------------------------------------------------
// (b) Sonuçsuz maç oranı bozmuyor mu?
// ---------------------------------------------------------------------------
describe('(b) pending maçlar başarı oranını bozmaz', () => {
  it('pending öneriler decided sayısına ve orana girmez', () => {
    const dayPicks = [
      ...many(6, 'won', 'over25'),
      ...many(2, 'lost', 'over25'),
      ...many(5, 'pending', 'over25', DAY),  // 5 bekleyen maç
    ]
    const stats = buildStats(dayPicks)
    // Oran 6/8 = %75 olmalı; pending sayılmamalı
    expect(stats.overall.decided).toBe(8)
    expect(stats.overall.won).toBe(6)
    expect(stats.overall.lost).toBe(2)
    expect(stats.overall.pending).toBe(5)
    expect(stats.overall.rate).toBeCloseTo(75, 1)
  })

  it('yalnızca pending önerisi olan gün için oran null, decided 0', () => {
    const dayPicks = many(3, 'pending', 'over25')
    const stats = buildStats(dayPicks)
    expect(stats.overall.decided).toBe(0)
    expect(stats.overall.rate).toBeNull()
  })

  it('pending benzersiz maç sayısı doğru hesaplanır', () => {
    // Aynı maç iki kategoride pending — bir kez sayılmalı
    const p1 = pick('pending', 'over25', DAY, 'match-A')
    const p2 = pick('pending', 'btts', DAY, 'match-A')   // aynı maç, farklı kategori
    const p3 = pick('pending', 'ht05', DAY, 'match-B')
    const p4 = pick('won', 'over25', DAY, 'match-C')     // won — pending sayılmamalı

    const dayPicks = [p1, p2, p3, p4]
    const pendingMatchCount = new Set(
      dayPicks.filter(p => p.outcome === 'pending').map(p => p.matchId),
    ).size

    expect(pendingMatchCount).toBe(2)  // match-A ve match-B
  })

  it('tüm maçlar sonuçlanmışsa pending sayısı sıfır', () => {
    const dayPicks = [...many(4, 'won'), ...many(2, 'lost')]
    const pendingMatchCount = new Set(
      dayPicks.filter(p => p.outcome === 'pending').map(p => p.matchId),
    ).size
    expect(pendingMatchCount).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// (c) Gün sınırı — Istanbul gece yarısı (gün anahtarı = Pick.date)
// ---------------------------------------------------------------------------
describe('(c) gün sınırı — Pick.date ile Istanbul gece yarısı', () => {
  it('farklı Pick.date değerleri birbirine karışmaz', () => {
    const allPicks = [
      ...many(3, 'won', 'over25', PREV_DAY),
      ...many(5, 'won', 'over25', DAY),
      ...many(2, 'lost', 'over25', NEXT_DAY),
    ]
    const dayPicks = allPicks.filter(p => p.date === DAY)
    const stats = buildStats(dayPicks)
    expect(stats.overall.won).toBe(5)
    expect(stats.overall.decided).toBe(5)
  })

  it('shiftDate ile "dün" hesabı tutarlıdır', () => {
    const today = '2026-12-02'
    const yesterday = shiftDate(today, -1)
    expect(yesterday).toBe('2026-12-01')
  })

  it('shiftDate gece yarısı geçişinde yılı doğru taşır', () => {
    expect(shiftDate('2027-01-01', -1)).toBe('2026-12-31')
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('aynı günün maçları, o günün filtresinden çıkmaz', () => {
    const allPicks = [
      pick('won', 'over25', '2026-11-30', 'late-night'),
      pick('won', 'over25', '2026-12-01', 'early-day'),
    ]
    const dec1 = allPicks.filter(p => p.date === '2026-12-01')
    expect(dec1).toHaveLength(1)
    expect(dec1[0].matchId).toBe('early-day')
  })
})

// ---------------------------------------------------------------------------
// (d) n < 20 → lowSample bayrağı
// ---------------------------------------------------------------------------
describe('(d) n < 20 → az veri bayrağı (tally.lowSample)', () => {
  it(`${LOW_SAMPLE_LIMIT - 1} sonuçlanmış öneri → lowSample true`, () => {
    const dayPicks = many(LOW_SAMPLE_LIMIT - 1, 'won')
    const stats = buildStats(dayPicks)
    expect(stats.overall.decided).toBe(LOW_SAMPLE_LIMIT - 1)
    expect(stats.overall.lowSample).toBe(true)
  })

  it(`${LOW_SAMPLE_LIMIT} sonuçlanmış öneri → lowSample false`, () => {
    const dayPicks = many(LOW_SAMPLE_LIMIT, 'won')
    const stats = buildStats(dayPicks)
    expect(stats.overall.lowSample).toBe(false)
  })

  it('kategori bazlı satırda da lowSample doğru tetiklenir', () => {
    const dayPicks = [
      ...many(3, 'won', 'over25'),    // az veri
      ...many(LOW_SAMPLE_LIMIT, 'won', 'btts'), // yeterli veri
    ]
    const stats = buildStats(dayPicks)
    const over25 = stats.byCategory.find(b => b.key === 'over25')!
    const btts = stats.byCategory.find(b => b.key === 'btts')!
    expect(over25.tally.lowSample).toBe(true)
    expect(btts.tally.lowSample).toBe(false)
  })

  it('decided 0 ise lowSample true (sıfır < 20)', () => {
    const stats = buildStats([])
    expect(stats.overall.lowSample).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// (e) Boş gün durumu
// ---------------------------------------------------------------------------
describe('(e) boş gün — hiç sonuç girilmemiş', () => {
  it('hiç pick yoksa dayPicks boş dizi döner', () => {
    const allPicks = many(5, 'won', 'over25', PREV_DAY)
    const dayPicks = allPicks.filter(p => p.date === DAY)
    expect(dayPicks).toHaveLength(0)
  })

  it('boş gün için buildStats overall sıfır ve oran null', () => {
    const stats = buildStats([])
    expect(stats.overall.decided).toBe(0)
    expect(stats.overall.won).toBe(0)
    expect(stats.overall.lost).toBe(0)
    expect(stats.overall.rate).toBeNull()
  })

  it('lastDecidedDate boş pick listesinde null döner', () => {
    const picks: Pick[] = []
    let latest: string | null = null
    for (const p of picks) {
      if (p.outcome !== 'won' && p.outcome !== 'lost') continue
      if (latest === null || p.date > latest) latest = p.date
    }
    expect(latest).toBeNull()
  })

  it('lastDecidedDate yalnızca won/lost önerisi olan en son günü verir', () => {
    const allPicks = [
      ...many(1, 'won', 'over25', '2026-11-28'),
      ...many(1, 'pending', 'over25', '2026-11-29'),  // pending: sayılmaz
      ...many(1, 'void', 'over25', '2026-11-30'),      // void: sayılmaz
      ...many(1, 'lost', 'over25', '2026-11-27'),
    ]
    let latest: string | null = null
    for (const p of allPicks) {
      if (p.outcome !== 'won' && p.outcome !== 'lost') continue
      if (latest === null || p.date > latest) latest = p.date
    }
    expect(latest).toBe('2026-11-28')
  })

  it('yalnızca pending önerisi olan gün isEmpty sayılır', () => {
    const allPicks = many(3, 'pending', 'over25', DAY)
    // Bileşen isEmpty = dayPicks.length === 0 ile kontrol eder
    // Pending öneriler de dondurulmuştur → dayPicks boş DEĞİL
    // Ama overall.decided = 0 → genel oran gösterilemez
    const dayPicks = allPicks.filter(p => p.date === DAY)
    expect(dayPicks).toHaveLength(3)
    const stats = buildStats(dayPicks)
    expect(stats.overall.decided).toBe(0)
    expect(stats.overall.rate).toBeNull()
  })
})
