import { describe, expect, it } from 'vitest'
import { defaultThresholds, type CategoryId } from '../../config/categories'
import { MIXED_STORY_INTRO } from '../../config/mixedStoryTexts'
import type { Match, Pick, SharedPick } from '../../types'
import { analyzeCategory, analyzeDay, listedCategoriesByMatch } from '../analysis/engine'
import { makeMatch } from '../analysis/testUtils'
import { buildStats } from '../stats/statsEngine'
import {
  MIXED_PAGE_SIZE,
  listedCategoryCount,
  listedMatchCount,
  mixedCandidates,
  mixedIntro,
  pairKey,
  paginateMixed,
  recordMixedShare,
  resolveMixed,
  shareGroups,
  shortDayLabel,
  toggleCategory,
  togglePair,
  type MixedCandidate,
} from './mixed'
import { recordShare, sharedPicksOnly } from './shared'

const DAY = '2026-10-05'
const a = makeMatch({ over25Pct: 80, bttsPct: 90 }, { id: 'a', time: '20:00', date: DAY })
const b = makeMatch({ over25Pct: 95, bttsPct: 85 }, { id: 'b', time: '18:00', date: DAY })
const c = makeMatch({ over25Pct: 88 }, { id: 'c', time: '21:00', date: DAY })
const weak = makeMatch({ over25Pct: 40, bttsPct: 30 }, { id: 'weak', date: DAY })
const analysis = {
  over25: analyzeCategory([a, b, c, weak], 'over25', 75),
  btts: analyzeCategory([a, b, c, weak], 'btts', 75),
}
const candidates = mixedCandidates(analysis)
const keysOf = (list: MixedCandidate[]) => list.map((x) => x.key)

describe('karma seçim', () => {
  it('her (maç + kategori) bir satırdır; aynı maç iki kategoride iki ayrı satırdır, eşiği geçmeyen yoktur', () => {
    expect(keysOf(candidates)).toEqual(['over25|b', 'over25|c', 'over25|a', 'btts|a', 'btts|b'])
    expect(pairKey('btts', 'a')).toBe('btts|a')
  })

  it('varsayılan: hiçbir şey seçili değildir', () => {
    expect(resolveMixed(candidates, [])).toEqual({ selected: [], missing: 0 })
  })

  it('kategoriden bağımsız seçilir; bir kategorideki seçim diğerini etkilemez', () => {
    let keys = togglePair([], 'over25|a')
    keys = togglePair(keys, 'btts|b')
    expect(keysOf(resolveMixed(candidates, keys).selected).sort()).toEqual(['btts|b', 'over25|a'])
    // Aynı maçın öteki kategorisi seçilmemiştir.
    expect(keys).not.toContain('btts|a')
    expect(togglePair(keys, 'over25|a')).toEqual(['btts|b'])
  })

  it('görsel sırası saate göredir, aynı saatte yüzdeye göre; işaretleme ve kategori sırası etkilemez', () => {
    const keys = ['btts|a', 'over25|c', 'over25|a', 'over25|b']
    expect(keysOf(resolveMixed(candidates, keys).selected)).toEqual(['over25|b', 'btts|a', 'over25|a', 'over25|c'])
  })

  it('listede artık olmayan seçim görsele girmez ve sayılır', () => {
    const { selected, missing } = resolveMixed(candidates, ['over25|a', 'over25|weak', 'cards|x'])
    expect(keysOf(selected)).toEqual(['over25|a'])
    expect(missing).toBe(2)
  })

  it('kategori düğmesi yalnızca o kategorinin satırlarını seçer / kaldırır', () => {
    const on = toggleCategory(['btts|a'], candidates, 'over25')
    expect(on.sort()).toEqual(['btts|a', 'over25|a', 'over25|b', 'over25|c'])
    expect(toggleCategory(on, candidates, 'over25')).toEqual(['btts|a'])
  })
})

describe('sayfalama', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => i)

  it("sayfa başına en fazla 8 satır; 8'den fazlası birden çok görsele bölünür", () => {
    expect(MIXED_PAGE_SIZE).toBe(8)
    expect(paginateMixed(many(0))).toEqual([])
    expect(paginateMixed(many(8)).map((p) => p.length)).toEqual([8])
    expect(paginateMixed(many(9)).map((p) => p.length)).toEqual([8, 1])
    expect(paginateMixed(many(17)).map((p) => p.length)).toEqual([8, 8, 1])
    // Hiçbir satır kaybolmaz ya da tekrarlanmaz.
    expect(paginateMixed(many(17)).flat()).toEqual(many(17))
  })
})

describe('paylaşılan işaretleme', () => {
  /** AppContext.recordShared'in veritabanısız eşi: aynı saf kayıt fonksiyonu (recordShare) */
  const store = (initial: SharedPick[] = []) => {
    const records = [...initial]
    const calls: { categoryId: CategoryId; ids: string[] }[] = []
    const record = async (categoryId: CategoryId, matches: Match[]) => {
      calls.push({ categoryId, ids: matches.map((m) => m.id) })
      const added = recordShare(records, { date: DAY, categoryId, matches, now: '2026-10-05T10:00:00.000Z' })
      records.push(...added)
      return added
    }
    return { records, calls, record }
  }
  const frozen = (matchId: string, categoryId: CategoryId): Pick => ({
    id: `${matchId}|${categoryId}`,
    matchId,
    categoryId,
    date: DAY,
    percent: 80,
    threshold: 75,
    outcome: 'won',
    frozenAt: '2026-10-05T03:00:00.000Z',
  })
  const allPicks = candidates.map((x) => frozen(x.prediction.match.id, x.categoryId))

  it('çiftler kategoriye göre gruplanır; her kategori kendi maçlarıyla, kategori görselindeki yoldan kaydedilir', async () => {
    const selected = resolveMixed(candidates, ['over25|a', 'btts|b', 'over25|c']).selected
    expect(shareGroups(selected).map((g) => [g.categoryId, g.matches.map((m) => m.id)])).toEqual([
      ['over25', ['a', 'c']],
      ['btts', ['b']],
    ])
    const s = store()
    expect(await recordMixedShare(selected, s.record)).toEqual({ added: 3, late: 0 })
    expect(s.calls).toEqual([
      { categoryId: 'over25', ids: ['a', 'c'] },
      { categoryId: 'btts', ids: ['b'] },
    ])
  })

  it('yalnızca seçilen çiftler paylaşılan sayılır: aynı maçın seçilmeyen kategorisi ve seçilmeyen maçlar sayılmaz', async () => {
    const s = store()
    await recordMixedShare(resolveMixed(candidates, ['over25|a', 'btts|b']).selected, s.record)
    expect(s.records.map((r) => `${r.categoryId}|${r.matchId}`).sort()).toEqual(['btts|b', 'over25|a'])
    // İstatistik tarafı ("Paylaşılan ve tüm öneriler") aynı gün + kategori + maç eşleşmesiyle okur.
    const shared = sharedPicksOnly(allPicks, s.records)
    expect(shared.map((p) => `${p.categoryId}|${p.matchId}`).sort()).toEqual(['btts|b', 'over25|a'])
    expect(buildStats(shared).overall.won).toBe(2)
    expect(buildStats(allPicks).overall.won).toBe(5)
  })

  it('zaten paylaşılmış çift yeniden kaydedilmez; eski kayıtlar korunur', async () => {
    const s = store()
    await recordMixedShare(resolveMixed(candidates, ['over25|a']).selected, s.record)
    const before = [...s.records]
    expect(await recordMixedShare(resolveMixed(candidates, ['over25|a', 'btts|a']).selected, s.record)).toEqual({ added: 1, late: 0 })
    expect(s.records.slice(0, before.length)).toEqual(before)
    expect(s.records).toHaveLength(2)
  })

  it('maç başladıktan sonra indirilirse kategori görselindeki gibi işaretlenir', async () => {
    const s = store()
    const lateRecord = async (categoryId: CategoryId, matches: Match[]) => {
      const added = recordShare(s.records, { date: DAY, categoryId, matches, now: '2026-10-05T17:30:00.000Z' })
      s.records.push(...added)
      return added
    }
    // 18:00 TSİ = 15:00 UTC başlamış, 21:00 TSİ başlamamış.
    expect(await recordMixedShare(resolveMixed(candidates, ['over25|b', 'over25|c']).selected, lateRecord)).toEqual({ added: 2, late: 1 })
  })

  it('seçim yoksa hiçbir kayıt açılmaz', async () => {
    const s = store()
    expect(await recordMixedShare([], s.record)).toEqual({ added: 0, late: 0 })
    expect(s.calls).toEqual([])
  })
})

describe('giriş metinleri: N (kategori) ve X (maç)', () => {
  const listed = (entries: [string, CategoryId[]][]) => new Map(entries)

  it('N: en az bir listelenmiş maçı olan benzersiz kategori sayısı (sabit değil)', () => {
    expect(listedCategoryCount(listed([]))).toBe(0)
    expect(listedCategoryCount(listed([['a', ['over25', 'btts']], ['b', ['over25']], ['c', ['ht05']]]))).toBe(3)
    expect(listedCategoryCount(listed([['a', ['over25']], ['b', ['over25']]]))).toBe(1)
  })

  it('X: aynı maç birden çok kategoride listelendiyse bir kez sayılır', () => {
    expect(listedMatchCount(listed([['a', ['over25', 'btts', 'ht05']], ['b', ['over25']]]))).toBe(2)
    expect(listedMatchCount(listed([]))).toBe(0)
  })

  it('günlük veriden: taranan ama listeye girmeyen maçlar sayılmaz', () => {
    const day = listedCategoriesByMatch(analyzeDay([a, b, c, weak], defaultThresholds(), 'percent'))
    // a ve b iki kategoride (2.5 ÜST, KG VAR), c yalnızca 2.5 ÜST'te; weak hiçbir listede değil.
    expect(day.has('weak')).toBe(false)
    expect(listedMatchCount(day)).toBe(3)
    expect(listedCategoryCount(day)).toBe(2)
    expect(mixedIntro(day, DAY, DAY)).toEqual({
      headline: '2 farklı kategorideki taramalarımızdan bazıları',
      listed: 'Bugün sitemizde 3 maç analizi listelendi',
    })
  })

  it('N = 1: "Bugünün taramalarından"', () => {
    expect(mixedIntro(listed([['a', ['over25']], ['b', ['over25']]]), DAY, DAY)).toEqual({
      headline: 'Bugünün taramalarından',
      listed: 'Bugün sitemizde 2 maç analizi listelendi',
    })
  })

  it('görselin günü bugün değilse "Bugün" yerine tarih yazar', () => {
    const many = listed([['a', ['over25', 'btts']], ['b', ['ht05']]])
    expect(mixedIntro(many, '2026-12-17', '2026-12-18')).toEqual({
      headline: '3 farklı kategorideki taramalarımızdan bazıları',
      listed: '17 Aralık sitemizde 2 maç analizi listelendi',
    })
    expect(mixedIntro(listed([['a', ['over25']]]), '2026-12-17', '2026-12-18').headline).toBe('17 Aralık taramalarından')
    expect(shortDayLabel('2026-10-05')).toBe('5 Ekim')
    expect(JSON.stringify(mixedIntro(many, '2026-12-17', '2026-12-18'))).not.toMatch(/Bugün/)
  })

  it('liste boşsa metin yoktur; metinler ayarlanabilir şablondan gelir ve nötrdür', () => {
    expect(mixedIntro(listed([]), DAY, DAY)).toEqual({ headline: null, listed: null })
    const custom = { ...MIXED_STORY_INTRO, headline: '{kategori} kategori · {mac} maç' }
    expect(mixedIntro(listed([['a', ['over25', 'btts']]]), DAY, DAY, custom).headline).toBe('2 kategori · 1 maç')
    for (const text of Object.values(MIXED_STORY_INTRO)) {
      expect(text.toLocaleLowerCase('tr')).not.toMatch(/tavsiye|garanti|kazan|kupon|banko|oyna/)
    }
    expect(MIXED_STORY_INTRO.listedToday).toContain('listelendi')
  })
})
