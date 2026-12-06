import { describe, expect, it } from 'vitest'
import { monthKey } from '../services/stats/periods'
import { LOW_SAMPLE_LIMIT } from '../services/stats/statsEngine'
import { ALL_MONTHS, DAY_EXTREMES_NOTE, LOW_SAMPLE_SHOWN, dayCandidates, dailyIsPartial, dayExtremes, daysOfMonth, extraColumns, isTentative, monthOfDay, monthsWithData, resolveMonth, stepMonth, type PeriodBucket, type PeriodTally } from './periodView'

const tally = (won: number, lost: number, extra: Partial<PeriodTally> = {}): PeriodTally => {
  const decided = won + lost
  return { won, lost, void: 0, pending: 0, decided, total: decided, rate: decided ? Math.round((won / decided) * 1000) / 10 : null, lowSample: decided < 20, ...extra }
}
const bucket = (key: string, t: PeriodTally): PeriodBucket => ({ key, tally: t })

describe('ay sınırı', () => {
  it('gün anahtarının ayıdır; saat dilimi çevrimi yoktur ve istatistikteki monthKey ile aynıdır', () => {
    for (const day of ['2026-10-31', '2026-11-01', '2026-12-31', '2027-01-01', '2028-02-29']) expect(monthOfDay(day)).toBe(monthKey(day))
    expect(monthOfDay('2026-10-31')).toBe('2026-10')
    expect(monthOfDay('2026-11-01')).toBe('2026-11')
  })

  it('ayın ilk ve son günü doğru aya düşer, komşu aya taşmaz', () => {
    const daily = ['2026-09-30', '2026-10-01', '2026-10-31', '2026-11-01'].map((d) => bucket(d, tally(1, 0)))
    expect(daysOfMonth(daily, '2026-10').map((b) => b.key)).toEqual(['2026-10-01', '2026-10-31'])
    expect(daysOfMonth(daily, ALL_MONTHS)).toHaveLength(4)
    expect(daysOfMonth(daily, '2026-08')).toEqual([])
  })
})

describe('ay seçimi', () => {
  const months = monthsWithData(['2026-08', '2026-10', '2026-11'].map((m) => bucket(m, tally(1, 0))))

  it('aylar yeniden eskiye; boş ay (Eylül) listede yoktur', () => {
    expect(months).toEqual(['2026-11', '2026-10', '2026-08'])
  })

  it('varsayılan: verisi olan en son ay; seçili ay bu ölçüde yoksa da o', () => {
    expect(resolveMonth(null, months)).toBe('2026-11')
    expect(resolveMonth('2026-09', months)).toBe('2026-11')
    expect(resolveMonth('2026-10', months)).toBe('2026-10')
    expect(resolveMonth(ALL_MONTHS, months)).toBe(ALL_MONTHS)
  })

  it('hiç ay yoksa "Tümü"', () => {
    expect(resolveMonth(null, [])).toBe(ALL_MONTHS)
    expect(stepMonth([], ALL_MONTHS, 'older')).toBeNull()
  })

  it('oklar boş ayı atlar, uçlarda durur; "Tümü"den ‹ en son aya gider, › yoktur', () => {
    expect(stepMonth(months, '2026-11', 'newer')).toBeNull()
    expect(stepMonth(months, '2026-11', 'older')).toBe('2026-10')
    expect(stepMonth(months, '2026-10', 'older')).toBe('2026-08')
    expect(stepMonth(months, '2026-08', 'older')).toBeNull()
    expect(stepMonth(months, '2026-08', 'newer')).toBe('2026-10')
    expect(stepMonth(months, ALL_MONTHS, 'older')).toBe('2026-11')
    expect(stepMonth(months, ALL_MONTHS, 'newer')).toBeNull()
  })
})

describe('en iyi ve en kötü gün', () => {
  it('yalnızca n>=20 günler aday; n<20 gün en yüksek yüzdeyle bile seçilmez', () => {
    const days = [bucket('2026-10-01', tally(10, 0)), bucket('2026-10-02', tally(15, 5)), bucket('2026-10-03', tally(10, 10))]
    const result = dayExtremes(days)!
    expect(result.best.key).toBe('2026-10-02')
    expect(result.worst.key).toBe('2026-10-03')
  })

  it('n=20 aday, n=19 değil', () => {
    expect(dayExtremes([bucket('2026-10-01', tally(19, 0))])).toBeNull()
    expect(dayExtremes([bucket('2026-10-01', tally(20, 0))])!.best.key).toBe('2026-10-01')
  })

  it('aday yoksa ya da yüzde yoksa null ("az veri")', () => {
    expect(dayExtremes([])).toBeNull()
    expect(dayExtremes([bucket('2026-10-01', tally(0, 0, { lowSample: false }))])).toBeNull()
  })

  it('eşitlikte öneri sayısı büyük olan, sonra yeni olan gün; tek aday ikisinde de görünür', () => {
    const tie = dayExtremes([bucket('2026-10-01', tally(10, 10)), bucket('2026-10-02', tally(20, 20)), bucket('2026-10-03', tally(20, 20))])!
    expect(tie.best.key).toBe('2026-10-03')
    expect(tie.worst.key).toBe('2026-10-03')
    const one = dayExtremes([bucket('2026-10-05', tally(15, 5))])!
    expect([one.best.key, one.worst.key]).toEqual(['2026-10-05', '2026-10-05'])
  })
})

describe('kesin değil notu', () => {
  it('yalnızca 20 <= n < 50; n<20 "az veri"dir, n>=50 not yok, n=0 not yok', () => {
    expect(isTentative(tally(10, 9))).toBe(false)
    expect(isTentative(tally(10, 10))).toBe(true)
    expect(isTentative(tally(25, 24))).toBe(true)
    expect(isTentative(tally(25, 25))).toBe(false)
    expect(isTentative(tally(0, 0, { lowSample: false }))).toBe(false)
  })
})

describe('ek sütunlar', () => {
  it('her sütun yalnızca kendi değeri >0 ise açılır', () => {
    expect(extraColumns([{ tally: tally(1, 0) }])).toEqual({ void: false, pending: false })
    expect(extraColumns([{ tally: tally(1, 0) }, { tally: tally(1, 0, { void: 2 }) }])).toEqual({ void: true, pending: false })
    expect(extraColumns([{ tally: tally(1, 0, { pending: 1 }) }])).toEqual({ void: false, pending: true })
    expect(extraColumns([])).toEqual({ void: false, pending: false })
  })
})

describe('eksik günlük döküm', () => {
  it('günlerin toplamı dönem toplamından azsa eksiktir; eşitse değil', () => {
    const days = [bucket('2026-10-01', tally(3, 2)), bucket('2026-10-02', tally(1, 1, { void: 1, total: 3 }))]
    expect(dailyIsPartial(days, tally(4, 3, { void: 1, total: 8 }))).toBe(false)
    expect(dailyIsPartial(days, tally(10, 3, { void: 1, total: 14 }))).toBe(true)
    expect(dailyIsPartial([], tally(1, 0))).toBe(true)
  })

  it('kutu notundaki eşik hesaptaki LOW_SAMPLE_LIMIT ile aynıdır; adaylar n>=eşik günlerdir', () => {
    expect(LOW_SAMPLE_SHOWN).toBe(LOW_SAMPLE_LIMIT)
    expect(DAY_EXTREMES_NOTE).toBe(`En az ${LOW_SAMPLE_LIMIT} liste kaydı olan günler arasında`)
    const days = [bucket('2026-10-01', tally(19, 0)), bucket('2026-10-02', tally(20, 0))]
    expect(dayCandidates(days).map((d) => d.key)).toEqual(['2026-10-02'])
  })
})
