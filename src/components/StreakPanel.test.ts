import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CategoryId } from '../config/categories'
import { buildStreak, stepScore, type StreakView } from '../services/streak/streak'
import { factsFrom } from '../services/streak/streakFacts'
import type { MatchResult, MatchStatus, StreakStep } from '../types'

// Admin "Seri takibi" paneli: tuttu / tutmadı rozetinin yanında maçın skoru, kartlardaki biçimle
// ("İY 1-0 · MS 3-1"). Skor kartların kullandığı maç sonucu kaydından okunur; seri hesabı değişmez.

const state: { streak: StreakView | null } = { streak: null }
vi.mock('../state/AppContext', () => ({
  useApp: () => ({
    streak: state.streak,
    takeBackFromStreak: async () => null,
    removePendingFromStreak: async () => null,
    withdrawFromStreak: async () => null,
    undoStreakRemoval: async () => null,
    closeActiveStreak: async () => null,
    undoActiveStreakClose: async () => null,
  }),
}))
const { default: StreakPanel } = await import('./StreakPanel')

const DAY = '2026-10-08'
const idOf = (home: string) => `${DAY}|${home}|Rakip`
const record = (home: string, seq: number, categoryId: CategoryId = 'over25'): StreakStep => ({
  id: `${idOf(home)}|${categoryId}`,
  matchId: idOf(home),
  categoryId,
  seq,
  addedAt: '2026-10-08T10:00:00.000Z',
  date: DAY,
  home,
  away: 'Rakip',
  time: '20:00',
})
const result = (home: string, ht: [number, number] | null, ft: [number, number] | null, status: MatchStatus = 'completed'): MatchResult => ({
  matchId: idOf(home),
  status,
  htHome: ht?.[0] ?? null,
  htAway: ht?.[1] ?? null,
  ftHome: ft?.[0] ?? null,
  ftAway: ft?.[1] ?? null,
  cornersHome: null,
  cornersAway: null,
  cardsHome: null,
  cardsAway: null,
  updatedAt: '2026-10-08T21:00:00.000Z',
})

const view = (steps: StreakStep[], results: MatchResult[]) => buildStreak(steps, factsFrom({ matches: steps.map((s) => ({ id: s.matchId })), results, picks: [] }))
const render = (v: StreakView) => {
  state.streak = v
  return renderToStaticMarkup(createElement(StreakPanel))
}
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
/** Satırın (li) metni: data-testid="streak-row" ile başlayan parçalar */
const rows = (markup: string) => markup.split('data-testid="streak-row"').slice(1).map((chunk) => ({ state: /data-state="([a-z]+)"/.exec(chunk)![1], text: text(`<x ${chunk.split('</li>')[0]}`) }))

describe('Seri takibi paneli: sonuç rozetinin yanında skor', () => {
  // Tam skor (tuttu), yalnız MS (tuttu), yalnız İY (İY 0.5 ÜST, tuttu), skor yok (bekliyor),
  // ertelenen maç (bekliyor), tutmadı (seriyi bitirir, geçmiş seride).
  const steps = [record('Tam', 1), record('YalnızMS', 2), record('YalnızİY', 3, 'ht05'), record('Kayıp', 4), record('Yeni', 5), record('Ertelenen', 6)]
  const results = [
    result('Tam', [1, 0], [3, 1]),
    result('YalnızMS', null, [2, 1]),
    result('YalnızİY', [1, 0], null),
    result('Kayıp', [0, 0], [1, 0]),
    result('Ertelenen', [0, 0], [3, 0], 'postponed'),
  ]
  const v = view(steps, results)
  const markup = render(v)
  const all = rows(markup)
  const rowOf = (home: string) => all.find((r) => r.text.includes(`${home} – Rakip`))!

  it('tam skor: "Tuttu · İY 1-0 · MS 3-1"', () => {
    expect(rowOf('Tam')).toMatchObject({ state: 'won' })
    expect(rowOf('Tam').text).toContain('Tuttu · İY 1-0 · MS 3-1')
  })

  it('kısmi skor: yalnızca girilen bölüm yazılır', () => {
    expect(rowOf('YalnızMS').text).toContain('Tuttu · MS 2-1')
    expect(rowOf('YalnızMS').text).not.toContain('İY')
    expect(rowOf('YalnızİY').text).toContain('Tuttu · İY 1-0')
    expect(rowOf('YalnızİY').text).not.toMatch(/MS \d/)
  })

  it('tutmadı adımında da skor var (geçmiş serinin adımları)', () => {
    expect(rowOf('Kayıp')).toMatchObject({ state: 'lost' })
    expect(rowOf('Kayıp').text).toContain('Tutmadı · İY 0-0 · MS 1-0')
  })

  it('bekleyen ve ertelenen adımda skor yok (ertelenen maçta skor girilmiş olsa da)', () => {
    for (const home of ['Yeni', 'Ertelenen']) {
      expect(rowOf(home).state).toBe('pending')
      expect(rowOf(home).text).not.toMatch(/(İY|MS) \d/)
    }
    expect(markup.match(/data-testid="streak-score"/g)).toHaveLength(4)
  })

  it('skor girilmemiş tutan adım yoktur; seri sayımı skor satırından etkilenmez', () => {
    expect(v.totals).toEqual({ longest: 3, current: 0, count: 1, mean: 3, won: 3, lost: 1, lowSample: true })
    expect(v.current?.steps.map((s) => s.state)).toEqual(['pending', 'pending'])
  })

  it('stepScore: yalnızca tuttu / tutmadı adımında, kartlardaki formatScore ile aynı', () => {
    expect(stepScore({ state: 'won', result: results[0] })).toBe('İY 1-0 · MS 3-1')
    expect(stepScore({ state: 'lost', result: results[3] })).toBe('İY 0-0 · MS 1-0')
    expect(stepScore({ state: 'won', result: result('X', null, null) })).toBeNull()
    expect(stepScore({ state: 'won' })).toBeNull()
    for (const s of ['pending', 'unplayed', 'void', 'withdrawn'] as const) expect(stepScore({ state: s, result: results[0] })).toBeNull()
  })

  it('dar ekran: skor tek parça (satır içinde bölünmez), rozetle aynı esnek kutuda', () => {
    expect(markup).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*" data-testid="streak-score">· İY 1-0 · MS 3-1<\/span>/)
    const box = markup.slice(markup.lastIndexOf('flex shrink-0 flex-wrap', markup.indexOf('data-testid="streak-score"')), markup.indexOf('data-testid="streak-score"'))
    expect(box).toContain('data-testid="streak-state"')
  })
})
