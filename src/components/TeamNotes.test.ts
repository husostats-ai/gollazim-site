import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TeamNote } from '../services/teamLists/notes'
import TeamNotes, { SIGNAL_ICON, SIGNAL_TONE } from './TeamNotes'

const note = (over: Partial<TeamNote>): TeamNote => ({ type: 'cleanSheet', side: 'home', team: 'Arsenal', csvTeam: 'Arsenal', listPastedAt: '2026-12-05T09:00:00.000Z', signal: 'conflict', hits: 9, total: 10, percent: 90, ...over })
const render = (notes: TeamNote[]) => renderToStaticMarkup(createElement(TeamNotes, { notes }))
const visible = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const FOUR = [
  note({}),
  note({ type: 'over25', side: 'away', team: 'Chelsea', signal: 'support', hits: 8, percent: 80 }),
  note({ type: 'under25', side: 'away', team: 'Chelsea', signal: 'conflict', hits: 7, percent: 70 }),
  note({ type: 'shotsOnTarget', signal: 'neutral', hits: undefined, total: undefined, percent: undefined, perGame: 5.2, played: 14, stale: true }),
]

describe('Takım notları alanı', () => {
  it('not yoksa hiçbir şey çizilmez', () => {
    expect(render([])).toBe('')
  })

  it('başlık ve sabit ibare; en çok 3 satır, kalanı "+N not daha"', () => {
    const html = render(FOUR)
    const text = visible(html)
    expect(text).toContain('Takım notları · bilgi notu, tahmin değildir')
    expect(html.match(/data-testid="team-note"/g)).toHaveLength(3)
    expect(text).toContain('+1 not daha')
    expect(html).toContain('aria-expanded="false"')
    expect(text).not.toContain('Kaleyi bulan şut')
  })

  it('çelişki: amber + simge + "Çelişki:" metni; renk tek başına değil', () => {
    const html = render([FOUR[0]])
    expect(SIGNAL_TONE.conflict).toContain('text-warn')
    expect(visible(html)).toBe('Takım notları · bilgi notu, tahmin değildir ⚠ Çelişki: Ev Arsenal · Kalesini gole kapattığı maç: 9/10 · %90')
    expect(html).toContain('aria-hidden="true">⚠')
    expect(html).toContain('aria-label="Çelişki: Ev Arsenal · Kalesini gole kapattığı maç: 9/10 · %90"')
  })

  it('aynı yönde: nötr mavi-gri, yeşil yok; nötr satırda simge ve önek yok', () => {
    expect(visible(render([FOUR[1]]))).toContain('ⓘ Aynı yönde: Dep Chelsea · 2.5 ÜST biten maç: 8/10 · %80')
    expect(Object.values(SIGNAL_TONE).join(' ')).not.toMatch(/win|green|emerald|brand/)
    expect(SIGNAL_ICON.neutral).toBe('')
    expect(visible(render([FOUR[3]]))).toContain('Ev Arsenal · Kaleyi bulan şut: maç başı 5,2 · 14 maç · güncel olmayabilir')
  })

  it('satırlar kırılabilir (dar ekranda taşmaz)', () => {
    expect(render(FOUR).match(/break-words/g)).toHaveLength(3)
  })
})
