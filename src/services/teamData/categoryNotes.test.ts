import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CATEGORIES, type CategoryId } from '../../config/categories'
import { AWAY, HOME, matchOf } from './__fixtures__/v2Stats'
import { CATEGORY_NOTE_KINDS, CATEGORY_NOTE_MAX_LINES, categoryNoteLines, categoryNoteLinesFor } from './categoryNotes'

describe('kategori bilgi notu satırları (saf fonksiyon)', () => {
  it('2.5 ÜST: oran satırı (ev evinde / dep dışarıda, n ile) ve gol satırı', () => {
    expect(categoryNoteLines(matchOf(), 'over25')).toEqual([
      'Ev sahibi evinde: 2.5 ÜST 7/12 (%58) · Deplasman dışarıda: 2.5 ÜST 5/11 (%45)',
      'Ev sahibi evinde: 12 maçta 20 attı, 11 yedi · Deplasman dışarıda: 11 maçta 13 attı, 15 yedi',
    ])
  })

  it('KG VAR: KG VAR ve kalesini gole kapattığı maç', () => {
    expect(categoryNoteLines(matchOf(), 'btts')).toEqual([
      'Ev sahibi evinde: KG VAR 6/12 (%50) · Deplasman dışarıda: KG VAR 4/11 (%36)',
      'Ev sahibi evinde: kalesini gole kapattı 3/12 (%25) · Deplasman dışarıda: kalesini gole kapattı 2/11 (%18)',
    ])
  })

  it('İY 0.5 ÜST: ilk yarı gol attığı / yediği maç ve en yoğun gol dilimi (eşitlikte erken dilim)', () => {
    // Ev: dilimler 3,5,6,4,6,7 → 76–90 dk 7/31; dep: 3,2,5,5,5,8 → 76–90 dk 8/28
    expect(categoryNoteLines(matchOf(), 'ht05')).toEqual([
      'Ev sahibi evinde: ilk yarıda gol attığı maç %58, yediği %33 (12 maç) · Deplasman dışarıda: ilk yarıda gol attığı maç %45, yediği %55 (11 maç)',
      'Ev sahibi evinde: en yoğun gol dilimi 76–90 dk, 7/31 gol (%23), 12 maç · Deplasman dışarıda: en yoğun gol dilimi 76–90 dk, 8/28 gol (%29), 11 maç',
    ])
    const tie = categoryNoteLines(matchOf({ ...HOME, scored: [3, 0, 0, 0, 0, 3], conceded: [0, 0, 0, 0, 0, 0] }), 'sh05')
    expect(tie[0]).toMatch(/^Ev sahibi evinde: en yoğun gol dilimi 0–15 dk, 3\/6 gol \(%50\), 12 maç/)
  })

  it('her kategori: yalnızca kendi satırları, en çok 3; korner ve kartta satır yok', () => {
    for (const c of CATEGORIES) {
      const lines = categoryNoteLines(matchOf(), c.id)
      expect(lines.length, c.id).toBeLessThanOrEqual(CATEGORY_NOTE_MAX_LINES)
      expect(lines.length, c.id).toBe(CATEGORY_NOTE_KINDS[c.id]?.length ?? 0)
    }
    for (const id of ['corners85', 'corners95', 'corners105', 'cards35', 'cards45'] as CategoryId[]) expect(categoryNoteLines(matchOf(), id)).toEqual([])
    expect(categoryNoteLines(matchOf(), 'over25btts')).toEqual([categoryNoteLines(matchOf(), 'over25')[0], categoryNoteLines(matchOf(), 'btts')[0]])
    expect(categoryNoteLines(matchOf(), 'over35')[1]).toContain('en yoğun gol dilimi')
    expect(categoryNoteLines(matchOf(), 'homeWin15')[0]).toContain('maçta 20 attı')
    // Satırlar dışında kalan kategoriler bilinçli: listede olmayan kategori yok
    for (const id of Object.keys(CATEGORY_NOTE_KINDS)) expect(CATEGORIES.some((c) => c.id === id), id).toBe(true)
  })

  it('n < 5: ev ya da deplasman tarafında 5 maçtan az ise satır HİÇ yok ("veri az" da yazılmaz)', () => {
    for (const lines of [categoryNoteLines(matchOf({ ...HOME, n: 4, recorded: 4 }), 'over25'), categoryNoteLines(matchOf(HOME, { ...AWAY, n: 4, recorded: 4 }), 'btts')]) expect(lines).toEqual([])
    expect(categoryNoteLines(matchOf({ ...HOME, n: 5, recorded: 5, over25: 2, btts: 1, cs: 1 }), 'over25')[0]).toContain('2.5 ÜST 2/5 (%40)')
    // Dakika kaydı olan maç 5'ten azsa yalnızca dakika satırı düşer
    expect(categoryNoteLines(matchOf({ ...HOME, recorded: 4 }), 'ht05')).toHaveLength(1)
    expect(JSON.stringify(categoryNoteLines(matchOf({ ...HOME, n: 3 }), 'ht05'))).not.toMatch(/veri az|yetersiz/)
  })

  it('eksik alan: takım verisi, v2 alanı ya da tek değer yoksa yalnızca o satır yok', () => {
    expect(categoryNoteLines({}, 'over25')).toEqual([])
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => delete e.away.stats), 'over25')).toEqual([])
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => (e.home.stats!.rates.home.over25.count = null)), 'over25')).toEqual([categoryNoteLines(matchOf(), 'over25')[1]])
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => (e.home.stats!.homeAway.home = null)), 'over25')).toHaveLength(1)
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => (e.away.stats!.firstHalf.away.scoredPct = null)), 'ht05')).toHaveLength(1)
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => (e.away.stats!.minutes15.away.scored[2] = null)), 'ht05')).toHaveLength(1)
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => (e.away.stats!.rates.away.played = null)), 'btts')).toEqual([])
  })

  it('tutarsız ve sıfır: sayı > n, gol satırının maç sayısı farklı, toplam gol 0 (sıfır bölme) → satır yok', () => {
    expect(categoryNoteLines(matchOf({ ...HOME, over25: 13 }), 'over25')).toHaveLength(1)
    expect(categoryNoteLines(matchOf(HOME, AWAY, (e) => (e.home.stats!.homeAway.home!.played = 9)), 'over25')).toHaveLength(1)
    expect(categoryNoteLines(matchOf({ ...HOME, scored: [0, 0, 0, 0, 0, 0], conceded: [0, 0, 0, 0, 0, 0] }), 'sh05')).toEqual([])
    expect(categoryNoteLines(matchOf({ ...HOME, n: 0, recorded: 0 }), 'over25')).toEqual([])
    const all = CATEGORIES.flatMap((c) => categoryNoteLines(matchOf({ ...HOME, scored: [0, 0, 0, 0, 0, 0], conceded: [0, 0, 0, 0, 0, 0] }), c.id)).join(' ')
    expect(all).not.toMatch(/NaN|Infinity|undefined|null/)
  })

  it('birden çok kategori: aynı satır bir kez', () => {
    const lines = categoryNoteLinesFor(matchOf(), ['over25', 'over25btts', 'btts'])
    expect(lines).toHaveLength(new Set(lines).size)
    expect(lines).toHaveLength(4)
  })

  it('dil nötr; fonksiyon saftır (veri deposu, hesap ve üye koduna bağlı değil)', () => {
    const text = CATEGORIES.flatMap((c) => categoryNoteLines(matchOf(), c.id)).join(' ').toLocaleLowerCase('tr')
    expect(text).not.toMatch(/öneri|banko|value|oran|lean|tahmin|olasılık|kesin|garanti/)
    const src = readFileSync('src/services/teamData/categoryNotes.ts', 'utf8')
    expect(src.match(/^import .*$/gm)).toEqual(["import type { CategoryId } from '../../config/categories'", "import type { Match, TeamApiStats } from '../../types'"])
  })
})

describe('kategori bilgi notu: yalıtım', () => {
  it('yalnızca admin kartı ve AI prompt\'u kullanır; analiz, eleme, istatistik, üye kodu, uyarı ve widget kullanmaz', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []))
    const users = files('src').filter((f) => /^import .*(?:teamData\/categoryNotes|'\.\/categoryNotes)'/m.test(readFileSync(f, 'utf8')))
    expect(users.sort()).toEqual(['src/components/MatchCard.tsx', 'src/services/ai/prompt.ts'])
    const card = readFileSync('src/components/MatchCard.tsx', 'utf8')
    expect(card).toContain('categoryNoteLines(match, categoryId)')
    expect(card).toContain('data-testid="category-notes"')
  })
})
