import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TeamNote } from '../services/teamLists/notes'
import TeamNotes, { SIGNAL_ICON, SIGNAL_TONE } from './TeamNotes'

const note = (over: Partial<TeamNote>): TeamNote => ({ rule: 'cleanSheetHigh', side: 'home', team: 'Ravenport FC', csvTeam: 'Ravenport', played: 13, hits: 7, percent: 54, listPastedAt: '2026-12-05T09:00:00.000Z', signal: 'conflict', ...over })
const render = (notes: TeamNote[]) => renderToStaticMarkup(createElement(TeamNotes, { notes }))
const visible = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const FOUR = [
  note({}),
  note({ rule: 'overLow', side: 'away', team: 'Quillford FC', csvTeam: 'Quillford', hits: 4, percent: 31 }),
  note({ rule: 'overHigh', side: 'home', signal: 'support', hits: 9, percent: 69 }),
  note({ rule: 'shots', signal: 'neutral', hits: undefined, percent: undefined, shots: 182, stale: true }),
]

describe('Takım notları alanı', () => {
  it('not yoksa hiçbir şey çizilmez', () => {
    expect(render([])).toBe('')
  })

  it('en çok 3 satır, kalanı "+N not daha"; her notun altında sabit ibare', () => {
    const html = render(FOUR)
    expect(html.match(/data-testid="team-note"/g)).toHaveLength(3)
    expect(html.match(/bilgi notu, tahmin değildir<\/p>/g)).toHaveLength(3)
    expect(visible(html)).toContain('+1 not daha')
    expect(html).toContain('aria-expanded="false"')
    expect(visible(html)).not.toContain('Maç başı şut')
  })

  it('çelişki: amber + simge + "Çelişki:" metni; ham sayı önce, yüzde parantezde', () => {
    const html = render([FOUR[0]])
    expect(SIGNAL_TONE.conflict).toContain('text-warn')
    expect(visible(html)).toBe('Takım notları ⚠ Çelişki: Ev Ravenport · Kalesini gole kapattığı maç: 7/13 (%54) bilgi notu, tahmin değildir')
    expect(html).toContain('aria-hidden="true">⚠')
    expect(html).toContain('aria-label="Çelişki: Ev Ravenport · Kalesini gole kapattığı maç: 7/13 (%54) · bilgi notu, tahmin değildir"')
    expect(visible(render([FOUR[1]]))).toContain('2.5 ALT biten maç: 9/13 (%69)')
  })

  it('aynı yönde: nötr mavi-gri, yeşil yok; nötr satırda simge ve önek yok', () => {
    expect(visible(render([FOUR[2]]))).toContain('ⓘ Aynı yönde: Ev Ravenport · 2.5 ÜST biten maç: 9/13 (%69)')
    expect(Object.values(SIGNAL_TONE).join(' ')).not.toMatch(/win|green|emerald|brand/)
    expect(SIGNAL_ICON.neutral).toBe('')
    expect(visible(render([FOUR[3]]))).toBe('Takım notları Ev Ravenport · Maç başı şut: 14,0 (13 maç) · güncel olmayabilir bilgi notu, tahmin değildir')
  })

  it('takım adı listedeki yazım değil, maçtaki (CSV) yazımdır', () => {
    const html = render([note({ team: 'FC Bayern München', csvTeam: 'Bayern München' }), note({ rule: 'shots', signal: 'neutral', team: 'Bayern Munchen', csvTeam: 'Bayern München', hits: undefined, percent: undefined, shots: 150 })])
    expect(visible(html)).toContain('Ev Bayern München · Kalesini')
    expect(visible(html)).toContain('Ev Bayern München · Maç başı şut')
    expect(html).not.toMatch(/Munchen|FC Bayern/)
  })

  it('satırlar kırılabilir (dar ekranda taşmaz)', () => {
    expect(render(FOUR).match(/break-words/g)).toHaveLength(3)
  })
})
