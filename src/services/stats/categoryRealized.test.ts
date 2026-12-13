import { describe, expect, it } from 'vitest'
import { CATEGORIES, type CategoryId } from '../../config/categories'
import { REALIZED_MIN_N, REALIZED_WINDOW_DAYS, realizedEntryOf, realizedLine, realizedText, realizedTitle } from '../../config/realized'
import type { Pick, PickOutcome } from '../../types'
import { shiftDate } from '../../utils/format'
import { adminRealizedTitle, categoryRealizedRates } from './categoryRealized'

const END = '2026-12-10'
let seq = 0
const pick = (date: string, outcome: PickOutcome, categoryId: CategoryId = 'ht05', over: Partial<Pick> = {}): Pick => {
  const matchId = over.matchId ?? `${date}|ev${++seq}|dep`
  return { id: `${matchId}|${categoryId}`, matchId, categoryId, date, percent: 85, threshold: 80, outcome, frozenAt: `${date}T22:00:00.000Z`, ...over }
}
/** won kazanılan + lost kaybedilen kayıt, hepsi aynı gün */
const many = (date: string, won: number, lost: number, categoryId: CategoryId = 'ht05'): Pick[] => [
  ...Array.from({ length: won }, () => pick(date, 'won', categoryId)),
  ...Array.from({ length: lost }, () => pick(date, 'lost', categoryId)),
]
const entry = (picks: Pick[], categoryId: CategoryId = 'ht05', today = END) => realizedEntryOf(categoryRealizedRates(picks, today), categoryId)!

describe('kategori gerçekleşen oranı: pencere', () => {
  it('pencere, sonucu olan en güncel maç gününden geriye 60 gün: 60. gün dahil, 61. gün hariç', () => {
    expect(REALIZED_WINDOW_DAYS).toBe(60)
    const day60 = shiftDate(END, -59)
    const day61 = shiftDate(END, -60)
    expect(day60).toBe('2026-10-12')
    expect(day61).toBe('2026-10-11')
    const rates = categoryRealizedRates([...many(END, 20, 9), pick(day60, 'won'), pick(day61, 'lost')], END)!
    expect(rates.start).toBe(day60)
    expect(rates.end).toBe(END)
    // 29 + 60. gündeki 1 = 30 kayıt; 61. gündeki kayıp sayılmaz.
    expect(realizedEntryOf(rates, 'ht05')).toEqual({ categoryId: 'ht05', rate: 70, n: 30 })
  })

  it('pencerenin sonu bugün değil, sonucu olan en güncel maç günüdür; bugünden sonraki günler sayılmaz', () => {
    const rates = categoryRealizedRates([...many('2026-11-30', 30, 0), pick('2026-12-20', 'lost')], END)!
    expect(rates.end).toBe('2026-11-30')
    expect(rates.start).toBe(shiftDate('2026-11-30', -59))
    expect(rates.asOf).toBe(END)
    expect(realizedEntryOf(rates, 'ht05')!.n).toBe(30)
  })

  it('bekleyen kayıt pencerenin sonunu belirlemez', () => {
    const rates = categoryRealizedRates([...many('2026-12-01', 30, 0), pick(END, 'pending')], END)!
    expect(rates.end).toBe('2026-12-01')
  })

  it('pencere tüm kategoriler için ortaktır', () => {
    const rates = categoryRealizedRates([...many(END, 1, 0, 'btts'), ...many('2026-12-01', 30, 0, 'over25')], END)!
    expect(rates.end).toBe(END)
    expect(realizedEntryOf(rates, 'over25')!.n).toBe(30)
  })
})

describe('kategori gerçekleşen oranı: sayım', () => {
  it(`n < ${REALIZED_MIN_N}: yüzde yok; n = ${REALIZED_MIN_N}: yüzde var`, () => {
    expect(REALIZED_MIN_N).toBe(30)
    expect(entry(many(END, 20, 9))).toEqual({ categoryId: 'ht05', rate: null, n: 29 })
    expect(entry(many(END, 20, 10))).toEqual({ categoryId: 'ht05', rate: 67, n: 30 })
  })

  it('yalnızca sonuçlanan (tuttu / tutmadı) kayıtlar: bekleyen, ertelenen ve değerlendirilemeyen sayılmaz', () => {
    const picks = [...many(END, 21, 9), pick(END, 'pending'), pick(END, 'void'), pick(shiftDate(END, -3), 'pending')]
    expect(entry(picks)).toEqual({ categoryId: 'ht05', rate: 70, n: 30 })
  })

  it('aynı maç + kategori tek kayıt: en erken dondurulan tutulur', () => {
    const base = many(END, 20, 10)
    const first = pick(END, 'won', 'ht05', { matchId: 'tekrar', frozenAt: '2026-12-10T20:00:00.000Z' })
    const later = pick(END, 'lost', 'ht05', { matchId: 'tekrar', frozenAt: '2026-12-11T08:00:00.000Z' })
    expect(entry([...base, later, first])).toEqual({ categoryId: 'ht05', rate: 68, n: 31 })
    expect(entry([...base, first, later])).toEqual({ categoryId: 'ht05', rate: 68, n: 31 })
    // Aynı maçın başka kategorideki kaydı ayrı kayıttır.
    const other = pick(END, 'lost', 'btts', { matchId: 'tekrar' })
    expect(entry([...base, first, other]).n).toBe(31)
    expect(entry([...base, first, other], 'btts').n).toBe(1)
  })

  it('yüzde tam sayıya yuvarlanır', () => {
    expect(entry(many(END, 19, 12)).rate).toBe(61) // 61,29
    expect(entry(many(END, 21, 10)).rate).toBe(68) // 67,74
  })

  it('boş veri ya da hiç sonuçlanmış kayıt yok: null (satır gösterilmez)', () => {
    expect(categoryRealizedRates([], END)).toBeNull()
    expect(categoryRealizedRates([pick(END, 'pending'), pick(END, 'void')], END)).toBeNull()
    expect(realizedEntryOf(null, 'ht05')).toBeNull()
    expect(realizedEntryOf(undefined, 'ht05')).toBeNull()
  })

  it('her kategori kayıt defterindeki sırayla bulunur; kaydı olmayan kategori n=0', () => {
    const rates = categoryRealizedRates(many(END, 30, 0), END)!
    expect(rates.categories.map((c) => c.categoryId)).toEqual(CATEGORIES.map((c) => c.id))
    expect(realizedEntryOf(rates, 'corners85')).toEqual({ categoryId: 'corners85', rate: null, n: 0 })
  })

  it('saf fonksiyon: girdiyi değiştirmez, aynı girdi aynı sonucu verir', () => {
    const picks = many(END, 25, 7)
    const before = JSON.stringify(picks)
    expect(categoryRealizedRates(picks, END)).toEqual(categoryRealizedRates(picks, END))
    expect(JSON.stringify(picks)).toBe(before)
  })
})

describe('kategori gerçekleşen oranı: metin', () => {
  it('görünür satır ve ipucu', () => {
    expect(realizedText({ categoryId: 'over25', rate: 63, n: 187 })).toBe('Son 60 günde %63 gerçekleşti (n=187)')
    expect(realizedLine({ categoryId: 'over25', rate: 63, n: 187 })).toEqual({ before: 'Son 60 günde ', rate: '%63', after: ' gerçekleşti (n=187)' })
    expect(realizedText({ categoryId: 'over25', rate: null, n: 12 })).toBe('Yeterli veri yok (n=12)')
    expect(adminRealizedTitle({ start: '2026-10-12', end: '2026-12-10' })).toBe(
      'Listelenen kayıtların gerçekleşme oranı, tarih aralığı: 12.10 – 10.12. Geçmiş oran, gelecekteki sonucu garanti etmez.',
    )
    expect(realizedTitle({ start: '2026-10-12', end: '2026-12-10' })).toBe(
      'Listelenen kayıtların gerçekleşme yüzdesi, tarih aralığı: 12.10 – 10.12. Geçmiş yüzde, gelecekteki sonucu garanti etmez.',
    )
  })

  it('HİJYEN: yasak sözcük yok; "garanti" yalnızca ipucundaki olumsuz cümlede; üye ipucunda "oran" yok', () => {
    const BANNED = /isabet|kazan|garanti|tavsiye|bahis|kupon|kesin|tuttu/
    for (const e of [{ categoryId: 'ht05' as const, rate: 76, n: 300 }, { categoryId: 'ht05' as const, rate: null, n: 3 }]) {
      expect(realizedText(e).toLocaleLowerCase('tr')).not.toMatch(BANNED)
    }
    for (const make of [adminRealizedTitle, realizedTitle]) {
      const title = make({ start: '2026-10-12', end: '2026-12-10' }).toLocaleLowerCase('tr')
      expect(title.replace('gelecekteki sonucu garanti etmez', '')).not.toMatch(BANNED)
    }
    expect(realizedTitle({ start: '2026-10-12', end: '2026-12-10' }).toLocaleLowerCase('tr')).not.toContain('oran')
  })
})
