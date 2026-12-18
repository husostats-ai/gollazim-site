import { describe, expect, it } from 'vitest'
import { getCategory, type CategoryId } from '../../config/categories'
import { DISCLAIMER } from '../../config/disclaimer'
import { MIXED_RESULT_LABELS, MIXED_RESULT_TEXTS } from '../../config/mixedStoryTexts'
import type { ResultStatus } from '../stats/categoryResult'
import { mixedResultIntro, type MixedResultCandidate } from '../story/mixedResult'
import { MIXED_FOOTER_BOTTOM } from './mixedStory'
import { drawMixedResultStory, mixedResultFileName, mixedResultStoryPages, statusLine } from './mixedResultStory'
import { recordingContext } from './recordingContext'
import { SAFE_AREA, STORY } from './storyLayout'

// Karma sonuç görseli: gerçek tuval yoktur; yazılan metinler ve konumları kaydedilir.

const DAY = '2026-12-17'
const TEAMS = ['Galatasaray', 'Fenerbahçe', 'Peterborough United', 'Bosnia Herzegovina U21', 'İstanbul Başakşehir', 'Ipswich Town U21']
const CATS: CategoryId[] = ['over25', 'btts', 'corners95', 'homeWin15']
const STATUSES: ResultStatus[] = ['won', 'lost', 'won', 'pending']
const row = (i: number): MixedResultCandidate => {
  const status = STATUSES[i % STATUSES.length]
  return {
    key: `${CATS[i % CATS.length]}|m${i}`,
    categoryId: CATS[i % CATS.length],
    matchId: `m${i}`,
    home: TEAMS[i % TEAMS.length],
    away: TEAMS[(i + 3) % TEAMS.length],
    time: `${String(12 + (i % 10)).padStart(2, '0')}:00`,
    status,
    score: status === 'pending' ? null : `${i % 4}-${i % 3}`,
    detail: CATS[i % CATS.length] === 'corners95' && status !== 'pending' ? 'Korner 11' : '',
  }
}
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i))

const draw = (n: number, page = 0) => {
  const selected = rows(n)
  const { ctx, texts } = recordingContext()
  drawMixedResultStory(ctx, mixedResultStoryPages(selected, DAY, '17 Aralık 2026', mixedResultIntro(selected, DAY))[page], null)
  return { drawn: texts, all: texts.map((t) => t.text) }
}
const bottomOf = (t: { y: number; size: number }) => t.y + Math.round(t.size * 0.28) + 2

describe('karma sonuç görseli', () => {
  it('başlık, sayaç satırı ve satırlar: kategori, saat, skor ve nötr durum etiketi', () => {
    const { all } = draw(4)
    const text = all.join(' | ')
    expect(all).toEqual(expect.arrayContaining(['17 ARALIK', MIXED_RESULT_TEXTS.title, MIXED_RESULT_TEXTS.tail]))
    expect(all).toContain('4 farklı kategorideki taramalarımızın sonuçları')
    expect(all).toContain('3 analiz sonuçlandı · 2 tanesi gerçekleşti · %67 (n=3)')
    expect(all).toContain('1 analiz sonucu bekliyor')
    for (const id of CATS) expect(all).toContain(getCategory(id).label)
    expect(text).toContain(MIXED_RESULT_LABELS.won)
    expect(text).toContain(MIXED_RESULT_LABELS.lost)
    expect(text).toContain(MIXED_RESULT_LABELS.pending)
    expect(text).toContain('Korner 11')
    expect(all).toEqual(expect.arrayContaining(['0-0', '1-1', '—']))
    expect(text).toMatch(/12:00/)
  })

  it('bahis dili, kulüp logosu, @necesito35, Telegram yok; alt blokta Instagram · X ve standart uyarı', () => {
    const { all } = draw(8)
    const text = all.join(' ').toLocaleLowerCase('tr')
    for (const word of ['tuttu', 'tutmadı', 'yattı', 'kazandı', 'kaybetti', 'kesin', 'necesito35']) expect(text, word).not.toContain(word)
    expect(all).toEqual(expect.arrayContaining(['Instagram:', '@gollazim', 'X:', '@footveri']))
    // Telegram satırı yok (maç öncesi karma görselde var; o görsel değişmez).
    expect(all.some((t) => t.includes('Telegram') || t.includes('t.me/'))).toBe(false)
    expect(all.join(' ')).toContain(DISCLAIMER)
  })

  it.each([1, 3, 5, 8])('%i satır: içerik y ≥ 250 ve alt blok y ≤ 1580; hiçbir şey tuval dışına taşmaz', (n) => {
    const { drawn } = draw(n)
    for (const t of drawn) {
      expect(t.y, t.text).toBeGreaterThanOrEqual(SAFE_AREA.top)
      expect(bottomOf(t), t.text).toBeLessThanOrEqual(MIXED_FOOTER_BOTTOM)
      const left = t.align === 'right' ? t.x - t.width : t.align === 'center' ? t.x - t.width / 2 : t.x
      expect(left, t.text).toBeGreaterThanOrEqual(0)
      expect(left + t.width, t.text).toBeLessThanOrEqual(STORY.width)
    }
  })

  it('ikinci sayfada başlık ve sayaçlar yok, sayfa numarası var', () => {
    const { all } = draw(9, 1)
    expect(all).toContain('17 Aralık 2026  •  9 analiz  •  Saatler TSİ  •  2/2')
    expect(all.some((t) => t.includes('farklı kategorideki'))).toBe(false)
    expect(all.some((t) => t.includes('sonuçlandı'))).toBe(false)
  })

  it('dosya adı ve durum satırı', () => {
    expect(mixedResultFileName({ page: 1, pages: 1 }, DAY)).toBe('gollazim-karma-sonuc-2026-12-17.png')
    expect(mixedResultFileName({ page: 2, pages: 3 }, DAY)).toBe('gollazim-karma-sonuc-2026-12-17-2.png')
    expect(statusLine({ status: 'won', detail: 'Korner 11' })).toBe('Gerçekleşti  ·  Korner 11')
    expect(statusLine({ status: 'pending', detail: '' })).toBe('Bekliyor')
  })
})
