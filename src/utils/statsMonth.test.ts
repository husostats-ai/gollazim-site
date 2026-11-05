import { describe, expect, it } from 'vitest'
import { defaultThresholds, type CategoryId } from '../config/categories'
import { onlyMainCategories } from '../config/mainCategories'
import { buildMainStats } from '../services/stats/mainStats'
import { monthKey } from '../services/stats/periods'
import { buildStats, type Tally } from '../services/stats/statsEngine'
import { buildStatsSummary, scopeBounds, scopeLabelOf, type SummaryInput, type SummaryScope } from '../services/stats/statsSummary'
import type { Pick, PickOutcome } from '../types'
import { dataDaysText, filterMonth, isMonthKey, monthBounds, monthNotes, monthsOf, resolveStatsMonth, sinceText } from './statsMonth'

let n = 0
const pick = (outcome: PickOutcome, categoryId: CategoryId, date: string): Pick => ({
  id: `p${++n}`,
  matchId: `m${n}`,
  categoryId,
  date,
  percent: 90,
  threshold: 75,
  outcome,
  frozenAt: '',
  reliability: 'low',
})

// Ay sınırlarının iki yanında, her sonuç türünden (Bekliyor ve Değerlendirilemedi dahil) öneriler
const OUTCOMES: PickOutcome[] = ['won', 'lost', 'void', 'pending']
const CATS: CategoryId[] = ['over25', 'btts', 'ht05', 'corners95']
const DATES = ['2026-10-05', '2026-10-06', '2026-10-31', '2026-11-01', '2026-11-04', '2026-12-31', '2027-01-01']
const picks: Pick[] = DATES.flatMap((date, d) => CATS.flatMap((cat, c) => OUTCOMES.flatMap((o, i) => Array.from({ length: 1 + ((d + c + i) % 3) }, () => pick(o, cat, date)))))

const KEYS = ['won', 'lost', 'void', 'pending', 'decided', 'total'] as const
const sum = (tallies: Tally[]) => Object.fromEntries(KEYS.map((k) => [k, tallies.reduce((s, t) => s + t[k], 0)]))
const counts = (t: Tally) => Object.fromEntries(KEYS.map((k) => [k, t[k]]))

describe('ay listesi ve adres parametresi', () => {
  it('aylar veriden türer, eskiden yeniye; boş ay yoktur', () => {
    expect(monthsOf(picks.map((p) => p.date))).toEqual(['2026-10', '2026-11', '2026-12', '2027-01'])
    expect(monthsOf([])).toEqual([])
  })

  it('yeni ayın ilk önerisi girilince ay kendiliğinden listeye girer', () => {
    expect(monthsOf([...picks, pick('pending', 'over25', '2027-02-01')].map((p) => p.date))).toContain('2027-02')
  })

  it('geçersiz ya da verisi olmayan ay "Tümü" (null) sayılır', () => {
    const months = ['2026-10', '2026-11']
    expect(resolveStatsMonth('2026-11', months)).toBe('2026-11')
    expect(resolveStatsMonth(null, months)).toBeNull()
    expect(resolveStatsMonth('2026-09', months)).toBeNull()
    expect(resolveStatsMonth('2026-13', months)).toBeNull()
    expect(resolveStatsMonth('kasim', months)).toBeNull()
    expect(isMonthKey('2026-11')).toBe(true)
    expect(isMonthKey('2026-1')).toBe(false)
  })
})

describe('ay sınırı', () => {
  it('ayın ilk ve son günü (artık yıl dahil)', () => {
    expect(monthBounds('2026-10')).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    expect(monthBounds('2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(monthBounds('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthBounds('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('gece yarısı sınırı: 31 Ekim Ekim\'e, 1 Kasım Kasım\'a düşer (gün zaten Türkiye takvim günüdür)', () => {
    const oct = filterMonth(picks, '2026-10', (p) => p.date)
    const nov = filterMonth(picks, '2026-11', (p) => p.date)
    expect(oct.some((p) => p.date === '2026-10-31')).toBe(true)
    expect(oct.some((p) => p.date === '2026-11-01')).toBe(false)
    expect(nov.some((p) => p.date === '2026-11-01')).toBe(true)
    // Özetteki tarih kapsamı ile sayfadaki süzme aynı önerileri seçer
    const b = scopeBounds({ kind: 'month', month: '2026-10' }, '2026-11-05')
    expect(picks.filter((p) => p.date >= b.from! && p.date <= b.to!)).toEqual(oct)
  })

  it('"Tümü"de süzme yoktur: aynı dizi döner', () => {
    expect(filterMonth(picks, null, (p) => p.date)).toBe(picks)
  })
})

describe('aylar toplamı "Tümü" ile birebir aynıdır', () => {
  const months = monthsOf(picks.map((p) => p.date))
  const byMonth = months.map((m) => filterMonth(picks, m, (p) => p.date))

  it('her öneri tam bir aya düşer', () => {
    expect(byMonth.reduce((s, list) => s + list.length, 0)).toBe(picks.length)
  })

  it('genel, ana kategoriler ve kategori bazında: tutan, tutmayan, Değerlendirilemedi, Bekliyor', () => {
    const all = buildStats(onlyMainCategories(picks))
    expect(sum(byMonth.map((list) => buildStats(onlyMainCategories(list)).overall))).toEqual(counts(all.overall))
    expect(sum(byMonth.map((list) => buildMainStats(list).overall))).toEqual(counts(buildMainStats(picks).overall))
    for (const cat of CATS) {
      const total = buildStats(picks).byCategory.find((b) => b.key === cat)!
      const parts = byMonth.map((list) => buildStats(list).byCategory.find((b) => b.key === cat)).filter((b) => b !== undefined)
      expect(sum(parts.map((b) => b!.tally))).toEqual(counts(total.tally))
    }
  })

  it('ayın aylık satırı, Tümü\'deki o ayın satırıyla aynıdır', () => {
    const all = buildStats(picks).monthly
    for (const m of months) expect(buildStats(filterMonth(picks, m, (p) => p.date)).monthly).toEqual(all.filter((b) => b.key === m))
  })
})

describe('kapsam notları', () => {
  it('"5 Ekim\'den itibaren" yalnızca verinin başladığı ayda, ay 1\'inden sonra başlıyorsa', () => {
    expect(monthNotes('2026-10', '2026-10-05', '2026-12-01')).toEqual(["5 Ekim'den itibaren"])
    expect(monthNotes('2026-11', '2026-10-05', '2026-12-01')).toEqual([])
    expect(monthNotes('2026-10', '2026-10-01', '2026-12-01')).toEqual([])
  })

  it('"Ay devam ediyor" yalnızca bugün o aydaysa', () => {
    expect(monthNotes('2026-11', '2026-10-05', '2026-11-05')).toEqual(['Ay devam ediyor'])
    expect(monthNotes('2026-10', '2026-10-05', '2026-10-20')).toEqual(["5 Ekim'den itibaren", 'Ay devam ediyor'])
  })

  it('ay adının eki', () => {
    expect(['2026-01-02', '2026-04-02', '2026-09-02', '2026-11-02', '2026-12-02'].map(sinceText)).toEqual([
      "2 Ocak'tan itibaren",
      "2 Nisan'dan itibaren",
      "2 Eylül'den itibaren",
      "2 Kasım'dan itibaren",
      "2 Aralık'tan itibaren",
    ])
  })

  it('veri olan günler', () => {
    expect(dataDaysText(['2026-11-04', '2026-11-01', '2026-11-04'])).toBe('Veri olan günler: 2 (1 Kas 2026 – 4 Kas 2026)')
    expect(dataDaysText([])).toBe('Veri olan günler: 0')
  })
})

describe('özet metninde ay kapsamı', () => {
  const input = (scope: SummaryScope): SummaryInput => ({
    now: new Date('2026-11-05T09:00:00.000Z'),
    today: '2026-11-05',
    scope,
    includeGuide: false,
    picks,
    matches: [],
    verdicts: [],
    shared: [],
    thresholds: defaultThresholds(),
    marketConflictLimit: 25,
  })
  const line = (text: string, start: string) => text.split('\n').find((l) => l.startsWith(start))

  it('Ekim: kapsam, tarih aralığı, "5 Ekim\'den itibaren" ve o ayın veri olan günleri', () => {
    const text = buildStatsSummary(input({ kind: 'month', month: '2026-10' }))
    expect(line(text, '- Kapsam:')).toMatch(/^- Kapsam: Ekim 2026 \(1 Eki 2026 – 31 Eki 2026\); 5 Ekim'den itibaren\. /)
    expect(line(text, '- Veri olan günler:')).toBe('- Veri olan günler: 3 (5 Eki 2026 – 31 Eki 2026)')
    expect(text).not.toContain('Ay devam ediyor')
  })

  it('Kasım (bugünün ayı): "Ay devam ediyor"', () => {
    const text = buildStatsSummary(input({ kind: 'month', month: '2026-11' }))
    expect(line(text, '- Kapsam:')).toMatch(/^- Kapsam: Kasım 2026 \(1 Kas 2026 – 30 Kas 2026\); Ay devam ediyor\. /)
    expect(line(text, '- Veri olan günler:')).toBe('- Veri olan günler: 2 (1 Kas 2026 – 4 Kas 2026)')
  })

  it('aylık özetlerin öneri sayıları toplamı Tümü özetine eşittir', () => {
    const number = (text: string, start: string) => Number(line(text, start)!.match(/\d+/)![0])
    const all = buildStatsSummary(input({ kind: 'all' }))
    const months = monthsOf(picks.map((p) => p.date)).map((m) => buildStatsSummary(input({ kind: 'month', month: m })))
    for (const start of ['- Dondurulmuş öneri:', '- Değerlendirilemedi:', '- Bekliyor:', '- Sonuçlanmış öneri'])
      expect(months.reduce((s, t) => s + number(t, start), 0)).toBe(number(all, start))
    expect(line(all, '- Kapsam:')).toMatch(/^- Kapsam: Tümü\. /)
  })

  it('kapsam adı', () => {
    expect(scopeLabelOf({ kind: 'month', month: '2026-11' })).toBe('Kasım 2026')
    expect(scopeLabelOf({ kind: 'all' })).toBe('Tümü')
    expect(monthKey('2026-11-30')).toBe('2026-11')
  })
})
