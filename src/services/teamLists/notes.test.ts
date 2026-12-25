import { describe, expect, it } from 'vitest'
import { CATEGORIES, type CategoryId } from '../../config/categories'
import { makeMatch } from '../analysis/testUtils'
import { matchListing } from './matching'
import {
  matchTeamNotes,
  noteLine,
  noteParts,
  rateRule,
  RULE_LABELS,
  SIGNAL_PREFIX,
  signalFor,
  TEAM_NOTE_CATEGORIES,
  TEAM_NOTE_STALE_TEXT,
  TEAM_NOTES_DISCLAIMER,
  TEAM_NOTES_TITLE,
  teamNotes,
} from './notes'
import { teamListId, type NoteRule, type RateRow, type ShotsRow, type TeamList, type TeamListType } from './types'

const PL = 'England · Premier League'
const DAY = '2026-12-06'
const PASTED = '2026-12-05T09:00:00.000Z'
const NOW = new Date('2026-12-06T10:00:00.000Z')

const rate = (team: string, hits: number, played = 13, percent = Math.round((hits / played) * 100)): RateRow => ({ team, played, hits, percent })
const shots = (team: string, s = 182, played = 13): ShotsRow => ({ team, played, shots: s, goals: 24 })
const list = (type: TeamListType, rows: (RateRow | ShotsRow)[], pastedAt = PASTED): TeamList =>
  ({ id: teamListId(type, PL, pastedAt), type, league: PL, source: 'kaynak', pastedAt, skipped: [], rows }) as TeamList

const match = makeMatch({}, { date: DAY, time: '17:00', league: PL, home: 'Ravenport', away: 'Quillford' })
const notesFor = (categoryId: CategoryId, lists: TeamList[], now = NOW) => teamNotes(categoryId, matchListing(match, [match], lists, []), now)

describe('eşikler (sabit): O ≥ 8', () => {
  it('kalesini kapatma ≥ %50', () => {
    expect(rateRule('cleanSheet', rate('A', 7, 13))).toBe('cleanSheetHigh') // %54
    expect(rateRule('cleanSheet', rate('A', 6, 12))).toBe('cleanSheetHigh') // %50 dahil
    expect(rateRule('cleanSheet', rate('A', 5, 13))).toBeNull() // %38
    expect(rateRule('cleanSheet', rate('A', 7, 7))).toBeNull() // O = 7
  })

  it('2.5 ÜST ≤ %40 (ALT) ve ≥ %60; aradakiler not değil', () => {
    expect(rateRule('over25', rate('A', 5, 13))).toBe('overLow') // %38
    expect(rateRule('over25', rate('A', 4, 10, 40))).toBe('overLow') // %40 dahil
    expect(rateRule('over25', rate('A', 7, 13))).toBeNull() // %54
    expect(rateRule('over25', rate('A', 6, 10, 60))).toBe('overHigh') // %60 dahil
    expect(rateRule('over25', rate('A', 9, 13))).toBe('overHigh') // %69
    expect(rateRule('over25', rate('A', 0, 7, 0))).toBeNull() // O = 7
  })

  it('eşikte kaynak yüzdesi kullanılır', () => {
    expect(rateRule('cleanSheet', rate('A', 6, 13, 49))).toBeNull()
    expect(rateRule('cleanSheet', rate('A', 6, 13, 50))).toBe('cleanSheetHigh')
  })
})

describe('işaret kuralları', () => {
  // null: bu kartta not çıkmaz
  const expected: Record<string, Record<NoteRule, string | null>> = {
    btts: { cleanSheetHigh: 'conflict', overLow: null, overHigh: null, shots: 'neutral' },
    over25: { cleanSheetHigh: 'conflict', overLow: 'conflict', overHigh: 'support', shots: 'neutral' },
    over25btts: { cleanSheetHigh: 'conflict', overLow: 'conflict', overHigh: 'support', shots: 'neutral' },
    ht05: { cleanSheetHigh: 'neutral', overLow: 'neutral', overHigh: 'neutral', shots: 'neutral' },
  }
  it('kategori × kural tablosu', () => {
    for (const [cat, row] of Object.entries(expected))
      for (const rule of Object.keys(row) as NoteRule[]) expect(signalFor(cat as CategoryId, rule), `${cat}/${rule}`).toBe(row[rule])
  })

  it('kapsam dışı kartlarda hiç not yok (şut dahil)', () => {
    expect(TEAM_NOTE_CATEGORIES).toEqual(['over25', 'btts', 'over25btts', 'ht05'])
    const lists = [list('cleanSheet', [rate('Ravenport', 8)]), list('shots', [shots('Ravenport')])]
    for (const c of CATEGORIES) {
      expect(notesFor(c.id, lists).length > 0, c.id).toBe(TEAM_NOTE_CATEGORIES.includes(c.id))
      for (const rule of ['cleanSheetHigh', 'overLow', 'overHigh', 'shots'] as const) if (!TEAM_NOTE_CATEGORIES.includes(c.id)) expect(signalFor(c.id, rule)).toBeNull()
    }
  })

  it('sıra: çelişki, aynı yönde, şut; aynı düzeyde ev önce', () => {
    const lists = [
      list('cleanSheet', [rate('Quillford', 7), rate('Ravenport', 8)]),
      list('over25', [rate('Ravenport', 9), rate('Quillford', 4)]),
      list('shots', [shots('Quillford', 139), shots('Ravenport', 117)]),
    ]
    expect(notesFor('over25', lists).map((n) => [n.signal, n.rule, n.side])).toEqual([
      ['conflict', 'cleanSheetHigh', 'home'],
      ['conflict', 'cleanSheetHigh', 'away'],
      ['conflict', 'overLow', 'away'],
      ['support', 'overHigh', 'home'],
      ['neutral', 'shots', 'home'],
      ['neutral', 'shots', 'away'],
    ])
    // KG VAR: 2.5 ÜST notları yok
    expect(notesFor('btts', lists).map((n) => n.rule)).toEqual(['cleanSheetHigh', 'cleanSheetHigh', 'shots', 'shots'])
    // İY 0.5 ÜST: aynı bilgiler nötr, şut en sonda
    expect(notesFor('ht05', lists).map((n) => [n.signal, n.rule])).toEqual([
      ['neutral', 'cleanSheetHigh'],
      ['neutral', 'cleanSheetHigh'],
      ['neutral', 'overLow'],
      ['neutral', 'overHigh'],
      ['neutral', 'shots'],
      ['neutral', 'shots'],
    ])
  })

  it('eşik altındaki takım için oran notu yok; şut yine var', () => {
    const lists = [list('cleanSheet', [rate('Ravenport', 5)]), list('over25', [rate('Ravenport', 7)]), list('shots', [shots('Ravenport')])]
    expect(notesFor('over25', lists).map((n) => n.rule)).toEqual(['shots'])
  })
})

describe('metinler: ham sayı önce, yüzde ikinci plan', () => {
  it('kalesini kapatma, 2.5 ÜST ve türetilmiş 2.5 ALT', () => {
    const [cs] = notesFor('btts', [list('cleanSheet', [rate('Ravenport', 7)])])
    expect(noteParts(cs)).toEqual({ label: 'Kalesini gole kapattığı maç', value: '7/13', detail: '%54' })
    expect(noteLine(cs)).toBe('Çelişki: Ev Ravenport · Kalesini gole kapattığı maç: 7/13 (%54)')
    const [hi] = notesFor('over25', [list('over25', [rate('Quillford', 9)])])
    expect(noteLine(hi)).toBe('Aynı yönde: Dep Quillford · 2.5 ÜST biten maç: 9/13 (%69)')
    // 2.5 ALT = O − 2.5 ÜST: 13 − 4 = 9; yüzde 100 − 31
    const [lo] = notesFor('over25btts', [list('over25', [rate('Ravenport', 4)])])
    expect(noteLine(lo)).toBe('Çelişki: Ev Ravenport · 2.5 ALT biten maç: 9/13 (%69)')
    const [ht] = notesFor('ht05', [list('over25', [rate('Ravenport', 4)])])
    expect(noteLine(ht)).toBe('Ev Ravenport · 2.5 ALT biten maç: 9/13 (%69)')
  })

  it('şut: "Maç başı şut", Şutlar ÷ O tek ondalık + maç sayısı; ham toplam ve gol yok', () => {
    const [n] = notesFor('over25', [list('shots', [shots('Ravenport', 182)])])
    expect(n).toMatchObject({ rule: 'shots', shots: 182, played: 13, signal: 'neutral' })
    expect(noteLine(n)).toBe('Ev Ravenport · Maç başı şut: 14,0 (13 maç)')
    expect(noteLine(n)).not.toMatch(/182|24|kaleyi/i)
  })

  it('liste 14 günden eskiyse "güncel olmayabilir" (14 gün dahil değil), her türde', () => {
    for (const type of ['cleanSheet', 'shots'] as const) {
      const rows = type === 'shots' ? [shots('Ravenport')] : [rate('Ravenport', 8)]
      const at = (days: number) => notesFor('ht05', [list(type, rows)], new Date(Date.parse(PASTED) + days * 86_400_000))[0]
      expect(at(14).stale, type).toBeUndefined()
      expect(at(14.01).stale, type).toBe(true)
      expect(noteLine(at(15))).toMatch(new RegExp(` · ${TEAM_NOTE_STALE_TEXT}$`))
    }
  })

  it('bahis / tavsiye dili, "seri", "kaleyi bulan" ve "doğrulanıyor" yok', () => {
    const texts = [...Object.values(RULE_LABELS), ...Object.values(SIGNAL_PREFIX), TEAM_NOTES_TITLE, TEAM_NOTES_DISCLAIMER, TEAM_NOTE_STALE_TEXT].join(' | ').toLocaleLowerCase('tr')
    expect(texts).not.toMatch(/seri|değerli|kaçırma|kesin|garanti|banko|kazandır|oyna|kupon|tavsiye|doğrulan|güvenli|kaleyi bulan/)
    expect(TEAM_NOTES_DISCLAIMER).toBe('bilgi notu, tahmin değildir')
  })
})

describe('matchTeamNotes: kart ve dondurmanın ortak kuralı', () => {
  const before = list('cleanSheet', [rate('Ravenport', 8)], '2026-12-06T10:00:00.000Z')
  const after = list('cleanSheet', [rate('Ravenport', 9)], '2026-12-06T16:00:00.000Z')

  it('maçtan sonra yapıştırılan liste kullanılmaz (maç 17:00 TSİ = 14:00 UTC)', () => {
    const { notes, listing } = matchTeamNotes('btts', match, [match], [before, after], [], new Date('2026-12-06T20:00:00.000Z'))
    expect(listing.lists.map((l) => l.pastedAt)).toEqual([before.pastedAt])
    expect(notes.map((n) => n.hits)).toEqual([8])
  })

  it('saat bilinmiyorsa en son liste', () => {
    const noTime = { ...match, time: undefined }
    expect(matchTeamNotes('btts', noTime, [noTime], [before, after], [], NOW).notes.map((n) => n.hits)).toEqual([9])
  })

  it('eskilik maç başlamışsa başlama anına göre', () => {
    const s = list('shots', [shots('Ravenport')], '2026-11-22T09:00:00.000Z') // maçtan ~14,2 gün önce
    expect(matchTeamNotes('ht05', match, [match], [s], [], new Date('2026-12-30T00:00:00.000Z')).notes[0].stale).toBe(true)
    const fresh = list('shots', [shots('Ravenport')], '2026-11-23T09:00:00.000Z') // ~13,2 gün
    expect(matchTeamNotes('ht05', match, [match], [fresh], [], new Date('2026-12-30T00:00:00.000Z')).notes[0].stale).toBeUndefined()
  })

  it('kapsam dışı kategori: liste olsa da boş', () => {
    expect(matchTeamNotes('sh05', match, [match], [before], [], NOW)).toEqual({ listing: { lists: [], listed: [] }, notes: [] })
  })
})
