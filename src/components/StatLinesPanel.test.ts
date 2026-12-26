import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { MAX_LINES_PER_DAY, type StatLineInput } from '../services/statLines/statLines'

// ÖNE ÇIKAN VERİLER sekmesi: varsayılan tüm satırlar, isteğe bağlı ilk 12 görünümü. Tıklama akışı tarayıcıda: npm run one-cikan:e2e.

const DATE = '2026-12-26'
const state = vi.hoisted(() => ({ count: 0 }))
/** Her maç tam 2 satır üretir (H2H: hepsi 2.5 ÜST, hepsinde iki takım da gol attı) */
const matchOf = (i: number): StatLineInput['match'] => ({
  id: `M${i}`,
  date: DATE,
  time: `${10 + i}:00`,
  league: 'Deneme Ligi',
  home: `Ev ${i}`,
  away: `Dep ${i}`,
  teamExtras: { h2h: { matches: 3, homeWins: 1, draws: 1, awayWins: 1, goals: 12, over25: 3, btts: 3, first: '2023-01-01T00:00:00.000Z', last: '2025-01-01T00:00:00.000Z' } } as StatLineInput['match']['teamExtras'],
})
vi.mock('../state/AppContext', () => ({
  useApp: () => ({ matches: Array.from({ length: state.count }, (_, i) => matchOf(i)).reverse(), selectedDate: DATE, leagueSnapshots: [], teamAliases: [], teamLists: [], teamListAliases: [] }),
}))

const { default: StatLinesPanel, ViewToggle } = await import('./StatLinesPanel')
const count = (html: string, id: string) => html.split(`data-testid="${id}"`).length - 1
const plain = (html: string) => html.replace(/&#x27;/g, "'").replace(/<[^>]+>/g, ' ')
const panel = (matches: number) => {
  state.count = matches
  return renderToStaticMarkup(createElement(StatLinesPanel))
}

describe('ÖNE ÇIKAN VERİLER: varsayılan tüm satırlar, isteğe bağlı ilk 12', () => {
  it('varsayılan görünüm günün bütün satırları; sınır uyarısı yok, kısaltma düğmesi var', () => {
    const html = panel(9)
    for (const id of ['stat-lines-line', 'stat-lines-select', 'stat-lines-copy-line']) expect(count(html, id), id).toBe(18)
    expect(count(html, 'stat-lines-match')).toBe(9)
    expect(plain(html)).toContain('18 satır · 9 maç')
    expect(count(html, 'stat-lines-limit')).toBe(0)
    expect(plain(html)).toContain(`İlk ${MAX_LINES_PER_DAY} satırı göster`)
    expect(plain(html)).not.toMatch(/Bugünkü sınır|Ekranda ilk 12|Tümünü göster|varsayılan görünümde/)
  })

  it('tam 12 satırda geçiş düğmesi ve uyarı yok', () => {
    const html = panel(6)
    expect(count(html, 'stat-lines-line')).toBe(12)
    expect(count(html, 'stat-lines-limit')).toBe(0)
    expect(count(html, 'stat-lines-show-all')).toBe(0)
  })

  it('kısa görünümde uyarı ve "Tümünü göster (190)"; tümünde yalnızca "İlk 12 satırı göster"', () => {
    const toggle = (showAll: boolean) => plain(renderToStaticMarkup(createElement(ViewToggle, { total: 190, showAll, onToggle: () => undefined }))).replace(/\s+/g, ' ').trim()
    expect(toggle(false)).toBe('Ekranda ilk 12 satır görünüyor. Üyeye giden satırlar bundan bağımsız: listelenen maçların tüm satırları gider. Tümünü göster (190)')
    expect(toggle(true)).toBe('İlk 12 satırı göster')
  })

  it('satır ve maç yoksa geçiş yok, boş gün metni var', () => {
    const html = panel(0)
    expect(count(html, 'stat-lines-show-all')).toBe(0)
    expect(count(html, 'stat-lines-empty')).toBe(1)
  })
})
