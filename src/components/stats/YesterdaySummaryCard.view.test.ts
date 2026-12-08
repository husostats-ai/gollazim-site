import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CategoryId } from '../../config/categories'
import type { Pick, PickOutcome } from '../../types'
import YesterdaySummaryCard, { STORY_BUTTON_LABEL, YESTERDAY_NOTE } from './YesterdaySummaryCard'

// "Dünün özeti" görünümü: kategori satırlarında "az veri" rozeti yok, bölümde tek bir not var.
// n < 20 kuralı ve hesap değişmez (yesterdaySummaryCard.test.ts); rozet diğer tablolarda durur.

const TODAY = '2026-12-02'
const DAY = '2026-12-01'
let n = 0
const pick = (outcome: PickOutcome, categoryId: CategoryId): Pick => ({ id: `p${++n}`, matchId: `m${n}`, categoryId, date: DAY, percent: 80, threshold: 75, outcome, frozenAt: `${DAY}T21:00:00Z` })
const many = (count: number, outcome: PickOutcome, categoryId: CategoryId) => Array.from({ length: count }, () => pick(outcome, categoryId))
const render = (picks: Pick[]) => renderToStaticMarkup(createElement(YesterdaySummaryCard, { picks, verdicts: [], shared: [], legacyMatches: [], today: TODAY }))
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const part = (markup: string, id: string) => markup.slice(markup.indexOf(`data-testid="${id}"`))

describe('Dünün özeti: az veri rozeti yerine tek not', () => {
  // over25: n = 7 (< 20), btts: n = 3 (< 20)
  const markup = render([...many(5, 'won', 'over25'), ...many(2, 'lost', 'over25'), ...many(2, 'won', 'btts'), ...many(1, 'lost', 'btts')])

  it('kategori satırlarında "⚠ az veri" yok; oranlar aynen yazılır', () => {
    const table = text(part(markup, 'yesterday-categories'))
    expect(table).not.toContain('az veri')
    expect(table).toContain('2.5 ÜST 5 2 %71,4')
    expect(table).toContain('KG VAR 2 1 %66,7')
  })

  it('Tümü / Paylaşılan seçicisinin altında tek, soluk not', () => {
    expect(YESTERDAY_NOTE).toBe('Günlük sonuç özeti. Tek günün oranları kesin başarıyı göstermez.')
    expect(markup.split('data-testid="yesterday-note"')).toHaveLength(2)
    expect(markup).toMatch(/<p class="[^"]*text-muted[^"]*" data-testid="yesterday-note">Günlük sonuç özeti\. Tek günün oranları kesin başarıyı göstermez\.<\/p>/)
    expect(markup.indexOf('Paylaşılan')).toBeLessThan(markup.indexOf('yesterday-note'))
    expect(markup.indexOf('yesterday-note')).toBeLessThan(markup.indexOf('yesterday-overall-rate'))
  })

  it('boş günde de not görünür', () => {
    const empty = render([])
    expect(empty).toContain('data-testid="yesterday-empty"')
    expect(text(part(empty, 'yesterday-note'))).toContain(YESTERDAY_NOTE)
  })
})

describe('Dünün özeti: Instagram Story görseli düğmesi', () => {
  it('sonuçlanmış kaydı olan günde düğme var; etiket ve ölçü bilgisi yazılı', () => {
    const markup = render([...many(2, 'won', 'over25'), ...many(1, 'lost', 'btts')])
    expect(STORY_BUTTON_LABEL).toBe('Instagram Story görseli indir')
    expect(markup).toMatch(/<button[^>]*data-testid="yesterday-story"[^>]*>Instagram Story görseli indir<\/button>/)
    expect(text(part(markup, 'yesterday-story'))).toContain('1080 × 1920 PNG · seçili gün ve Tümü')
  })

  it('düğme Tümü / Paylaşılan seçicisinin altında, tablodan önce', () => {
    const markup = render(many(2, 'won', 'over25'))
    expect(markup.indexOf('yesterday-note')).toBeLessThan(markup.indexOf('yesterday-story'))
    expect(markup.indexOf('yesterday-story')).toBeLessThan(markup.indexOf('yesterday-overall-rate'))
  })

  it('boş günde ve yalnız değerlendirilemedi / bekliyor kaydı olan günde düğme yok', () => {
    expect(render([])).not.toContain('data-testid="yesterday-story"')
    expect(render([...many(2, 'void', 'over25'), ...many(1, 'pending', 'btts')])).not.toContain('data-testid="yesterday-story"')
  })
})
