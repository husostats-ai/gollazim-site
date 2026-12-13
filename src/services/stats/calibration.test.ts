import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CalibrationCard from '../../components/stats/CalibrationCard'
import type { CategoryId } from '../../config/categories'
import type { Pick, PickOutcome } from '../../types'
import {
  bandOf,
  CALIBRATION_BANDS,
  CALIBRATION_COLUMNS,
  CALIBRATION_LEGEND,
  CALIBRATION_MIN_N,
  CALIBRATION_NOTE,
  CALIBRATION_TITLE,
  calibrationBands,
  type CalibrationStats,
} from './calibration'
import { categoryRealizedRates } from './categoryRealized'

let seq = 0
const pick = (percent: number, outcome: PickOutcome, categoryId: CategoryId = 'ht05', over: Partial<Pick> = {}): Pick => {
  const date = over.date ?? '2026-11-10'
  const matchId = over.matchId ?? `${date}|ev${++seq}|dep`
  return { id: `${matchId}|${categoryId}`, matchId, categoryId, date, percent, threshold: 80, outcome, frozenAt: `${date}T22:00:00.000Z`, ...over }
}
const many = (percent: number, won: number, lost: number, categoryId: CategoryId = 'ht05'): Pick[] => [
  ...Array.from({ length: won }, () => pick(percent, 'won', categoryId)),
  ...Array.from({ length: lost }, () => pick(percent, 'lost', categoryId)),
]
const table = (stats: CalibrationStats | null, key: string) => stats!.tables.find((t) => t.key === key)!
const row = (stats: CalibrationStats | null, key: string, band: string) => table(stats, key).rows.find((r) => r.key === band)

describe('kalibrasyon: bantlar', () => {
  it('bant sınırları: 79,9 / 80 / 84,9 / 85 / 89,9 / 90 / 94,9 / 95 / 99,9 / 100', () => {
    expect(bandOf(79.9)).toBe('lt80')
    expect(bandOf(80)).toBe('80')
    expect(bandOf(84.9)).toBe('80')
    expect(bandOf(85)).toBe('85')
    expect(bandOf(89.9)).toBe('85')
    expect(bandOf(90)).toBe('90')
    expect(bandOf(94.9)).toBe('90')
    expect(bandOf(95)).toBe('95')
    expect(bandOf(99.9)).toBe('95')
    expect(bandOf(100)).toBe('100')
    expect(CALIBRATION_BANDS.map((b) => b.label)).toEqual(['<80', '80–84,9', '85–89,9', '90–94,9', '95–99,9', '%100'])
  })

  it('her yüzde tam bir banda düşer', () => {
    for (let p = 0; p <= 1000; p++) expect(CALIBRATION_BANDS.filter((b) => b.test(p / 10))).toHaveLength(1)
  })

  it('tam %100 ayrı satırdır; 99,9 95–99,9 bandında kalır', () => {
    const stats = calibrationBands([pick(99.9, 'won'), pick(100, 'lost'), pick(100, 'won')])
    expect(row(stats, 'ht05', '95')).toMatchObject({ n: 1, won: 1 })
    expect(row(stats, 'ht05', '100')).toMatchObject({ n: 2, won: 1, rate: 50, meanReady: 100, gap: 50 })
  })

  it('kayıt olmayan bant gösterilmez; satırlar bant sırasıyla gelir', () => {
    const stats = calibrationBands([pick(100, 'won'), pick(82, 'won'), pick(77, 'lost')])
    expect(table(stats, 'ht05').rows.map((r) => r.key)).toEqual(['lt80', '80', '100'])
  })
})

describe('kalibrasyon: satır değerleri', () => {
  it('Wilson %95 bilinen değerlerle: 50/100 → 40,4–59,6', () => {
    const r = row(calibrationBands(many(85, 50, 50)), 'ht05', '85')!
    expect(r.rate).toBe(50)
    expect(r.interval).toEqual({ low: 40.4, high: 59.6 })
  })

  it('Wilson: 0/10 ve 10/10 uçları', () => {
    expect(row(calibrationBands(many(85, 0, 10)), 'ht05', '85')!.interval).toEqual({ low: 0, high: 27.8 })
    expect(row(calibrationBands(many(85, 10, 0)), 'ht05', '85')!.interval).toEqual({ low: 72.2, high: 100 })
  })

  it('ortalama hazır % ve fark (ortalama hazır % − gerçekleşme oranı, puan)', () => {
    // 82 ve 84: ortalama 83; 1/3 gerçekleşti → %33,3; fark 49,7 (yuvarlanmamış değerlerden)
    const r = row(calibrationBands([pick(82, 'won'), pick(84, 'lost'), pick(83, 'lost')]), 'ht05', '80')!
    expect(r).toMatchObject({ n: 3, won: 1, rate: 33.3, meanReady: 83, gap: 49.7 })
  })

  it('n < 20 satır "az veri" işaretlidir, güven aralığı yine hesaplanır; n = 20 işaretsiz', () => {
    expect(CALIBRATION_MIN_N).toBe(20)
    const stats = calibrationBands([...many(85, 10, 9), ...many(90, 10, 10)])
    expect(row(stats, 'ht05', '85')).toMatchObject({ n: 19, lowSample: true })
    expect(row(stats, 'ht05', '85')!.interval).not.toBeNull()
    expect(row(stats, 'ht05', '90')).toMatchObject({ n: 20, lowSample: false })
  })

  it('Toplam satırı tablonun bütün kayıtlarını sayar', () => {
    const stats = calibrationBands([...many(78, 3, 1), ...many(100, 2, 2)])
    expect(table(stats, 'ht05').total).toMatchObject({ key: 'total', label: 'Toplam', n: 8, won: 5, rate: 62.5, meanReady: 89 })
  })
})

describe('kalibrasyon: kayıt filtresi', () => {
  it('bekleyen, ertelenen ve değerlendirilemeyen (void) kayıtlar sayılmaz', () => {
    const stats = calibrationBands([pick(85, 'won'), pick(85, 'pending'), pick(85, 'void')])
    expect(stats!.total).toBe(1)
    expect(table(stats, 'ht05').total).toMatchObject({ n: 1, won: 1 })
  })

  it('aynı maç + kategori tek kayıt: en erken dondurulan sayılır', () => {
    const early = pick(90, 'won', 'ht05', { matchId: 'm1', frozenAt: '2026-11-10T20:00:00.000Z' })
    const late = pick(80, 'lost', 'ht05', { matchId: 'm1', frozenAt: '2026-11-10T23:00:00.000Z' })
    const stats = calibrationBands([late, early])
    expect(stats!.total).toBe(1)
    expect(table(stats, 'ht05').rows).toEqual([expect.objectContaining({ key: '90', n: 1, won: 1 })])
    // Aynı maç başka kategoride ayrı kayıttır.
    expect(calibrationBands([early, pick(90, 'won', 'btts', { matchId: 'm1' })])!.total).toBe(2)
  })

  it('başlıktaki gerçekleşen oran satırıyla aynı kayıt filtresi (dedup + sonuçlanmış)', () => {
    const picks = [
      ...many(85, 25, 10, 'over25'),
      pick(85, 'pending', 'over25'),
      pick(85, 'won', 'over25', { matchId: 'dup', frozenAt: '2026-11-10T20:00:00.000Z' }),
      pick(85, 'lost', 'over25', { matchId: 'dup', frozenAt: '2026-11-10T21:00:00.000Z' }),
    ]
    const realized = categoryRealizedRates(picks, '2026-12-13')!.categories.find((c) => c.categoryId === 'over25')!
    expect(table(calibrationBands(picks), 'over25').total!.n).toBe(realized.n)
  })

  it('yalnızca dört kategori; diğer kategoriler ve tarih aralığı', () => {
    const stats = calibrationBands([
      pick(85, 'won', 'ht05', { date: '2026-10-05' }),
      pick(85, 'won', 'over25', { date: '2026-11-01' }),
      pick(85, 'lost', 'btts', { date: '2026-12-10' }),
      pick(85, 'won', 'over25btts', { date: '2026-11-20' }),
      pick(85, 'won', 'sh05', { date: '2026-12-12' }),
    ])!
    expect(stats.tables.map((t) => t.key)).toEqual(['all', 'ht05', 'over25', 'btts', 'over25btts'])
    expect(stats.tables.map((t) => t.label)).toEqual(['Tümü', 'İLK YARI 0.5 ÜST', '2.5 ÜST', 'KG VAR', '2.5 ÜST & KG VAR'])
    expect(stats).toMatchObject({ start: '2026-10-05', end: '2026-12-10', total: 4 })
  })

  it('"Tümü" toplamı = dört kategorinin toplamı (her bantta da)', () => {
    const stats = calibrationBands([...many(78, 5, 3, 'over25'), ...many(100, 4, 2, 'ht05'), ...many(90, 2, 2, 'btts'), ...many(100, 1, 1, 'over25btts')])!
    const parts = stats.tables.slice(1)
    expect(table(stats, 'all').total!.n).toBe(parts.reduce((s, t) => s + (t.total?.n ?? 0), 0))
    expect(table(stats, 'all').total!.n).toBe(stats.total)
    for (const r of table(stats, 'all').rows) {
      const sum = parts.reduce((s, t) => s + (t.rows.find((x) => x.key === r.key)?.n ?? 0), 0)
      expect(r.n).toBe(sum)
    }
  })

  it('boş veri: null; dört kategoride kayıt yoksa null; kaydı olmayan kategori tablosu boştur', () => {
    expect(calibrationBands([])).toBeNull()
    expect(calibrationBands([pick(85, 'pending'), pick(85, 'won', 'sh05')])).toBeNull()
    const stats = calibrationBands([pick(85, 'won')])!
    expect(table(stats, 'btts')).toEqual({ key: 'btts', label: 'KG VAR', rows: [], total: null })
  })

  it('saf fonksiyon: girdi değişmez, aynı girdi aynı sonuç', () => {
    const picks = [...many(85, 3, 2), pick(100, 'won', 'over25')]
    const copy = structuredClone(picks)
    expect(calibrationBands(picks)).toEqual(calibrationBands(picks))
    expect(picks).toEqual(copy)
  })
})

describe('kalibrasyon: metin ve görünüm', () => {
  const BANNED = /isabet|kazan|garanti|tavsiye|bahis|kupon|kesin|tuttu|tutma|öneri|önerilir|seçin|kullanın|eşiği/
  const stats = calibrationBands([...many(100, 30, 10), ...many(82, 5, 3, 'btts')])

  it('başlık ve sabit açıklama', () => {
    expect(CALIBRATION_TITLE).toBe('Kalibrasyon (hazır % bantlarına göre gerçekleşme)')
    expect(CALIBRATION_NOTE).toBe('Keşif amaçlı gözlem tablosudur. Küçük bantlarda oranlar dalgalıdır; güven aralığına bakın. Geçmiş oran, gelecekteki sonucu garanti etmez.')
  })

  it('yasak sözcük yok ("garanti" yalnızca olumsuz cümlede); karar ya da kural önerisi yazılmaz', () => {
    const html = renderToStaticMarkup(createElement(CalibrationCard, { stats }))
    const text = html.replace(/<[^>]+>/g, ' ')
    for (const t of [CALIBRATION_TITLE, CALIBRATION_NOTE.replace('gelecekteki sonucu garanti etmez', ''), CALIBRATION_LEGEND, ...CALIBRATION_COLUMNS, text]) {
      expect(t.toLocaleLowerCase('tr')).not.toMatch(BANNED)
    }
    expect(text).toContain('gerçekleşti / gerçekleşmedi')
  })

  it('tablolar yatay kaydırılır; az veri satırı silik ve etiketli; Toplam satırı var', () => {
    const html = renderToStaticMarkup(createElement(CalibrationCard, { stats }))
    expect(html.match(/overflow-x-auto/g)).toHaveLength(3) // Tümü, İY 0.5 ÜST, KG VAR (2.5 ÜST tabloları boş)
    expect(html).toMatch(/data-testid="calibration-btts-80" data-low-sample="true"/)
    expect(html).toMatch(/<tr class="[^"]*text-muted[^"]*" data-testid="calibration-btts-80"/)
    expect(html).toContain('⚠ az veri')
    expect(html).toContain('data-testid="calibration-all-total"')
    // 40 kayıt: 100 bandı silik değil
    expect(html).not.toMatch(/data-testid="calibration-ht05-100" data-low-sample/)
    expect(html).toMatch(/%\d+(,\d)? – %\d+(,\d)?/)
  })

  it('veri yoksa yalnızca not', () => {
    expect(renderToStaticMarkup(createElement(CalibrationCard, { stats: null }))).toContain('sonuçlanmış kayıt yok')
  })
})
