import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCategory, type CategoryId } from '../../config/categories'
import { MIXED_RESULT_TEXTS } from '../../config/mixedStoryTexts'
import type { Match, MatchResult, Pick, PickOutcome, SharedPick } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { db } from '../data/dexie/db'
import { matchesRepo } from '../data/dexie/matchesRepo'
import { picksRepo } from '../data/dexie/picksRepo'
import { resultsRepo } from '../data/dexie/resultsRepo'
import { sharedRepo } from '../data/dexie/sharedRepo'
import { mixedResultStoryPages } from '../image/mixedResultStory'
import { pairKey } from './mixed'
import {
  defaultResultDate,
  defaultResultSelection,
  loadMixedResultCandidates,
  loadMixedResultSource,
  mixedResultCandidates,
  mixedResultCounts,
  mixedResultIntro,
  paginateResults,
  resolveResultSelection,
  resultDateOptions,
  type MixedResultCandidate,
  type MixedResultReader,
} from './mixedResult'
import { sharedId } from './shared'

const DAY = '2026-12-17'
const TODAY = '2026-12-18'

const match = (id: string, time: string, date = DAY): Match => makeMatch({}, { id, date, time, home: `Ev ${id}`, away: `Dep ${id}`, league: 'England · Premier League' })
const shared = (categoryId: CategoryId, matchId: string, date = DAY, removedAt?: string): SharedPick => ({
  id: sharedId(date, categoryId, matchId, `${date}T10:00:00.000Z`),
  date,
  categoryId,
  matchId,
  sharedAt: `${date}T10:00:00.000Z`,
  afterKickoff: false,
  ...(removedAt && { removedAt }),
})
const pick = (categoryId: CategoryId, matchId: string, outcome: PickOutcome, date = DAY): Pick =>
  ({ id: `${matchId}|${categoryId}`, matchId, categoryId, date, percent: 80, threshold: 70, outcome, frozenAt: `${date}T09:00:00.000Z` }) as Pick
const result = (matchId: string, ft: [number, number]): MatchResult => ({
  matchId,
  status: 'completed',
  htHome: 0,
  htAway: 0,
  ftHome: ft[0],
  ftAway: ft[1],
  cornersHome: 5,
  cornersAway: 6,
  cardsHome: 2,
  cardsAway: 1,
  updatedAt: `${DAY}T22:00:00.000Z`,
})

// m1 iki kategoride paylaşıldı (iki ayrı çift), m2 gerçekleşmedi, m3 sonucu yok (bekliyor), m4 kaydı çıkarıldı.
const MATCHES = [match('m1', '20:00'), match('m2', '18:00'), match('m3', '21:00'), match('m4', '19:00')]
const SHARED = [shared('over25', 'm1'), shared('btts', 'm1'), shared('over25', 'm2'), shared('corners95', 'm3'), shared('btts', 'm4', DAY, `${DAY}T11:00:00.000Z`)]
const PICKS = [pick('over25', 'm1', 'won'), pick('btts', 'm1', 'lost'), pick('over25', 'm2', 'lost'), pick('corners95', 'm3', 'pending'), pick('btts', 'm4', 'won')]
const RESULTS = { m1: result('m1', [2, 1]), m2: result('m2', [1, 0]) }

const candidates = () => mixedResultCandidates({ date: DAY, shared: SHARED, picks: PICKS, matches: MATCHES, results: RESULTS })

describe('karma sonuç: kaynak ve seçim', () => {
  it('günün geçerli paylaşılan çiftleri listelenir (çıkarılan kayıt yok), saat sırasıyla; aynı maç iki kategoride iki satır', () => {
    const list = candidates()
    expect(list.map((c) => [c.time, c.matchId, c.categoryId, c.status, c.score])).toEqual([
      ['18:00', 'm2', 'over25', 'lost', '1-0'],
      ['20:00', 'm1', 'over25', 'won', '2-1'],
      ['20:00', 'm1', 'btts', 'lost', '2-1'],
      ['21:00', 'm3', 'corners95', 'pending', null],
    ])
    expect(list.some((c) => c.matchId === 'm4')).toBe(false)
  })

  it('sonucu girilmiş çiftler varsayılan seçili; bekleyen ve değerlendirilemeyen varsayılan dışında', () => {
    const list = candidates()
    const keys = defaultResultSelection(list)
    expect(keys).toEqual([pairKey('over25', 'm2'), pairKey('over25', 'm1'), pairKey('btts', 'm1')])
    expect(keys).not.toContain(pairKey('corners95', 'm3'))
    const voided = { ...list[0], status: 'void' as const }
    expect(defaultResultSelection([voided])).toEqual([])
  })

  it('kullanıcı bekleyen satırı elle seçebilir; seçim listedeki sırayı korur', () => {
    const list = candidates()
    const keys = [pairKey('corners95', 'm3'), pairKey('over25', 'm2')]
    expect(resolveResultSelection(list, keys).map((c) => c.key)).toEqual([pairKey('over25', 'm2'), pairKey('corners95', 'm3')])
  })
})

describe('karma sonuç: sayaçlar', () => {
  it('N farklı kategori, X sonuçlanan, Y gerçekleşen; bekleyen sayaçlara girmez', () => {
    const list = candidates()
    expect(mixedResultCounts(resolveResultSelection(list, defaultResultSelection(list)))).toEqual({ categories: 2, decided: 3, realized: 1, pending: 0, percent: 33 })
    expect(mixedResultCounts(list)).toEqual({ categories: 3, decided: 3, realized: 1, pending: 1, percent: 33 })
    expect(mixedResultCounts([])).toEqual({ categories: 0, decided: 0, realized: 0, pending: 0, percent: null })
  })

  it('yüzde kategori sonuç görselindeki kural (Y/X, tam sayıya yuvarlama) ve n ile yazılır', () => {
    const list = candidates()
    const intro = mixedResultIntro(list, DAY)
    expect(intro.headline).toBe('3 farklı kategorideki taramalarımızın sonuçları')
    expect(intro.summary).toBe('3 analiz sonuçlandı · 1 tanesi gerçekleşti · %33 (n=3)')
    expect(intro.pending).toBe('1 analiz sonucu bekliyor')
  })

  it('tek kategoride başlık kategori adıyla; sonuçlanan yoksa yüzde yazılmaz', () => {
    const only = candidates().filter((c) => c.categoryId === 'corners95')
    const intro = mixedResultIntro(only, DAY)
    expect(intro.headline).toBe(`${getCategory('corners95').label} taramalarımızın sonuçları`)
    expect(intro.summary).toBe(MIXED_RESULT_TEXTS.noDecided)
    expect(intro.summary).not.toContain('%')
  })

  it('metinlerde bahis ya da kesinlik dili yok', () => {
    const all = [...Object.values(MIXED_RESULT_TEXTS), mixedResultIntro(candidates(), DAY).summary].join(' ').toLocaleLowerCase('tr')
    for (const word of ['tuttu', 'yattı', 'kazandı', 'kaybetti', 'garanti', 'kesin', 'bahis', 'kupon', 'oran']) expect(all, word).not.toContain(word)
  })
})

describe('karma sonuç: gün', () => {
  const s = [shared('over25', 'a', '2026-12-10'), shared('over25', 'b', '2026-12-15'), shared('over25', 'c', TODAY)]
  const p = [pick('over25', 'a', 'won', '2026-12-10'), pick('over25', 'b', 'pending', '2026-12-15'), pick('over25', 'c', 'won', TODAY)]

  it('varsayılan: sonuçlanmış paylaşılan çifti olan bugünden önceki en yakın gün', () => {
    expect(defaultResultDate(s, p, TODAY)).toBe('2026-12-10')
    // Çıkarılmış kayıt sayılmaz.
    expect(defaultResultDate([shared('over25', 'a', '2026-12-10', 'x'), s[1]], p, TODAY)).toBe('2026-12-15')
    expect(defaultResultDate([], [], TODAY)).toBe(TODAY)
  })

  it('gün seçicide bugün ve paylaşılan kaydı olan günler, yeniden eskiye', () => {
    expect(resultDateOptions(s, TODAY)).toEqual([TODAY, '2026-12-15', '2026-12-10'])
    expect(resultDateOptions([], TODAY)).toEqual([TODAY])
  })
})

describe('karma sonuç: sayfalama', () => {
  const many = (n: number): MixedResultCandidate[] =>
    Array.from({ length: n }, (_, i) => ({ ...candidates()[0], key: `k${i}`, matchId: `x${i}` }))

  it('sayfa başına en fazla 8 satır; başlık ve sayaçlar yalnızca ilk sayfada, sayılar bütün seçimden', () => {
    expect(paginateResults(many(8)).map((p) => p.length)).toEqual([8])
    expect(paginateResults(many(17)).map((p) => p.length)).toEqual([8, 8, 1])
    const rows = many(9)
    const pages = mixedResultStoryPages(rows, DAY, '17 Aralık 2026', mixedResultIntro(rows, DAY))
    expect(pages.map((p) => [p.page, p.pages, p.rows.length, p.total])).toEqual([
      [1, 2, 8, 9],
      [2, 2, 1, 9],
    ])
    expect(pages[0].intro?.summary).toBe('9 analiz sonuçlandı · 0 tanesi gerçekleşti · %0 (n=9)')
    expect(pages[1].intro).toBeNull()
    expect(mixedResultStoryPages([], DAY, 'x', null)).toEqual([])
  })
})

describe('karma sonuç: kayıt oluşturmaz', () => {
  const reader: MixedResultReader = { shared: sharedRepo, picks: picksRepo, matches: matchesRepo, results: resultsRepo }

  beforeEach(async () => {
    await db.delete()
    await db.open()
    await db.matches.bulkPut(MATCHES)
    await db.sharedPicks.bulkPut(SHARED)
    await db.picks.bulkPut(PICKS)
    await db.results.bulkPut(Object.values(RESULTS))
  })
  afterAll(async () => {
    await db.delete()
  })

  it('yükleme, seçim ve sayfa üretimi paylaşım kayıtlarına yazmaz ve onları değiştirmez', async () => {
    const before = await db.sharedPicks.toArray()
    const addMany = vi.spyOn(sharedRepo, 'addMany')
    const markRemoved = vi.spyOn(sharedRepo, 'markRemoved')
    const source = await loadMixedResultSource(reader)
    const date = defaultResultDate(source.shared, source.picks, TODAY)
    expect(date).toBe(DAY)
    const list = await loadMixedResultCandidates(date, source, reader)
    const selected = resolveResultSelection(list, defaultResultSelection(list))
    mixedResultStoryPages(selected, date, '17 Aralık 2026', mixedResultIntro(selected, date))
    expect(selected).toHaveLength(3)
    expect(addMany).not.toHaveBeenCalled()
    expect(markRemoved).not.toHaveBeenCalled()
    expect(await db.sharedPicks.toArray()).toEqual(before)
    expect(await db.picks.count()).toBe(PICKS.length)
  })

  it('panel ve görsel kodu kayıt yoluna (recordShared, addMany, markRemoved) hiç dokunmaz', () => {
    for (const file of ['src/components/MixedResultPanel.tsx', 'src/services/story/mixedResult.ts', 'src/services/image/mixedResultStory.ts']) {
      const source = readFileSync(resolve(file), 'utf8')
      expect(source, file).not.toMatch(/recordShared|recordMixedShare|recordShare\(|addMany|markRemoved|removeShared|\.put\(|\.bulkPut\(/)
    }
  })
})
