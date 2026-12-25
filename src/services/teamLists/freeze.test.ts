import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { MatchResult, Pick } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { buildPicksForResult } from '../results/freeze'
import { frozenTeamNotes } from './freeze'
import { teamListId, type RateRow, type ShotsRow, type TeamList, type TeamListType } from './types'

const PL = 'England · Premier League'
const DAY = '2026-12-06'
const NOW = '2026-12-06T20:00:00.000Z'
const BEFORE = '2026-12-06T09:00:00.000Z' // maç 17:00 TSİ = 14:00 UTC
const AFTER = '2026-12-06T16:00:00.000Z'

const rate = (team: string, hits: number, played = 13): RateRow => ({ team, played, hits, percent: Math.round((hits / played) * 100) })
const shots = (team: string): ShotsRow => ({ team, played: 13, shots: 182, goals: 24 })
const list = (type: TeamListType, rows: (RateRow | ShotsRow)[], pastedAt = BEFORE): TeamList =>
  ({ id: teamListId(type, PL, pastedAt), type, league: PL, source: 'kaynak', pastedAt, skipped: [], rows }) as TeamList

// 2.5 ÜST %80, KG VAR %85, İY 0.5 ÜST %90: önerilir; korner 8.5 %90 (kapsam dışı kategori)
const match = makeMatch({ over25Pct: 80, bttsPct: 85, ht05Pct: 90, corners85Pct: 90 }, { date: DAY, time: '17:00', league: PL, home: 'Ravenport', away: 'Quillford' })
// Ev: kalesini kapatma 7/13 (%54, çelişki); Dep: 2.5 ÜST 9/13 (%69, aynı yönde), Ev: 2.5 ÜST 6/13 (%46, eşik altı)
const LISTS = [
  list('cleanSheet', [rate('Ravenport FC', 7), rate('Quillford FC', 2)]),
  list('over25', [rate('Ravenport FC', 6), rate('Quillford FC', 9)]),
  list('shots', [shots('Ravenport')]),
  list('cleanSheet', [rate('Ravenport FC', 2), rate('Quillford FC', 2)], AFTER),
]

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
  it('2.5 ÜST: maçtan önceki listeler (ham değerler eşik altı dahil), notlar ve çelişki işareti', () => {
    const over = byCat(freeze(LISTS), 'over25')
    expect(over.teamListsAtFreeze).toEqual([
      { type: 'cleanSheet', pastedAt: BEFORE, home: { played: 13, hits: 7, percent: 54 }, away: { played: 13, hits: 2, percent: 15 } },
      { type: 'over25', pastedAt: BEFORE, home: { played: 13, hits: 6, percent: 46 }, away: { played: 13, hits: 9, percent: 69 } },
      { type: 'shots', pastedAt: BEFORE, home: { played: 13, shots: 182 } },
    ])
    expect(over.teamNotesAtFreeze).toEqual([
      { rule: 'cleanSheetHigh', side: 'home', team: 'Ravenport FC', played: 13, hits: 7, percent: 54, listPastedAt: BEFORE, signal: 'conflict' },
      { rule: 'overHigh', side: 'away', team: 'Quillford FC', played: 13, hits: 9, percent: 69, listPastedAt: BEFORE, signal: 'support' },
      { rule: 'shots', side: 'home', team: 'Ravenport', played: 13, shots: 182, listPastedAt: BEFORE, signal: 'neutral' },
    ])
    expect(over.teamNoteConflict).toBe(true)
  })

  it('KG VAR: yalnızca kalesini kapatma çelişkisi ve şut', () => {
    expect(byCat(freeze(LISTS), 'btts').teamNotesAtFreeze!.map((n) => [n.rule, n.signal])).toEqual([
      ['cleanSheetHigh', 'conflict'],
      ['shots', 'neutral'],
    ])
  })

  it('İY 0.5 ÜST: aynı bilgiler nötr, çelişki yok', () => {
    const ht = byCat(freeze(LISTS), 'ht05')
    expect(ht.teamNotesAtFreeze!.every((n) => n.signal === 'neutral')).toBe(true)
    expect(ht.teamNoteConflict).toBe(false)
  })

  it('maçtan SONRA yapıştırılan liste kullanılmaz (7/13 korunur, sonraki 2/13 değil)', () => {
    expect(byCat(freeze(LISTS), 'btts').teamListsAtFreeze![0].home).toEqual({ played: 13, hits: 7, percent: 54 })
  })

  it('kapsam dışı kategoride alan yok', () => {
    const corners = freeze(LISTS).find((p) => !['over25', 'btts', 'over25btts', 'ht05'].includes(p.categoryId))!
    expect(corners).toBeDefined()
    for (const key of ['teamListsAtFreeze', 'teamNotesAtFreeze', 'teamNoteConflict']) expect(key in corners, key).toBe(false)
  })

  it('eşik altı ya da takım listede yok: kapsam yazılır, notlar boş, çelişki yok', () => {
    const below = byCat(freeze([list('cleanSheet', [rate('Ravenport FC', 5)])]), 'over25')
    expect(below).toMatchObject({ teamListsAtFreeze: [{ type: 'cleanSheet', pastedAt: BEFORE, home: { played: 13, hits: 5, percent: 38 } }], teamNotesAtFreeze: [], teamNoteConflict: false })
    const absent = byCat(freeze([list('cleanSheet', [rate('Thornmouth FC', 9)])]), 'over25')
    expect(absent).toMatchObject({ teamListsAtFreeze: [{ type: 'cleanSheet', pastedAt: BEFORE }], teamNotesAtFreeze: [], teamNoteConflict: false })
    expect('home' in absent.teamListsAtFreeze![0]).toBe(false)
  })

  it('hiç liste yoksa, yalnızca maçtan sonra liste varsa, saat bilinmiyorsa ya da lig kapsam dışıysa alan yok', () => {
    const none = (picks: Pick[]) => picks.every((p) => !('teamListsAtFreeze' in p) && !('teamNotesAtFreeze' in p) && !('teamNoteConflict' in p))
    expect(none(freeze([]))).toBe(true)
    expect(none(freeze([list('cleanSheet', [rate('Quillford FC', 9)], AFTER)]))).toBe(true)
    expect(none(freeze(LISTS, [], { ...match, time: undefined }))).toBe(true)
    expect(none(freeze(LISTS, [], { ...match, league: 'Wales · Premier League' }))).toBe(true)
  })

  it('yüzde, eşik, yıldız ve sonuç alanlardan bağımsız; record yoksa hiç yazılmaz', () => {
    const strip = ({ teamListsAtFreeze: _a, teamNotesAtFreeze: _b, teamNoteConflict: _c, ...p }: Pick) => p
    expect(freeze(LISTS).map(strip)).toEqual(freeze([]).map(strip))
    const plain = buildPicksForResult({ match, dayMatches: [match], thresholds: defaultThresholds(), result, existing: [], now: NOW })
    for (const p of plain) expect('teamNotesAtFreeze' in p).toBe(false)
  })

  it('tekrar kaydetmede (dondurulmuş öneri varken) eski kayıt aynen korunur; yeni liste yazılmaz', () => {
    const first = freeze(LISTS)
    const again = freeze([list('over25', [rate('Ravenport FC', 2)])], first)
    expect(again.map((p) => p.teamNotesAtFreeze)).toEqual(first.map((p) => p.teamNotesAtFreeze))
  })
})
