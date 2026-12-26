import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { MAX_LINES_PER_DAY, type StatLineInput } from '../services/statLines/statLines'

// ÖNE ÇIKAN VERİLER sekmesi: günlük sınır uyarısının yanındaki düğme. Tıklama akışı tarayıcıda: npm run one-cikan:e2e.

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

const { default: StatLinesPanel, LimitNotice } = await import('./StatLinesPanel')
const count = (html: string, id: string) => html.split(`data-testid="${id}"`).length - 1
const plain = (html: string) => html.replace(/&#x27;/g, "'").replace(/<[^>]+>/g, ' ')
const panel = (matches: number) => {
  state.count = matches
  return renderToStaticMarkup(createElement(StatLinesPanel))
}

describe('ÖNE ÇIKAN VERİLER: günlük sınır ve "Tümünü göster"', () => {
  it('sınır aşılınca varsayılan görünüm 12 satır; uyarının yanında toplamı yazan düğme', () => {
    const html = panel(9)
    expect(count(html, 'stat-lines-line')).toBe(MAX_LINES_PER_DAY)
    expect(count(html, 'stat-lines-select')).toBe(MAX_LINES_PER_DAY)
    expect(count(html, 'stat-lines-copy-line')).toBe(MAX_LINES_PER_DAY)
    expect(plain(html)).toContain('Bugünkü sınır: 18 satırın ilk 12 satırı')
    expect(plain(html)).toContain('Tümünü göster (18)')
  })

  it('sınır aşılmayınca (tam 12 satır) uyarı ve düğme yok', () => {
    const html = panel(6)
    expect(count(html, 'stat-lines-line')).toBe(12)
    expect(count(html, 'stat-lines-limit')).toBe(0)
    expect(count(html, 'stat-lines-show-all')).toBe(0)
  })

  it('düğme iki yönlü: "Tümünü göster (190)" ve "İlk 12\'ye dön"', () => {
    const notice = (showAll: boolean, shown: number) => plain(renderToStaticMarkup(createElement(LimitNotice, { shown, total: 190, showAll, onToggle: () => undefined })))
    expect(notice(false, 12)).toContain('190 satırın ilk 12 satırı')
    expect(notice(false, 12)).toContain('Tümünü göster (190)')
    expect(notice(true, 190)).toContain('Günün 190 satırının tümü gösteriliyor')
    expect(notice(true, 190)).toContain("İlk 12'ye dön")
    expect(notice(true, 190)).not.toContain('Bugünkü sınır')
  })
})
