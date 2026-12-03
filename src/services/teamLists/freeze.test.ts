import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { MatchResult, Pick } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { buildPicksForResult } from '../results/freeze'
import { frozenTeamNotes } from './freeze'
import { teamListId, type RatioRow, type ShotsRow, type TeamList, type TeamListType } from './types'

const PL = 'England · Premier League'
const DAY = '2026-12-06'
const NOW = '2026-12-06T20:00:00.000Z'
const BEFORE = '2026-12-06T09:00:00.000Z' // maç 17:00 TSİ = 14:00 UTC
const AFTER = '2026-12-06T16:00:00.000Z'

const ratio = (team: string, hits = 9): RatioRow => ({ team, hits, total: 10, percent: hits * 10, nextMatch: DAY, nextMatchRaw: '6/12' })
const shots = (team: string): ShotsRow => ({ team, played: 14, shots: 73, goals: 28 })
const list = (type: TeamListType, rows: (RatioRow | ShotsRow)[], pastedAt = BEFORE): TeamList =>
  ({ id: teamListId(type, PL, pastedAt), type, league: PL, source: 'kaynak', pastedAt, skipped: [], rows }) as TeamList

// 2.5 ÜST %80 ve KG VAR %85: ikisi de önerilir; korner 8.5 %90 (kapsam dışı kategori)
const match = makeMatch({ over25Pct: 80, bttsPct: 85, corners85Pct: 90 }, { date: DAY, time: '17:00', league: PL, home: 'Arsenal', away: 'Chelsea' })
const day = [match]
const LISTS = [list('cleanSheet', [ratio('Chelsea', 8)]), list('over25', [ratio('Arsenal', 9)]), list('shotsOnTarget', [shots('Arsenal')]), list('cleanSheet', [ratio('Chelsea', 3)], AFTER)]

const result: MatchResult = { matchId: match.id, status: 'completed', htHome: 1, htAway: 0, ftHome: 2, ftAway: 1, cornersHome: 6, cornersAway: 4, cardsHome: 1, cardsAway: 2, updatedAt: NOW }
const freeze = (lists: TeamList[], existing: Pick[] = [], m = match) =>
  buildPicksForResult({
    match: m,
    dayMatches: [m],
    thresholds: defaultThresholds(),
    result: { ...result, matchId: m.id },
    existing,
    now: NOW,
    record: { appCommit: 'abc1234', statsUploadedAt: null, teamLists: (c) => frozenTeamNotes(c, m, [m], lists, [], new Date(NOW)) },
  })
const byCat = (picks: Pick[], c: string) => picks.find((p) => p.categoryId === c)!

describe('dondurma: takım notlarının ham kaydı', () => {
  it('2.5 ÜST: maçtan önceki listeler, notlar ve çelişki işareti', () => {
    const over = byCat(freeze(LISTS), 'over25')
    expect(over.teamListsAtFreeze).toEqual([
      { type: 'cleanSheet', pastedAt: BEFORE },
      { type: 'over25', pastedAt: BEFORE },
      { type: 'shotsOnTarget', pastedAt: BEFORE },
    ])
    expect(over.teamNotesAtFreeze).toEqual([
      { type: 'cleanSheet', side: 'away', team: 'Chelsea', listPastedAt: BEFORE, signal: 'conflict', hits: 8, total: 10, percent: 80 },
      { type: 'over25', side: 'home', team: 'Arsenal', listPastedAt: BEFORE, signal: 'support', hits: 9, total: 10, percent: 90 },
      { type: 'shotsOnTarget', side: 'home', team: 'Arsenal', listPastedAt: BEFORE, signal: 'neutral', perGame: 5.2, played: 14 },
    ])
    expect(over.teamNoteConflict).toBe(true)
  })

  it('maçtan SONRA yapıştırılan liste kullanılmaz (3/10 değil 8/10)', () => {
    const notes = byCat(freeze(LISTS), 'btts').teamNotesAtFreeze!
    expect(notes.find((n) => n.type === 'cleanSheet')!.hits).toBe(8)
  })

  it('kapsam dışı kategoride alan yok', () => {
    const corners = freeze(LISTS).find((p) => !['over25', 'btts', 'over25btts', 'ht05'].includes(p.categoryId))!
    expect(corners).toBeDefined()
    for (const key of ['teamListsAtFreeze', 'teamNotesAtFreeze', 'teamNoteConflict']) expect(key in corners, key).toBe(false)
  })

  it('liste var ama takım yok: kapsam yazılır, notlar boş, çelişki yok', () => {
    const over = byCat(freeze([list('cleanSheet', [ratio('Liverpool')])]), 'over25')
    expect(over).toMatchObject({ teamListsAtFreeze: [{ type: 'cleanSheet', pastedAt: BEFORE }], teamNotesAtFreeze: [], teamNoteConflict: false })
  })

  it('hiç liste yoksa, yalnızca maçtan sonra liste varsa, saat bilinmiyorsa ya da lig kapsam dışıysa alan yok', () => {
    const none = (picks: Pick[]) => picks.every((p) => !('teamListsAtFreeze' in p) && !('teamNotesAtFreeze' in p) && !('teamNoteConflict' in p))
    expect(none(freeze([]))).toBe(true)
    expect(none(freeze([list('cleanSheet', [ratio('Chelsea')], AFTER)]))).toBe(true)
    expect(none(freeze(LISTS, [], { ...match, time: undefined }))).toBe(true)
    expect(none(freeze(LISTS, [], { ...match, league: 'Wales · Premier League' }))).toBe(true)
  })

  it('yüzde, eşik, yıldız ve sonuç alanlardan bağımsız; record yoksa hiç yazılmaz', () => {
    const strip = ({ teamListsAtFreeze: _a, teamNotesAtFreeze: _b, teamNoteConflict: _c, ...p }: Pick) => p
    const withLists = freeze(LISTS).map(strip)
    const without = freeze([]).map(strip)
    expect(withLists).toEqual(without)
    const plain = buildPicksForResult({ match, dayMatches: day, thresholds: defaultThresholds(), result, existing: [], now: NOW })
    for (const p of plain) expect('teamNotesAtFreeze' in p).toBe(false)
  })

  it('tekrar kaydetmede (dondurulmuş öneri varken) eski kayıt aynen korunur; yeni liste yazılmaz', () => {
    const first = freeze(LISTS)
    const again = freeze([list('under25', [ratio('Arsenal')])], first)
    expect(again.map((p) => p.teamNotesAtFreeze)).toEqual(first.map((p) => p.teamNotesAtFreeze))
  })
})
