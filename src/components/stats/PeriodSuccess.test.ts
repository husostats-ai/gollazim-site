import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { PeriodBucket, PeriodTally } from '../../utils/periodView'
import PeriodSuccess, { type PeriodSuccessProps } from './PeriodSuccess'

const tally = (won: number, lost: number, extra: Partial<PeriodTally> = {}): PeriodTally => {
  const decided = won + lost
  return { won, lost, void: 0, pending: 0, decided, total: decided, rate: decided ? Math.round((won / decided) * 1000) / 10 : null, lowSample: decided < 20, ...extra }
}
const b = (key: string, t: PeriodTally): PeriodBucket => ({ key, tally: t })

const DAILY = [
  b('2026-09-30', tally(3, 2)),
  b('2026-10-01', tally(20, 5)), // n=25: en iyi, kesin değil
  b('2026-10-02', tally(30, 30)), // n=60: en kötü, kesin
  b('2026-10-03', tally(9, 0)), // n=9: aday değil
  b('2026-11-01', tally(4, 1)),
]
const WEEKLY = [b('2026-09-28', tally(62, 37)), b('2026-10-26', tally(4, 1))]
const MONTHLY = [b('2026-09', tally(3, 2)), b('2026-10', tally(59, 35)), b('2026-11', tally(4, 1))]
const OVERALL = tally(66, 38)

const render = (props: Partial<PeriodSuccessProps> = {}) =>
  renderToStaticMarkup(createElement(PeriodSuccess, { daily: DAILY, weekly: WEEKLY, monthly: MONTHLY, overall: OVERALL, testPrefix: 'x', ...props }))
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const has = (markup: string, id: string) => markup.includes(`data-testid="${id}"`)
const partOf = (markup: string, id: string): string => {
  const start = markup.indexOf(`data-testid="${id}"`)
  expect(start).toBeGreaterThanOrEqual(0)
  return text(markup.slice(start, start + 6000))
}

describe('ZAMAN İÇİNDE BAŞARI ortak kartı', () => {
  it('varsayılan: Günlük görünümde verisi olan en son ay süzülür', () => {
    const markup = render()
    expect(markup).toMatch(/<option value="2026-11" selected="">Kasım 2026/)
    const table = partOf(markup, 'x-period-table')
    expect(table).toContain('1 Kas 2026')
    expect(table).not.toContain('Eki 2026')
    expect(partOf(markup, 'x-month-summary')).toContain('Kasım 2026 özeti')
  })

  it('seçili ay tabloyu ve grafiği süzer; komşu ayın günleri çizilmez', () => {
    const markup = render({ initialMonth: '2026-10' })
    expect(markup.match(/data-testid="trend-point"/g)).toHaveLength(3)
    const table = text(markup.slice(markup.indexOf('x-period-table')))
    for (const day of ['1 Eki 2026', '2 Eki 2026', '3 Eki 2026']) expect(table).toContain(day)
    for (const day of ['30 Eyl 2026', '1 Kas 2026']) expect(table).not.toContain(day)
  })

  it('özet aylık satırın toplamlarını gösterir; en iyi / en kötü yalnızca n>=20 günlerden', () => {
    const markup = render({ initialMonth: '2026-10' })
    const summary = partOf(markup, 'x-month-summary')
    expect(summary).toContain('Ekim 2026 özeti')
    expect(summary).toContain('Kayıt 94 Tutan 59 % %62,8')
    expect(partOf(markup, 'x-best-day')).toContain('En iyi gün 1 Eki 2026 · %80 · 25 liste kaydı')
    expect(partOf(markup, 'x-worst-day')).toContain('En kötü gün 2 Eki 2026 · %50 · 60 liste kaydı')
  })

  it("n<50 notu: 20-49 öneride var; n>=50'de yok; n<20'de not değil 'az veri'", () => {
    const october = render({ initialMonth: '2026-10', monthly: [b('2026-10', tally(25, 10))] })
    expect(has(october, 'x-summary-tentative')).toBe(true)
    expect(partOf(october, 'x-summary-tentative')).toContain("50&#x27;den az liste kaydı, kesin değil")
    expect(has(october, 'x-best-day-tentative')).toBe(true) // n=25
    expect(has(october, 'x-worst-day-tentative')).toBe(false) // n=60

    const firm = render({ initialMonth: '2026-10' })
    expect(has(firm, 'x-summary-tentative')).toBe(false)

    const low = render({ initialMonth: '2026-11' })
    expect(has(low, 'x-summary-tentative')).toBe(false)
    expect(partOf(low, 'x-month-summary')).toContain('Kasım 2026 özeti ⚠ az veri')
  })

  it('kutularda eşik notu var', () => {
    const markup = render({ initialMonth: '2026-10' })
    for (const id of ['x-best-day', 'x-worst-day']) expect(partOf(markup, `${id}-note`)).toContain('En az 20 liste kaydı olan günler arasında')
  })

  it('n>=20 gün yoksa en iyi ve en kötü gün "yeterli günlük veri yok" yazar', () => {
    const markup = render({ initialMonth: '2026-11' })
    expect(partOf(markup, 'x-best-day')).toContain('En iyi gün yeterli günlük veri yok En az 20 liste kaydı olan günler arasında')
    expect(partOf(markup, 'x-worst-day')).toContain('En kötü gün yeterli günlük veri yok')
    expect(text(markup.slice(markup.indexOf('x-best-day'), markup.indexOf('x-worst-day')))).not.toContain('az veri ')
  })

  it('n>=20 tek gün varsa da kutular "yeterli günlük veri yok" yazar; tablo ve özet değişmez', () => {
    const markup = render({ initialMonth: '2026-10', daily: DAILY.filter((d) => d.key !== '2026-10-02') })
    expect(has(markup, 'x-best-day-none')).toBe(true)
    expect(has(markup, 'x-worst-day-none')).toBe(true)
    expect(partOf(markup, 'x-month-summary')).toContain('Kayıt 94 Tutan 59')
    expect(partOf(markup, 'x-period-table')).toContain('1 Eki 2026')
  })

  it('"Tümü": tüm günler, genel toplam, tüm dönemin en iyi günü', () => {
    const markup = render({ initialMonth: 'all' })
    expect(markup).toMatch(/<option value="all" selected="">Tümü/)
    expect(markup.match(/data-testid="trend-point"/g)).toHaveLength(5)
    const summary = partOf(markup, 'x-month-summary')
    expect(summary).toContain('Tüm dönem özeti')
    expect(summary).toContain('Kayıt 104 Tutan 66')
  })

  it('oklar uçlarda pasif; "Tümü"de ‹ açık, › kapalı', () => {
    const disabled = (markup: string, id: string) => new RegExp(`<button[^>]*disabled=""[^>]*data-testid="${id}"`).test(markup)
    expect(disabled(render(), 'x-month-newer')).toBe(true)
    expect(disabled(render(), 'x-month-older')).toBe(false)
    expect(disabled(render({ initialMonth: '2026-09' }), 'x-month-older')).toBe(true)
    expect(disabled(render({ initialMonth: 'all' }), 'x-month-newer')).toBe(true)
    expect(disabled(render({ initialMonth: 'all' }), 'x-month-older')).toBe(false)
  })

  it('aylık görünüm: ay başına tek satır (öneri, tutan, %), yeniden eskiye, seçici ve özet yok', () => {
    const markup = render({ initialView: 'monthly' })
    expect(has(markup, 'x-month-picker')).toBe(false)
    expect(has(markup, 'x-month-summary')).toBe(false)
    expect(markup.match(/data-testid="x-month-row-/g)).toHaveLength(3)
    const table = partOf(markup, 'x-month-table')
    expect(table).toContain('Ay Kayıt Tutan %')
    expect(table.indexOf('Kasım 2026')).toBeLessThan(table.indexOf('Ekim 2026'))
    expect(table).toContain('Ekim 2026 94 59 %62,8')
    expect(table).toContain('Kasım 2026 5 4 %80 ⚠ az veri')
  })

  it('haftalık görünüm değişmedi: tüm haftalar, seçici yok, ay süzmesi yok', () => {
    const markup = render({ initialView: 'weekly', initialMonth: '2026-11' })
    expect(has(markup, 'x-month-picker')).toBe(false)
    expect(has(markup, 'x-month-summary')).toBe(false)
    const table = partOf(markup, 'x-period-table')
    expect(table).toContain('Hafta (Pzt – Paz) Başarı Tuttu Tutmadı')
    expect(table).toContain('28 Eyl – 4 Eki 2026')
    expect(table).toContain('26 Eki – 1 Kas 2026')
  })

  it('Değerlendirilemedi / Bekliyor sütunları yalnızca o görünümde değer >0 ise', () => {
    for (const initialView of ['daily', 'weekly', 'monthly'] as const) {
      const markup = render({ initialView })
      expect(text(markup)).not.toMatch(/Değerlendirilemedi|Bekliyor/)
    }
    const withVoid = render({ initialMonth: '2026-10', daily: [b('2026-10-01', tally(20, 5, { void: 2, total: 27 }))], monthly: [b('2026-10', tally(20, 5, { void: 2, total: 27 }))] })
    expect(text(withVoid)).toContain('Değerlendirilemedi')
    expect(text(withVoid)).not.toContain('Bekliyor')
    const otherMonth = render({ initialMonth: '2026-11', daily: [b('2026-10-01', tally(20, 5, { pending: 2, total: 27 })), b('2026-11-01', tally(4, 1))], monthly: [b('2026-10', tally(20, 5, { pending: 2, total: 27 })), b('2026-11', tally(4, 1))] })
    expect(text(otherMonth)).not.toContain('Bekliyor')
    const monthlyPending = render({ initialView: 'monthly', monthly: [b('2026-10', tally(20, 5, { pending: 2, total: 27 }))] })
    expect(text(monthlyPending)).toContain('Bekliyor')
  })

  it('üye paketindeki günlük sınırının dışında kalan ay: toplam doğru, not var, boş tablo çizilmez', () => {
    const markup = render({ initialMonth: '2026-09', daily: DAILY.slice(1) })
    const summary = partOf(markup, 'x-month-summary')
    expect(summary).toContain('Kayıt 5 Tutan 3')
    expect(has(markup, 'x-partial-note')).toBe(true)
    expect(has(markup, 'x-no-days')).toBe(true)
    expect(has(markup, 'x-period-table')).toBe(false)
    expect(has(render({ initialMonth: '2026-10' }), 'x-partial-note')).toBe(false)
  })

  it('admin\'de bugünün satırı işaretlenir; üye aynı çıktıyı üretir, tek fark bu etiket ve sınama öneki', () => {
    const admin = render({ testPrefix: 'admin', today: '2026-11-01' })
    expect(text(admin)).toContain('1 Kas 2026 (bugün)')
    const plainAdmin = render({ testPrefix: 'admin' })
    const member = render({ testPrefix: 'member' })
    expect(member.replaceAll('data-testid="member-', 'data-testid="admin-')).toBe(plainAdmin)
  })

  it('legend: boş daire "20\'den az öneri"; yasak terim yok; bahis dili yok', () => {
    for (const initialView of ['daily', 'weekly', 'monthly'] as const) {
      const markup = render({ initialView, initialMonth: 'all' })
      expect(partOf(markup, 'trend-legend')).toContain("az veri (20&#x27;den az liste kaydı)")
      const visible = [text(markup), ...[...markup.matchAll(/\s(?:title|aria-label|alt|placeholder|value)="([^"]*)"/g)].map((m) => m[1])].join(' ').toLocaleLowerCase('tr')
      expect(visible).not.toMatch(/oran|piyasa|ortalama|kazanan|kaybeden|bahis|kupon/)
    }
  })
})
