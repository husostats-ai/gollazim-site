import { describe, expect, it } from 'vitest'
import { CATEGORIES, type CategoryId } from '../../config/categories'
import { DISCLAIMER } from '../../config/disclaimer'
import { makeMatch } from '../analysis/testUtils'
import type { Prediction } from '../analysis/types'
import { pairKey, type MixedCandidate } from '../story/mixed'
import { drawMixedStory, MIXED_FOOTER_BOTTOM, MIXED_PERCENT_NOTE, MIXED_STORY_TEXT, mixedPercentNote, mixedRowPlan, mixedStoryFileName, mixedStoryPages } from './mixedStory'
import { recordingContext } from './recordingContext'
import { STORY_MODEL_NOTE, STORY_PERCENT_NOTE } from './storyGenerator'
import { SAFE_AREA, STORY } from './storyLayout'

// Karma görsel: gerçek tuval yoktur; yazılan metinler ve konumları kaydedilir.

const TEAMS = ['Galatasaray', 'Fenerbahçe', 'Peterborough United', 'Bosnia Herzegovina U21', 'İstanbul Başakşehir', 'Ipswich Town U21']
const CATS: CategoryId[] = ['over25', 'btts', 'ht05', 'homeWin15']
const candidate = (i: number): MixedCandidate => {
  const categoryId = CATS[i % CATS.length]
  const match = makeMatch({}, { id: `m${i}`, home: TEAMS[i % TEAMS.length], away: TEAMS[(i + 3) % TEAMS.length], time: `${String(12 + (i % 10)).padStart(2, '0')}:00`, league: 'England · Premier League' })
  const prediction = { match, categoryId, percent: 70 + i, stars: 1 + (i % 5) } as unknown as Prediction
  return { key: pairKey(categoryId, match.id), categoryId, prediction }
}
const selection = (n: number) => Array.from({ length: n }, (_, i) => candidate(i))
const label = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!.label

const draw = (n: number, page = 0) => {
  const { ctx, texts } = recordingContext()
  drawMixedStory(ctx, mixedStoryPages(selection(n), '5 Ekim 2026 Pazartesi')[page], null)
  return { texts, all: texts.map((t) => t.text) }
}

describe('karma görsel sayfaları', () => {
  it("8'e kadar tek görsel; fazlası 8'erli görsellere bölünür ve sayfa numarası yazar", () => {
    expect(mixedStoryPages([], 'x')).toEqual([])
    expect(mixedStoryPages(selection(8), 'x').map((p) => [p.page, p.pages, p.rows.length, p.total])).toEqual([[1, 1, 8, 8]])
    expect(mixedStoryPages(selection(9), 'x').map((p) => [p.page, p.pages, p.rows.length, p.total])).toEqual([
      [1, 2, 8, 9],
      [2, 2, 1, 9],
    ])
    expect(mixedStoryPages(selection(20), 'x').map((p) => p.rows.length)).toEqual([8, 8, 4])
    expect(draw(9, 1).all).toContain('5 Ekim 2026 Pazartesi  •  9 maç  •  Saatler TSİ  •  2/2')
  })

  it('dosya adları', () => {
    expect(mixedStoryFileName({ page: 1, pages: 1 }, '2026-10-05')).toBe('gollazim-karma-2026-10-05.png')
    expect(mixedStoryPages(selection(9), 'x').map((p) => mixedStoryFileName(p, '2026-10-05'))).toEqual(['gollazim-karma-2026-10-05-1.png', 'gollazim-karma-2026-10-05-2.png'])
  })

  it('yüzde notu sayfadaki kategorilere göre seçilir', () => {
    expect(mixedPercentNote(['over25', 'btts'])).toBe(STORY_PERCENT_NOTE)
    expect(mixedPercentNote(['over25', 'cards35'])).toBe(MIXED_PERCENT_NOTE)
    expect(mixedPercentNote(['cards35'])).toBe(STORY_MODEL_NOTE)
  })
})

describe('karma görsel çizimi', () => {
  it('her satırda takımlar, kategori etiketi, saat, lig ve yüzde yazar', () => {
    const { all } = draw(4)
    expect(all).toEqual(expect.arrayContaining([MIXED_STORY_TEXT.title, MIXED_STORY_TEXT.tail, label('over25'), label('btts'), label('ht05'), label('homeWin15'), '%70', '%73']))
    expect(all.filter((t) => t.includes('12:00') && t.includes('Premier League'))).toHaveLength(1)
  })

  it('8 satırda (sıkışık) da kategori, saat ve lig satırı düşmez', () => {
    expect(mixedRowPlan(8, 534, 1460).mode).toBe('full')
    const { all } = draw(8)
    for (let i = 0; i < 8; i++) expect(all.some((t) => t.includes(`${12 + i}:00`)), `satır ${i}`).toBe(true)
    expect(all.filter((t) => CATS.map(label).includes(t))).toHaveLength(8)
  })

  it.each([1, 3, 5, 6, 8])('%i satır: uyarı (18+) yazılı, oran ve yasak sözcük yok, her şey güvenli alanda', (n) => {
    const { texts, all } = draw(n)
    expect(all.join(' ')).toContain(DISCLAIMER)
    expect(DISCLAIMER).toContain('18+')
    expect(DISCLAIMER).toContain('bahis tavsiyesi değildir')
    const joined = all.filter((t) => !DISCLAIMER.includes(t)).join(' | ').toLocaleLowerCase('tr')
    expect(joined).not.toMatch(/\boran\b|kupon|oyna|garanti|kesin kazan|banko/)
    for (const t of texts) {
      expect(t.y, t.text).toBeGreaterThanOrEqual(SAFE_AREA.top)
      expect(t.y, t.text).toBeLessThanOrEqual(SAFE_AREA.bottom)
      const left = t.align === 'right' ? t.x - t.width : t.align === 'center' ? t.x - t.width / 2 : t.x
      expect(left, t.text).toBeGreaterThanOrEqual(0)
      expect(left + t.width, t.text).toBeLessThanOrEqual(STORY.width)
    }
  })
})

describe('giriş metinleri ve sayfalama', () => {
  const intro = { headline: '9 farklı kategorideki taramalarımızdan bazıları', listed: 'Bugün sitemizde 57 maç analizi listelendi' }
  const drawPage = (n: number, page: number, withIntro = intro) => {
    const { ctx, texts } = recordingContext()
    drawMixedStory(ctx, mixedStoryPages(selection(n), '17 Aralık 2026 Perşembe', withIntro)[page], null)
    return { texts, all: texts.map((t) => t.text) }
  }

  it('başlık ve sayı satırı yalnızca 1. görselde; uyarı ve 18+ her görselde', () => {
    const pages = mixedStoryPages(selection(17), 'x', intro)
    expect(pages.map((p) => p.intro)).toEqual([intro, null, null])
    for (let page = 0; page < 3; page++) {
      const { all } = drawPage(17, page)
      expect(all.includes(intro.headline)).toBe(page === 0)
      expect(all.includes(intro.listed)).toBe(page === 0)
      expect(all.join(' ')).toContain(DISCLAIMER)
      expect(all.join(' ')).toContain('18+')
    }
  })

  it('giriş metni yoksa (liste boş) satırı çizilmez, kartlar yukarı kayar', () => {
    const none = drawPage(3, 0, { headline: null, listed: null } as never)
    expect(none.all.some((t) => t.includes('taramalarımızdan'))).toBe(false)
    const firstCard = (texts: { text: string; y: number }[]) => texts.find((t) => t.text === 'Galatasaray' || t.text.startsWith('Galatasaray'))!.y
    expect(firstCard(none.texts)).toBeLessThan(firstCard(drawPage(3, 0).texts))
  })

  it.each([1, 3, 5, 6, 8])('%i satır ve uzun giriş metni: her şey güvenli alanda, metin kesilmeden', (n) => {
    const long = { headline: '17 farklı kategorideki taramalarımızdan bazıları ve biraz daha uzun bir başlık denemesi', listed: '17 Aralık sitemizde 1234 maç analizi listelendi' }
    const { texts, all } = drawPage(n, 0, long)
    // Uzun başlık iki satıra bölünür; "…" ile kesilmez.
    expect(all.join(' ')).toContain(long.headline)
    expect(all).toContain(long.listed)
    for (const t of texts) {
      expect(t.y, t.text).toBeGreaterThanOrEqual(SAFE_AREA.top)
      expect(t.y, t.text).toBeLessThanOrEqual(SAFE_AREA.bottom)
      const left = t.align === 'right' ? t.x - t.width : t.align === 'center' ? t.x - t.width / 2 : t.x
      expect(left + t.width, t.text).toBeLessThanOrEqual(SAFE_AREA.right)
    }
  })
})

describe('alt blok: Instagram güvenli alanı, X hesabı, sol işaret', () => {
  const intro = { headline: '17 farklı kategorideki taramalarımızdan bazıları ve biraz daha uzun bir başlık denemesi', listed: 'Bugün sitemizde 57 maç analizi listelendi' }
  const drawWith = (n: number, texts?: Parameters<typeof drawMixedStory>[3]) => {
    const { ctx, texts: drawn, calls } = recordingContext()
    drawMixedStory(ctx, mixedStoryPages(selection(n), '17 Aralık 2026 Perşembe', intro)[0], null, texts)
    return { drawn, calls, all: drawn.map((t) => t.text) }
  }
  /** Satırın en alt noktası: taban çizgisi + kuyruk payı (drawFooter'daki hesap) */
  const bottomOf = (t: { y: number; size: number }) => t.y + Math.round(t.size * 0.28) + 2

  it.each([1, 3, 5, 6, 7, 8])('%i satır: uyarı ve 18+ eksiksiz, bitişi y ≤ 1580; üst blok y ≥ 250', (n) => {
    const { drawn, all } = drawWith(n)
    expect(MIXED_FOOTER_BOTTOM).toBe(1580)
    expect(all.join(' ')).toContain(DISCLAIMER)
    const disclaimerLines = drawn.filter((t) => DISCLAIMER.includes(t.text) && t.text.length > 3)
    expect(disclaimerLines.at(-1)!.text.endsWith('18+')).toBe(true)
    for (const t of drawn) {
      expect(bottomOf(t), t.text).toBeLessThanOrEqual(MIXED_FOOTER_BOTTOM)
      expect(t.y, t.text).toBeGreaterThanOrEqual(SAFE_AREA.top)
      // Uyarı hiçbir satırda kesilmez.
      expect(t.text.endsWith('…'), t.text).toBe(false)
    }
  })

  it('X hesabı Instagram satırında, aralarında "·" ile', () => {
    const { drawn, all } = drawWith(8)
    expect(all).toEqual(expect.arrayContaining(['Instagram:', '@gollazim', '·', 'X:', '@footveri', 'Telegram:']))
    const y = (text: string) => drawn.find((t) => t.text === text)!.y
    expect(y('X:')).toBe(y('Instagram:'))
    expect(y('·')).toBe(y('Instagram:'))
    const x = (text: string) => drawn.find((t) => t.text === text)!.x
    expect(x('@gollazim')).toBeLessThan(x('·'))
    expect(x('·')).toBeLessThan(x('X:'))
  })

  it('Instagram boşsa X kendi satırında yer alır', () => {
    const { drawn, all } = drawWith(3, { telegram: 'https://t.me/x', instagram: '', disclaimer: '', hashtags: '' })
    expect(all).not.toContain('Instagram:')
    expect(all).toEqual(expect.arrayContaining(['X:', '@footveri']))
    expect(drawn.find((t) => t.text === 'X:')!.y).toBeGreaterThan(drawn.find((t) => t.text === 'Telegram:')!.y)
  })

  it('satırların solunda işaret (nokta) çizilmez', () => {
    // Görseldeki tek daire çizimi noktaydı; yıldızlar çizgiyle çizilir.
    expect(drawWith(8).calls.some(([name]) => name === 'arc')).toBe(false)
  })
})

describe('karma görsel çıktısı sabit', () => {
  // Maç öncesi karma görselin bütün çizim çağrıları (alt blok dahil: Telegram, Instagram · X, uyarı).
  // Karma sonuç görselindeki değişiklikler bu çıktıyı değiştirmemeli.
  it.each([1, 5, 8])('%i satır: çizim çağrıları anlık görüntüyle birebir aynı', (n) => {
    const { ctx, calls } = recordingContext()
    drawMixedStory(ctx, mixedStoryPages(selection(n), '17 Aralık 2026 Perşembe', { headline: '3 farklı kategorideki taramalarımızdan bazıları', listed: 'Bugün sitemizde 57 maç analizi listelendi' })[0], null)
    expect(JSON.stringify(calls)).toMatchSnapshot()
  })
})
