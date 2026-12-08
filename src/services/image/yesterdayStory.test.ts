import { describe, expect, it } from 'vitest'
import { DEFAULT_STORY_TEXTS } from '../../config/storyTexts'
import type { CategoryId } from '../../config/categories'
import type { Pick, PickOutcome } from '../../types'
import { buildStats } from '../stats/statsEngine'
import { recordingContext } from './recordingContext'
import { STORY } from './storyLayout'
import {
  drawYesterdayStory,
  overallLine,
  overallRateText,
  planYesterdayPages,
  possessive,
  rateCell,
  YESTERDAY_LAYOUT,
  YESTERDAY_SAFE_AREA,
  YESTERDAY_TEXT,
  yesterdayStoryFileName,
  yesterdayStoryPlan,
  yesterdayStoryRows,
  type YesterdayStoryData,
} from './yesterdayStory'

const DAY = '2026-12-07'
let n = 0
const picks = (count: number, outcome: PickOutcome, categoryId: CategoryId): Pick[] =>
  Array.from({ length: count }, () => ({ id: `p${++n}`, matchId: `m${n}`, categoryId, date: DAY, percent: 80, threshold: 75, outcome, frozenAt: `${DAY}T21:00:00Z` }))

const ALL: CategoryId[] = ['over25', 'ht05', 'btts', 'over25btts', 'sh05', 'over35', 'over45', 'ht15', 'corners85', 'corners95', 'corners105', 'cards35', 'cards45', 'homeWin15', 'homeWin25', 'awayWin15', 'awayWin25']

const dataOf = (list: Pick[], extra: Partial<YesterdayStoryData> = {}): YesterdayStoryData => {
  const stats = buildStats(list)
  return { dateLabel: '7 Aralık 2026', isYesterday: true, scope: 'all', overall: stats.overall, rows: yesterdayStoryRows(stats.byCategory), ...extra }
}

const draw = (data: YesterdayStoryData) => {
  const recorded = recordingContext()
  drawYesterdayStory(recorded.ctx, data, null, DEFAULT_STORY_TEXTS)
  return recorded
}

describe('görsel veri: oran hücresi ve satırlar', () => {
  it('tek maçlık satırda yüzde yok, yalnız "1/1" ya da "0/1"', () => {
    expect(rateCell({ won: 1, decided: 1 })).toBe('1/1')
    expect(rateCell({ won: 0, decided: 1 })).toBe('0/1')
    expect(rateCell({ won: 2, decided: 3 })).toBe('%67')
    expect(rateCell({ won: 6, decided: 6 })).toBe('%100')
  })

  it('N = 0 satırı (yalnız değerlendirilemedi / bekliyor) yazılmaz', () => {
    const rows = dataOf([...picks(2, 'won', 'over25'), ...picks(2, 'void', 'btts'), ...picks(1, 'pending', 'ht05')]).rows
    expect(rows.map((r) => r.categoryId)).toEqual(['over25'])
  })

  it('kategori sırası, girişten bağımsız olarak kayıt defteri sırasıdır (kart tablosuyla aynı)', () => {
    const rows = dataOf([...picks(1, 'won', 'awayWin25'), ...picks(1, 'lost', 'sh05'), ...picks(2, 'won', 'over25'), ...picks(1, 'won', 'cards35')]).rows
    expect(rows.map((r) => r.categoryId)).toEqual(['over25', 'sh05', 'cards35', 'awayWin25'])
    expect(rows.map((r) => r.rateText)).toEqual(['%100', '0/1', '1/1', '1/1'])
  })
})

describe('genel özet metni', () => {
  it('Türkçe iyelik eki sayının okunuşuna uyar', () => {
    const cases: [number, string][] = [[0, "0'ı"], [1, "1'i"], [2, "2'si"], [3, "3'ü"], [6, "6'sı"], [9, "9'u"], [10, "10'u"], [15, "15'i"], [17, "17'si"], [20, "20'si"], [40, "40'ı"], [44, "44'ü"], [60, "60'ı"], [100, "100'ü"], [1000, "1000'i"]]
    for (const [value, text] of cases) expect(possessive(value)).toBe(text)
  })

  it('"N\'si gerçekleşti · M\'si gerçekleşmedi"; oran küçük ve tek kayıtta yok', () => {
    expect(overallLine({ won: 15, lost: 6 })).toBe("15'i gerçekleşti · 6'sı gerçekleşmedi")
    const t = buildStats([...picks(3, 'won', 'over25'), ...picks(1, 'lost', 'over25')]).overall
    expect(overallRateText(t)).toBe('Oran %75')
    expect(overallRateText(buildStats(picks(1, 'won', 'over25')).overall)).toBeNull()
  })
})

describe('sayfa planı', () => {
  it('17 kategori (tamamı) tek görsele sığar; satırlar kısalır', () => {
    const { ctx } = recordingContext()
    const data = dataOf(ALL.flatMap((id) => picks(2, 'won', id)))
    const plan = yesterdayStoryPlan(ctx, data)
    expect(plan.pages).toEqual([17])
    expect(plan.rowHeight).toBeGreaterThanOrEqual(YESTERDAY_LAYOUT.rows.minHeight)
  })

  it('az kategoride satırlar büyür ama üst sınırı aşmaz', () => {
    const plan = planYesterdayPages(3, 800)
    expect(plan.pages).toEqual([3])
    expect(plan.rowHeight).toBe(YESTERDAY_LAYOUT.rows.maxHeight)
  })

  it('en kısa satırla da sığmıyorsa ikinci görsel; satırlar sayfalara eşit dağılır', () => {
    const plan = planYesterdayPages(30, 800)
    expect(plan.pages).toEqual([15, 15])
    expect(plan.rowHeight * 15 + plan.gap * 14).toBeLessThanOrEqual(800)
    expect(planYesterdayPages(25, 800).pages).toEqual([13, 12])
  })

  it('her satır sayısında blok ayrılan alana sığar', () => {
    for (const available of [600, 720, 800]) {
      for (let count = 1; count <= 40; count++) {
        const plan = planYesterdayPages(count, available)
        expect(plan.pages.reduce((a, b) => a + b, 0)).toBe(count)
        const most = Math.max(...plan.pages)
        expect(plan.rowHeight * most + plan.gap * (most - 1), `${count} satır, ${available} px`).toBeLessThanOrEqual(available)
      }
    }
  })

  it('dosya adı: tek görselde sayfa numarası yok', () => {
    expect(yesterdayStoryFileName(DAY, 0, 1)).toBe('gollazim-dunun-sonuclari-2026-12-07.png')
    expect(yesterdayStoryFileName(DAY, 1, 2)).toBe('gollazim-dunun-sonuclari-2026-12-07-2.png')
  })
})

describe('drawYesterdayStory: metinler ve güvenli alan', () => {
  const data = dataOf([...picks(5, 'won', 'over25'), ...picks(2, 'lost', 'over25'), ...picks(1, 'won', 'over25btts'), ...picks(1, 'lost', 'over35'), ...picks(3, 'void', 'btts')])
  const { texts } = draw(data)
  const all = texts.map((t) => t.text)

  it('başlık, tarih, genel özet, tablo başlıkları, alt blok', () => {
    expect(all).toContain(YESTERDAY_TEXT.title.yesterday)
    expect(all).toContain('7 Aralık 2026')
    expect(all.join('')).toContain("6'sı gerçekleşti  ·  3'ü gerçekleşmedi")
    for (const head of Object.values(YESTERDAY_TEXT.columns)) expect(all).toContain(head)
    expect(all.some((t) => t.includes('@gollazim'))).toBe(true)
    expect(all).toContain('t.me/gollazimanaliz')
    expect(all.some((t) => t.includes('https://'))).toBe(false)
    expect(all.join(' ')).toContain('Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+')
  })

  it('tek maçlık satırlar yüzdesiz; N = 0 kategorisi (KG VAR, yalnız değerlendirilemedi) yok', () => {
    expect(all).toContain('1/1')
    expect(all).toContain('0/1')
    expect(all).toContain('%71')
    expect(all).not.toContain('%100')
    expect(all).not.toContain('%0')
    expect(all).not.toContain('KG VAR')
  })

  it('"öneri" ya da garanti vaadi dili yok', () => {
    const joined = all.join(' ').toLocaleLowerCase('tr')
    expect(joined).not.toContain('öneri')
    expect(joined).not.toContain('tuttu')
    expect(joined).not.toMatch(/garantili|kesin kazanç|kazandır/)
  })

  it('daha eski bir gün "GÜNÜN SONUÇLARI" başlığıyla çizilir', () => {
    expect(draw({ ...data, isYesterday: false }).texts.map((t) => t.text)).toContain(YESTERDAY_TEXT.title.other)
  })

  it('tüm metinler Instagram arayüz alanlarının dışında (üst 250, alt 340, sağ 120 px)', () => {
    for (const many of [data, dataOf(ALL.flatMap((id) => picks(3, 'won', id)))]) {
      for (const t of draw(many).texts) {
        const left = t.align === 'right' ? t.x - t.width : t.align === 'center' ? t.x - t.width / 2 : t.x
        const right = left + t.width
        expect(left, t.text).toBeGreaterThanOrEqual(YESTERDAY_SAFE_AREA.left)
        expect(right, t.text).toBeLessThanOrEqual(YESTERDAY_SAFE_AREA.right)
        expect(t.y, t.text).toBeGreaterThanOrEqual(YESTERDAY_SAFE_AREA.top)
        expect(t.y, t.text).toBeLessThanOrEqual(YESTERDAY_SAFE_AREA.bottom)
      }
    }
    expect(YESTERDAY_SAFE_AREA.bottom).toBe(STORY.height - 340)
  })
})
