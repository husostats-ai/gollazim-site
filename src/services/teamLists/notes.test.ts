import { describe, expect, it } from 'vitest'
import { CATEGORIES, type CategoryId } from '../../config/categories'
import { makeMatch } from '../analysis/testUtils'
import { matchListing } from './matching'
import {
  noteLine,
  noteValueText,
  SIGNAL_PREFIX,
  signalFor,
  TEAM_LIST_LABELS,
  TEAM_NOTE_CATEGORIES,
  TEAM_NOTE_STALE_TEXT,
  TEAM_NOTES_DISCLAIMER,
  TEAM_NOTES_TITLE,
  matchTeamNotes,
  teamNotes,
} from './notes'
import { teamListId, TEAM_LIST_TYPES, type RatioRow, type ShotsRow, type TeamList, type TeamListType } from './types'

const PL = 'England · Premier League'
const DAY = '2026-12-06'
const PASTED = '2026-12-05T09:00:00.000Z'
const NOW = new Date('2026-12-06T10:00:00.000Z')

const ratio = (team: string, hits = 9, total = 10): RatioRow => ({ team, hits, total, percent: Math.round((hits / total) * 100), nextMatch: DAY, nextMatchRaw: '6/12' })
const shots = (team: string): ShotsRow => ({ team, played: 14, shots: 73, goals: 28 })
const list = (type: TeamListType, rows: (RatioRow | ShotsRow)[], pastedAt = PASTED): TeamList =>
  ({ id: teamListId(type, PL, pastedAt), type, league: PL, source: 'kaynak', pastedAt, skipped: [], rows }) as TeamList

const match = makeMatch({}, { date: DAY, time: '17:00', league: PL, home: 'Arsenal', away: 'Chelsea' })
const notesFor = (categoryId: CategoryId, lists: TeamList[], now = NOW) => teamNotes(categoryId, matchListing(match, [match], lists, []), now)

describe('işaret kuralları', () => {
  // Beklenen tablo: kategori × liste türü
  const expected: Record<string, Record<TeamListType, string>> = {
    over25: { cleanSheet: 'conflict', under25: 'conflict', over25: 'support', shotsOnTarget: 'neutral' },
    btts: { cleanSheet: 'conflict', under25: 'conflict', over25: 'neutral', shotsOnTarget: 'neutral' },
    over25btts: { cleanSheet: 'conflict', under25: 'conflict', over25: 'support', shotsOnTarget: 'neutral' },
    ht05: { cleanSheet: 'neutral', under25: 'neutral', over25: 'neutral', shotsOnTarget: 'neutral' },
  }
  it('KG VAR, 2.5 ÜST ve 2.5 ÜST & KG VAR: kalesini kapatma ya da 2.5 ALT çelişki; 2.5 ÜST listesi 2.5 ÜST ve 2.5 ÜST & KG VAR\'da aynı yönde; İY 0.5 ÜST ve şut hep nötr', () => {
    for (const [cat, row] of Object.entries(expected)) for (const type of TEAM_LIST_TYPES) expect(signalFor(cat as CategoryId, type), `${cat}/${type}`).toBe(row[type])
  })

  it('notlar yalnızca dört kartta; diğer kategorilerde hiç not yok', () => {
    expect(TEAM_NOTE_CATEGORIES).toEqual(['over25', 'btts', 'over25btts', 'ht05'])
    const lists = [list('cleanSheet', [ratio('Arsenal')])]
    for (const c of CATEGORIES) expect(notesFor(c.id, lists).length > 0, c.id).toBe(TEAM_NOTE_CATEGORIES.includes(c.id))
  })

  it('iki takım da listede: iki not; çelişki önce, ev takımı önce', () => {
    const lists = [list('over25', [ratio('Chelsea', 8)]), list('cleanSheet', [ratio('Chelsea', 7), ratio('Arsenal', 9)]), list('shotsOnTarget', [shots('Arsenal')])]
    expect(notesFor('over25', lists).map((n) => [n.signal, n.side, n.type])).toEqual([
      ['conflict', 'home', 'cleanSheet'],
      ['conflict', 'away', 'cleanSheet'],
      ['support', 'away', 'over25'],
      ['neutral', 'home', 'shotsOnTarget'],
    ])
  })
})

describe('metinler', () => {
  it('oran dili, "seri" kelimesi yok', () => {
    const [cs] = notesFor('btts', [list('cleanSheet', [ratio('Arsenal')])])
    expect(noteValueText(cs)).toBe('Kalesini gole kapattığı maç: 9/10 · %90')
    expect(noteLine(cs)).toBe('Çelişki: Ev Arsenal · Kalesini gole kapattığı maç: 9/10 · %90')
    const [ov] = notesFor('over25', [list('over25', [ratio('Chelsea', 8)])])
    expect(noteLine(ov)).toBe('Aynı yönde: Dep Chelsea · 2.5 ÜST biten maç: 8/10 · %80')
    const [ht] = notesFor('ht05', [list('under25', [ratio('Arsenal', 7)])])
    expect(noteLine(ht)).toBe('Ev Arsenal · 2.5 ALT biten maç: 7/10 · %70')
  })

  it('şut: yalnızca maç başı ortalama ve maç sayısı; ev/dep kolonu ve ham toplam yok', () => {
    const [n] = notesFor('over25', [list('shotsOnTarget', [shots('Arsenal')])])
    expect(n).toMatchObject({ perGame: 5.2, played: 14, signal: 'neutral' })
    expect(noteLine(n)).toBe('Ev Arsenal · Kaleyi bulan şut: maç başı 5,2 · 14 maç')
    expect(noteLine(n)).not.toMatch(/73|28/)
  })

  it('şut listesi 14 günden eskiyse "güncel olmayabilir" (14 gün dahil değil)', () => {
    const at = (days: number) => notesFor('ht05', [list('shotsOnTarget', [shots('Arsenal')])], new Date(Date.parse(PASTED) + days * 86_400_000))[0]
    expect(at(14).stale).toBeUndefined()
    expect(at(14.01).stale).toBe(true)
    expect(noteLine(at(15))).toBe(`Ev Arsenal · Kaleyi bulan şut: maç başı 5,2 · 14 maç · ${TEAM_NOTE_STALE_TEXT}`)
  })

  it('bahis / tavsiye dili ve "seri", "doğrulanıyor" yok', () => {
    const texts = [...Object.values(TEAM_LIST_LABELS), ...Object.values(SIGNAL_PREFIX), TEAM_NOTES_TITLE, TEAM_NOTES_DISCLAIMER, TEAM_NOTE_STALE_TEXT].join(' | ').toLocaleLowerCase('tr')
    expect(texts).not.toMatch(/seri|değerli|kaçırma|kesin|garanti|banko|kazandır|oyna|kupon|tavsiye|doğrulan|güvenli/)
    expect(TEAM_NOTES_DISCLAIMER).toBe('bilgi notu, tahmin değildir')
  })
})

describe('matchTeamNotes: kart ve dondurmanın ortak kuralı', () => {
  const before = list('cleanSheet', [ratio('Arsenal', 9)], '2026-12-06T10:00:00.000Z')
  const after = list('cleanSheet', [ratio('Arsenal', 6)], '2026-12-06T16:00:00.000Z')

  it('maçtan sonra yapıştırılan liste kullanılmaz (maç 17:00 TSİ = 14:00 UTC)', () => {
    const { notes, listing } = matchTeamNotes('btts', match, [match], [before, after], [], new Date('2026-12-06T20:00:00.000Z'))
    expect(listing.lists.map((l) => l.pastedAt)).toEqual([before.pastedAt])
    expect(notes.map((n) => n.hits)).toEqual([9])
  })

  it('saat bilinmiyorsa en son liste', () => {
    const noTime = { ...match, time: undefined }
    expect(matchTeamNotes('btts', noTime, [noTime], [before, after], [], NOW).notes.map((n) => n.hits)).toEqual([6])
  })

  it('şutun eskiliği maç başlamışsa başlama anına göre', () => {
    const s = list('shotsOnTarget', [shots('Arsenal')], '2026-11-22T09:00:00.000Z') // maçtan ~14,2 gün önce
    expect(matchTeamNotes('ht05', match, [match], [s], [], new Date('2026-12-30T00:00:00.000Z')).notes[0].stale).toBe(true)
    const fresh = list('shotsOnTarget', [shots('Arsenal')], '2026-11-23T09:00:00.000Z') // ~13,2 gün
    expect(matchTeamNotes('ht05', match, [match], [fresh], [], new Date('2026-12-30T00:00:00.000Z')).notes[0].stale).toBeUndefined()
  })

  it('kapsam dışı kategori: liste olsa da boş', () => {
    expect(matchTeamNotes('sh05', match, [match], [before], [], NOW)).toEqual({ listing: { lists: [], listed: [] }, notes: [] })
  })
})
