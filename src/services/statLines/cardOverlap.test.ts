import { describe, expect, it } from 'vitest'
import { CARD_OVERLAP_ORDER, cardOverlapOf, type CardFacts, type LineFact } from './cardOverlap'
import { STAT_LINE_KINDS } from './statLines'

// Satırın bilgisi üye kartında aynen / kısmen / hiç yazıyor mu: her tür için karttaki alan dolu, farklı ve boşken.

const FULL: CardFacts = {
  team: {
    home: {
      over25: { hits: 6, played: 20, percent: 30 },
      cleanSheet: { hits: 4, played: 20, percent: 20 },
      first30For: { goals: 13, total: 32, percent: 41 },
      first30Against: { goals: 5, total: 20, percent: 25 },
      scorers: [{ name: 'Ali Yılmaz', goals: 8, apps: 15 }],
    },
    h2h: { n: 4, homeWins: 4, draws: 0, awayWins: 0, from: 2021, to: 2025 },
  },
  form: { home: { last: 'WWDWW', cs: 20 }, away: null },
}
const EMPTY: CardFacts = { team: {}, form: { home: null, away: null } }
const at = (fact: LineFact, card: CardFacts = FULL) => cardOverlapOf(fact, card)

describe('satır ile üye kartının karşılaştırması', () => {
  it('ilk 30 dk: kartta aynı gol / toplam varsa aynen; attığı ve yediği ayrı alan', () => {
    expect(at({ kind: 'first30', side: 'home', topic: 'scored', part: 13, whole: 32 })).toBe('same')
    expect(at({ kind: 'first30', side: 'home', topic: 'conceded', part: 5, whole: 20 })).toBe('same')
    expect(at({ kind: 'first30', side: 'home', topic: 'conceded', part: 13, whole: 32 })).toBe('none')
    expect(at({ kind: 'first30', side: 'away', topic: 'scored', part: 13, whole: 32 })).toBe('none')
  })

  it('2.5 ÜST kısmen (kart tüm maçlar), KG VAR hiç', () => {
    expect(at({ kind: 'sideRate', side: 'home', topic: 'over25' })).toBe('partial')
    expect(at({ kind: 'sideRate', side: 'away', topic: 'over25' })).toBe('none')
    expect(at({ kind: 'sideRate', side: 'home', topic: 'btts' })).toBe('none')
  })

  it('gol yemediği maç: "Kale kapattı" ya da form satırının yüzdesi varsa kısmen', () => {
    const line: LineFact = { kind: 'cleanSheet', side: 'home' }
    expect(at(line)).toBe('partial')
    expect(at(line, { ...FULL, form: { home: null, away: null } })).toBe('partial')
    expect(at(line, { team: {}, form: { home: { last: null, cs: 0 }, away: null } })).toBe('partial')
    expect(at(line, { team: {}, form: { home: { last: 'WWWWW', cs: null }, away: null } })).toBe('none')
  })

  it('ilk yarı ve 15 dk dilimi kartta yok', () => {
    expect(at({ kind: 'firstHalf', side: 'home', topic: 'scored' })).toBe('none')
    expect(at({ kind: 'minutes15', side: 'home' })).toBe('none')
  })

  it('golcü payı: kart oyuncunun golünü yazar, payını yazmaz: kısmen', () => {
    expect(at({ kind: 'scorer', side: 'home', part: 8, whole: 20 })).toBe('partial')
    expect(at({ kind: 'scorer', side: 'home', part: 9, whole: 20 })).toBe('none')
    expect(at({ kind: 'scorer', side: 'away', part: 8, whole: 20 })).toBe('none')
  })

  it('son 5 maç: kutular aynı formu gösteriyorsa aynen', () => {
    expect(at({ kind: 'last5', side: 'home', form: 'WWDWW' })).toBe('same')
    expect(at({ kind: 'last5', side: 'home', form: 'WWWWW' })).toBe('none')
    expect(at({ kind: 'last5', side: 'away', form: 'WWDWW' })).toBe('none')
  })

  it('H2H: galibiyet / beraberlik aynen, gol kalıpları hiç', () => {
    expect(at({ kind: 'h2h', side: null, topic: 'result' })).toBe('same')
    expect(at({ kind: 'h2h', side: null, topic: 'goals' })).toBe('none')
  })

  it('kart boşsa hiçbir tür kartta yazmıyor; sıra: hiç, kısmen, aynen', () => {
    for (const kind of STAT_LINE_KINDS) for (const topic of ['scored', 'over25', 'result'] as const) expect(at({ kind, side: kind === 'h2h' ? null : 'home', topic, part: 8, whole: 20, form: 'WWDWW' }, EMPTY), kind).toBe('none')
    expect(CARD_OVERLAP_ORDER.none).toBeLessThan(CARD_OVERLAP_ORDER.partial)
    expect(CARD_OVERLAP_ORDER.partial).toBeLessThan(CARD_OVERLAP_ORDER.same)
  })
})
