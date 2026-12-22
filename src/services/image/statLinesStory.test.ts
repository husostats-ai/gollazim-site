import { describe, expect, it } from 'vitest'
import { DISCLAIMER } from '../../config/disclaimer'
import { SAFE_AREA } from './storyLayout'
import {
  layoutStatStory,
  STAT_STORY_CONTENT_TOP,
  STAT_STORY_DISCLAIMER,
  STAT_STORY_HANDLE,
  STAT_STORY_MAX_LINES,
  STAT_STORY_MAX_MATCHES,
  STAT_STORY_NOTE,
  statStoryDayLabel,
  statStoryFileName,
  statStoryFits,
  statStoryFooter,
  statStoryPages,
  statStoryTitle,
  statStoryTitleLines,
  wrapLines,
  type MeasureAt,
  type StatStoryMatch,
} from './statLinesStory'

// "ÖNE ÇIKAN VERİLER" görseli: bölme kuralı, dosya adı, başlık, satır sarma, güvenli alan, sabit metinler.

/** Tuvalsiz yaklaşık ölçü: her karakter yazı boyutunun 0.6'sı (kalınlıkla biraz artar) */
const measureAt: MeasureAt = (text, weight, size) => [...text].length * size * (0.5 + weight / 6000)

const match = (id: string, lines: number, over: Partial<StatStoryMatch> = {}): StatStoryMatch => ({
  id,
  time: '22:45',
  league: 'England League Two',
  home: `Ev ${id}`,
  away: `Deplasman ${id}`,
  lines: Array.from({ length: lines }, (_, i) => `${id} satır ${i + 1}`),
  ...over,
})

describe('görsellere bölme', () => {
  it('sınırlar: en çok 3 maç, 9 satır', () => {
    expect(STAT_STORY_MAX_MATCHES).toBe(3)
    expect(STAT_STORY_MAX_LINES).toBe(9)
  })

  it('3 maç tek görsel; 4. maç ikinci görsele geçer, sıra korunur', () => {
    const pages = statStoryPages([match('a', 3), match('b', 3), match('c', 3), match('d', 1)])
    expect(pages.map((p) => p.matches.map((m) => m.id))).toEqual([['a', 'b', 'c'], ['d']])
    expect(pages.map((p) => [p.page, p.pages])).toEqual([
      [1, 2],
      [2, 2],
    ])
  })

  it('satır sınırı: toplam 9 satırı aşan maç sonraki görsele geçer (maç bölünmez)', () => {
    const pages = statStoryPages([match('a', 3), match('b', 3), match('c', 2), match('d', 3), match('e', 3), match('f', 3), match('g', 3)])
    for (const p of pages) {
      expect(p.matches.length).toBeLessThanOrEqual(3)
      expect(p.matches.reduce((n, m) => n + m.lines.length, 0)).toBeLessThanOrEqual(9)
    }
    expect(pages.map((p) => p.matches.map((m) => m.id))).toEqual([['a', 'b', 'c'], ['d', 'e', 'f'], ['g']])
  })

  it('farklı sınırlarla: 4 satırlık görsel sınırında 3+2 satır ayrı görsellere', () => {
    const pages = statStoryPages([match('a', 3), match('b', 2)], undefined, { matches: 3, lines: 4 })
    expect(pages.map((p) => p.matches.map((m) => m.id))).toEqual([['a'], ['b']])
  })

  it('tek maçın satırı sınırı aşarsa başlık tekrarlanarak bölünür; satırsız maç girmez', () => {
    const pages = statStoryPages([match('x', 0), match('a', 11)])
    expect(pages.map((p) => p.matches.map((m) => m.lines.length))).toEqual([[9], [2]])
    expect(pages[1].matches[0].lines[0]).toBe('a satır 10')
  })

  it('ölçüye sığmayan maç da sonraki görsele geçer', () => {
    const pages = statStoryPages([match('a', 1), match('b', 1)], (ms) => ms.length < 2)
    expect(pages.map((p) => p.matches.map((m) => m.id))).toEqual([['a'], ['b']])
  })

  it('seçim yoksa görsel yok', () => {
    expect(statStoryPages([])).toEqual([])
  })

  it('satır metinleri aynen geçer (lig ort. ve parantezdeki pay/payda dahil)', () => {
    const text = "Ev sahibi evinde 2.5 ÜST: %62 (13/21) (lig ort. %48)"
    expect(statStoryPages([match('a', 0, { lines: [text] })])[0].matches[0].lines).toEqual([text])
  })
})

describe('dosya adı ve başlık', () => {
  it('gollazim-one-cikan-YYYY-MM-DD-N.png', () => {
    expect(statStoryFileName('2026-12-22', 1)).toBe('gollazim-one-cikan-2026-12-22-1.png')
    expect(statStoryFileName('2026-12-22', 3)).toBe('gollazim-one-cikan-2026-12-22-3.png')
  })

  it('başlık "ÖNE ÇIKAN VERİLER · GG Ay"; sığmazsa ayırıcıdan iki satır', () => {
    expect(statStoryDayLabel('2026-12-22')).toBe('22 Aralık')
    expect(statStoryTitle('2026-03-05')).toBe('ÖNE ÇIKAN VERİLER · 5 Mart')
    expect(statStoryTitleLines(statStoryTitle('2026-12-22'), true)).toEqual(['ÖNE ÇIKAN VERİLER · 22 Aralık'])
    expect(statStoryTitleLines(statStoryTitle('2026-12-22'), false)).toEqual(['ÖNE ÇIKAN VERİLER', '22 Aralık'])
  })
})

describe('uzun metin sarma', () => {
  const measure = (t: string) => [...t].length * 10
  it('sözcük aralarından bölünür, hiçbir satır taşmaz', () => {
    const lines = wrapLines('Ev sahibi evinde attığı gollerin %41ini ilk 30 dakikada attı (lig ort. %30)', 200, measure)
    expect(lines.length).toBeGreaterThan(1)
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(200)
    expect(lines.join(' ')).toBe('Ev sahibi evinde attığı gollerin %41ini ilk 30 dakikada attı (lig ort. %30)')
  })
  it('tek başına sığmayan uzun ad harf harf bölünür', () => {
    const lines = wrapLines('Borussia Mönchengladbachxxxxxxxxxxxxxxxxxxxx U21', 120, measure)
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(120)
    expect(lines.join('')).toBe('BorussiaMönchengladbachxxxxxxxxxxxxxxxxxxxxU21')
  })
})

describe('düzen: güvenli alan', () => {
  const long = 'Deplasman dışarıda yediği gollerin %47si 76-90 dakikalarında; lig ortalaması %22 (14/30) (lig ort. %22)'
  const bottom = SAFE_AREA.bottom - 260
  it('3 maç × 3 uzun satır, uzun adlar ve logolar: okunur ölçeğe sığmayan maç ayrı görsele bölünür, her görsel alana sığar', () => {
    const ms = ['a', 'b', 'c'].map((id) =>
      match(id, 0, { home: 'Wolverhampton Wanderers U21 Professional Development', away: 'Brighton & Hove Albion U21', lines: [long, long, long] }),
    )
    const lay = (page: StatStoryMatch[]) => layoutStatStory(page, measureAt, true, STAT_STORY_CONTENT_TOP, bottom)
    expect(statStoryFits(lay(ms))).toBe(false)
    const pages = statStoryPages(ms, (page) => statStoryFits(lay(page)))
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.flatMap((p) => p.matches.map((m) => m.id))).toEqual(['a', 'b', 'c'])
    for (const p of pages) {
      const layout = lay(p.matches)
      expect(layout.fits).toBe(true)
      expect(layout.top).toBeGreaterThanOrEqual(STAT_STORY_CONTENT_TOP)
      expect(layout.top + layout.total).toBeLessThanOrEqual(bottom)
    }
    expect(STAT_STORY_CONTENT_TOP).toBeGreaterThanOrEqual(SAFE_AREA.top)
  })
  it('olağan 3 maç × 3 satır tek görselde ve okunur ölçekte', () => {
    const typical = 'Mansfield evinde 2.5 ÜST: %62 (13/21) (lig ort. %48)'
    const ms = ['a', 'b', 'c'].map((id) => match(id, 0, { home: 'Mansfield Town', away: 'Leyton Orient', lines: [typical, typical, typical] }))
    const layout = layoutStatStory(ms, measureAt, true, STAT_STORY_CONTENT_TOP, bottom)
    expect(statStoryFits(layout)).toBe(true)
  })
  it('az içerikte büyük ölçek kullanılır', () => {
    const layout = layoutStatStory([match('a', 1)], measureAt, false, STAT_STORY_CONTENT_TOP, bottom)
    expect(layout.scale).toBe(1)
  })
  it('alt blok sabit: bilgi notu + 18+, uyarı, @gollazim; güvenli alana sığar', () => {
    const items = statStoryFooter(measureAt)
    const texts = items.flatMap((i) => (i.kind === 'text' ? [i.lines.join(' ')] : []))
    expect(texts).toEqual([STAT_STORY_NOTE, STAT_STORY_DISCLAIMER, STAT_STORY_HANDLE])
    expect(STAT_STORY_NOTE).toBe('Bilgi notudur, tahmin değildir · 18+')
    expect(`${STAT_STORY_DISCLAIMER} 18+`).toBe(DISCLAIMER)
  })
})
