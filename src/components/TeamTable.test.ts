import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { makeMatch } from '../services/analysis/testUtils'
import type { MatchTeamNotes, TeamNote } from '../services/teamLists/notes'
import type { TeamList } from '../services/teamLists/types'
import TeamTable, { teamTableRows } from './TeamTable'

// Uydurma değerler.
const match = makeMatch({}, {
  home: 'Ev FC',
  away: 'Dep FC',
  teamExtras: { at: 'x', home: { first30: { scored: { goals: 7, total: 25, percent: 28 } }, scorers: [{ name: 'Golcü', goals: 5, apps: 15, lastMatch: null }] }, away: {} },
})
const list = (type: TeamList['type']) => ({ type, pastedAt: '2026-12-01T00:00:00.000Z' }) as unknown as TeamList
const listing = (notes: TeamNote[]): MatchTeamNotes => ({
  listing: {
    lists: [],
    listed: [
      { side: 'home', csvTeam: 'Ev FC', list: list('over25'), row: { team: 'Ev FC', played: 14, hits: 9, percent: 64 } },
      { side: 'away', csvTeam: 'Dep FC', list: list('cleanSheet'), row: { team: 'Dep FC', played: 14, hits: 8, percent: 57 } },
    ] as unknown as MatchTeamNotes['listing']['listed'],
  },
  notes,
})
const forms = { home: { last5: 'WWDLW', goalsFor: 30, goalsAgainst: 12, cs: 40, blocked: null }, away: null }
const standings = { home: { text: 'Ligde 3. sıra · 14 maç · Kaynak: API, maç öncesi', rank: 3, played: 14, ageDays: 0, stale: false }, away: null }
const note = (over: Partial<TeamNote>): TeamNote => ({ rule: 'overHigh', side: 'home', team: 'Ev FC', csvTeam: 'Ev FC', played: 14, hits: 9, percent: 64, listPastedAt: '2026-12-01T00:00:00.000Z', signal: 'support', ...over })
const html = (notes: TeamNote[]) => renderToStaticMarkup(createElement(TeamTable, { match, standings: standings as never, forms: forms as never, teamNotes: listing(notes), footer: 'x' }))

describe('Admin takım tablosu', () => {
  it('veri olmayan satır çizilmez; sütun başlıkları takım adları', () => {
    const rows = teamTableRows({ match, standings: standings as never, forms: forms as never, teamNotes: listing([]) }).map((r) => r.key)
    expect(rows).toEqual(['rank', 'form', 'goals', 'cs', 'over25', 'cleanSheet', 'first30For', 'scorers'])
    const h = html([])
    expect(h).toContain('>Ev FC</th>')
    expect(h).toContain('>Dep FC</th>')
    expect(h.replace(/<[^>]*>/g, '')).toContain('ÜST %64 (9/14) · ALT 5')
    expect(h).toContain('%28 (7/25 gol)')
    expect(h).toContain('Golcü 5 gol (15 maç)')
    expect(h).not.toContain('bilgi notu')
  })
  it('aynı yönde hücre mavi, çelişki amber + ⚠; ayrı kutu yok', () => {
    const h = html([note({}), note({ rule: 'cleanSheetHigh', side: 'away', signal: 'conflict', hits: 8, percent: 57 })])
    expect(h).toMatch(/data-testid="team-note" data-signal="support" data-side="home"/)
    expect(h).toMatch(/class="border-t border-line break-words rounded bg-info-soft\/40 text-white"/)
    expect(h).toMatch(/data-signal="conflict" data-side="away"/)
    expect(h).toContain('⚠')
    expect(h).not.toContain('team-notes')
  })
  it('kısa etiketler; tam metin title ve ekran okuyucu metninde', () => {
    const h = html([])
    for (const [short, full] of [['Gol (A–Y)', 'Sezon golü (attığı–yediği)'], ['Gol yemedi', 'Gol yemediği maç'], ['2.5 ÜST/ALT', '2.5 ÜST / ALT biten maç'], ['Kale kapattı', 'Kalesini kapattığı maç']]) {
      expect(h).toContain(`title="${full}"`)
      expect(h).toContain(`<span aria-hidden="true">${short}</span><span class="sr-only">${full}</span>`)
    }
  })

  it('hiç veri yoksa tablo yok', () => {
    const empty = makeMatch({}, {})
    expect(renderToStaticMarkup(createElement(TeamTable, { match: empty, standings: { home: null, away: null }, forms: { home: null, away: null }, teamNotes: { listing: { lists: [], listed: [] }, notes: [] }, footer: null }))).toBe('')
  })
})
