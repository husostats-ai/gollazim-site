import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { defaultThresholds, type CategoryId } from '../../config/categories'
import type { Match, MatchResult, MatchStatus, Pick, UyariFreeze } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { matchesRepo } from '../data'
import { db } from '../data/dexie/db'
import { buildAlertFile, buildAlertFileWithTargets, alertFileText, type AlertInput } from './build'
import { importFromKayit, isAfterNotification, kayitDays, markOldRuleLines, uyariFreezeUpdates } from './freeze'
import { applyUyariFreeze } from './freezeStore'
import { alertOutcome, buildAlertStats, LEAGUE_MIN_N, oldRuleText, periodStart } from './stats'

const DAY = '2026-12-19'
/** 09:00 İstanbul */
const NOW = '2026-12-19T06:00:00.000Z'
let seq = 0

const freeze = (day: string, iyListe: boolean, lines: [CategoryId, string, number, number][] = []): UyariFreeze => ({
  day,
  iyListe,
  lines: lines.map(([categoryId, category, hit, n]) => ({ categoryId, category, hit, n, percent: Math.round((hit / n) * 1000) / 10 })),
  frozenAt: `${day}T06:00:00.000Z`,
})

const alerted = (day: string, f: UyariFreeze, league = 'Lig A'): Match => ({ ...makeMatch({}, { id: `m${++seq}`, date: day, time: '20:00', league, home: `Ev${seq}`, away: `Dep${seq}` }), uyariAtFreeze: f })

const result = (matchId: string, status: MatchStatus, ht: [number, number] | null, ft: [number, number] | null): MatchResult => ({
  matchId,
  status,
  htHome: ht?.[0] ?? null,
  htAway: ht?.[1] ?? null,
  ftHome: ft?.[0] ?? null,
  ftAway: ft?.[1] ?? null,
  cornersHome: null,
  cornersAway: null,
  cardsHome: null,
  cardsAway: null,
  updatedAt: NOW,
})

describe('uyarı istatistikleri: sonuç mevcut değerlendirmeyle (evaluatePick)', () => {
  it('İY listesi İY 0.5 ÜST sonucuna göre; bekliyor ve değerlendirilemedi ayrı, sayıma girmez', () => {
    const won = alerted(DAY, freeze(DAY, true))
    const lost = alerted(DAY, freeze(DAY, true))
    const waiting = alerted(DAY, freeze(DAY, true))
    const noResult = alerted(DAY, freeze(DAY, true))
    const postponed = alerted(DAY, freeze(DAY, true))
    const cancelled = alerted(DAY, freeze(DAY, true))
    const noHt = alerted(DAY, freeze(DAY, true))
    const results = [
      result(won.id, 'completed', [1, 0], [2, 1]),
      result(lost.id, 'completed', [0, 0], [1, 0]),
      result(waiting.id, 'pending', null, null),
      result(postponed.id, 'postponed', null, null),
      result(cancelled.id, 'cancelled', null, null),
      result(noHt.id, 'completed', null, [2, 0]), // ilk yarı girilmemiş: void
    ]
    const s = buildAlertStats([won, lost, waiting, noResult, postponed, cancelled, noHt], results, 'all', DAY)
    expect(s.iy).toEqual({ n: 2, won: 1, rate: 50, pending: 2, excluded: 3 })
    expect(s.matches).toBe(7)
  })

  it('lig oranı uyarıları kategori bazında; 2Y = maç − ilk yarı, KG VAR, 2.5 ÜST', () => {
    const a = alerted(DAY, freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 22, 24], ['btts', 'KG VAR', 8, 10]]))
    const b = alerted(DAY, freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 9, 10], ['over25', '2.5 ÜST', 10, 12]]))
    const c = alerted(DAY, freeze(DAY, false, [['ht05', 'İY 0.5 ÜST', 18, 20]]))
    const results = [
      result(a.id, 'completed', [1, 0], [1, 1]), // 2Y: 1 gol → Gerçekleşti; KG VAR Gerçekleşti
      result(b.id, 'completed', [2, 0], [2, 0]), // 2Y: 0 gol → Gerçekleşmedi; 2.5 ÜST: 2 → Gerçekleşmedi
      result(c.id, 'completed', [0, 0], [0, 1]), // İY 0-0 → Gerçekleşmedi
    ]
    const s = buildAlertStats([a, b, c], results, 'all', DAY)
    expect(s.byCategory.sh05).toMatchObject({ n: 2, won: 1, rate: 50 })
    expect(s.byCategory.btts).toMatchObject({ n: 1, won: 1, rate: 100 })
    expect(s.byCategory.over25).toMatchObject({ n: 1, won: 0, rate: 0 })
    expect(s.byCategory.ht05).toMatchObject({ n: 1, won: 0, rate: 0 })
    // İY listesinde olmayan maç İY listesi satırına girmez
    expect(s.iy.n).toBe(0)
    expect(s.leagueTotal).toMatchObject({ n: 5, won: 2 })
  })

  it('kıyas: uyarı anındaki ağırlıklı oran (toplam hit / toplam n) ile gerçekleşen, yalnızca sonuçlanmış uyarılarda', () => {
    const a = alerted(DAY, freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 22, 24]]))
    const b = alerted(DAY, freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 8, 10]]))
    const waiting = alerted(DAY, freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 1, 100]]))
    const s = buildAlertStats([a, b, waiting], [result(a.id, 'completed', [0, 0], [1, 0]), result(b.id, 'completed', [1, 0], [1, 0])], 'all', DAY)
    expect(s.compare.n).toBe(2)
    expect(s.compare.atAlert).toBeCloseTo((30 / 34) * 100, 6) // bekleyen (1/100) karışmaz
    expect(s.compare.realized).toBe(50)
  })

  it(`lig kırılımı: n ≥ ${LEAGUE_MIN_N} olan ligler, n'ye göre azalan`, () => {
    const make = (league: string, won: number, lost: number) =>
      [...Array.from({ length: won }, () => true), ...Array.from({ length: lost }, () => false)].map((ok) => {
        const m = alerted(DAY, freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 9, 10]]), league)
        return { m, r: result(m.id, 'completed', [0, 0], ok ? [1, 0] : [0, 0]) }
      })
    const rows = [...make('Büyük', 5, 2), ...make('Orta', 4, 1), ...make('Küçük', 3, 1)]
    const s = buildAlertStats(rows.map((x) => x.m), rows.map((x) => x.r), 'all', DAY)
    expect(s.leagues.map((l) => [l.name, l.n, l.won])).toEqual([
      ['Büyük', 7, 5],
      ['Orta', 5, 4],
    ])
    expect(s.leagues[0].atAlert).toBe(90)
  })

  it('dönem filtresi: son 7 gün / son 30 gün / tümü, uyarı gününe göre; gelecek gün sayılmaz', () => {
    expect(periodStart('7', DAY)).toBe('2026-12-13')
    expect(periodStart('30', DAY)).toBe('2026-11-20')
    expect(periodStart('all', DAY)).toBeNull()
    const days = ['2026-12-19', '2026-12-13', '2026-12-12', '2026-11-20', '2026-11-19', '2026-12-20']
    const ms = days.map((d) => alerted(d, freeze(d, true)))
    const rs = ms.map((m) => result(m.id, 'completed', [1, 0], [1, 0]))
    expect(buildAlertStats(ms, rs, '7', DAY).iy.n).toBe(2)
    expect(buildAlertStats(ms, rs, '30', DAY).iy.n).toBe(4)
    expect(buildAlertStats(ms, rs, 'all', DAY).iy.n).toBe(5)
  })

  it('uyarısı olmayan maç sayılmaz; alertOutcome yalnızca evaluatePick sonucunu verir', () => {
    const plain = makeMatch({}, { id: 'duz', date: DAY })
    expect(buildAlertStats([plain], [result('duz', 'completed', [1, 0], [1, 0])], 'all', DAY).matches).toBe(0)
    expect(alertOutcome('ht05', undefined)).toBe('pending')
    expect(alertOutcome('ht05', result('x', 'completed', [1, 0], [1, 0]))).toBe('won')
    expect(alertOutcome('btts', result('x', 'completed', [1, 0], [1, 0]))).toBe('lost')
    expect(alertOutcome('btts', result('x', 'cancelled', null, null))).toBe('excluded')
  })
})

describe('uyarı istatistikleri: eski kural satırları ayrı', () => {
  it('eskiKural satırı ana tabloya, kıyasa ve lig kırılımına girmez; İY listesi sayımı aynı kalır', () => {
    const mixed: UyariFreeze = {
      ...freeze(DAY, true, [
        ['sh05', '2Y 0.5 ÜST', 22, 24],
        ['over25', '2.5 ÜST', 9, 10],
      ]),
    }
    mixed.lines[0] = { ...mixed.lines[0], eskiKural: true }
    const onlyOld: UyariFreeze = freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 20, 22]])
    onlyOld.lines[0] = { ...onlyOld.lines[0], eskiKural: true }
    const a = alerted(DAY, mixed)
    const b = alerted(DAY, onlyOld)
    const results = [result(a.id, 'completed', [1, 0], [2, 1]), result(b.id, 'completed', [0, 0], [0, 1])]
    const s = buildAlertStats([a, b], results, 'all', DAY)
    expect(s.matches).toBe(1) // yalnız eski kural satırı olan maç uyarı sayılmaz
    expect(s.iy).toEqual({ n: 1, won: 1, rate: 100, pending: 0, excluded: 0 })
    expect(s.byCategory.sh05.n).toBe(0)
    expect(s.byCategory.over25).toEqual({ n: 1, won: 1, rate: 100, pending: 0, excluded: 0 })
    expect(s.leagueTotal.n).toBe(1)
    expect(s.compare).toEqual({ atAlert: 90, realized: 100, n: 1 })
    expect(s.oldRule).toEqual({ lines: 2, days: [DAY] })
    expect(oldRuleText(s.oldRule)).toBe('Eski kural nedeniyle sayılmayan: 2 satır (19 Aralık)')
    expect(oldRuleText(buildAlertStats([], [], 'all', DAY).oldRule)).toBeNull()
  })
})

// --- Dondurma ---

const target = (matchId: string, iyListe: boolean, lines: [CategoryId, string, number, number][] = []) => ({
  matchId,
  iyListe,
  lines: lines.map(([categoryId, category, hit, n]) => ({ categoryId, category, hit, n, percent: Math.round((hit / n) * 1000) / 10 })),
})

describe('uyariAtFreeze: dondurma ve güncelleme', () => {
  const m = (id: string, date = DAY, time = '20:00', f?: UyariFreeze): Match => ({ ...makeMatch({}, { id, date, time, home: `${id}E`, away: `${id}D` }), ...(f && { uyariAtFreeze: f }) })

  it('dosyadaki maçlar dondurulur; başka günün maçına ve dosyada olmayan maça dokunulmaz', () => {
    const ups = uyariFreezeUpdates(DAY, [target('a', true, [['sh05', '2Y 0.5 ÜST', 22, 24]])], [m('a'), m('b'), m('dun', '2026-12-18')], NOW, new Map())
    expect(ups).toEqual([{ matchId: 'a', value: { day: DAY, iyListe: true, lines: [{ categoryId: 'sh05', category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7 }], frozenAt: NOW, kural: 2 } }])
  })

  it('aynı gün yeniden: değişen güncellenir, aynısı yeniden yazılmaz, listeden çıkan başlamamış maç kaldırılır, başlamış maç korunur', () => {
    const old = freeze(DAY, true)
    const later = '2026-12-19T12:00:00.000Z' // 15:00 İstanbul
    const ups = uyariFreezeUpdates(
      DAY,
      [target('same', true), target('changed', true, [['btts', 'KG VAR', 8, 10]])],
      [m('same', DAY, '20:00', { ...old, kural: 2 }), m('changed', DAY, '20:00', old), m('dropped', DAY, '20:00', old), m('started', DAY, '11:40', old), m('otherDay', DAY, '20:00', freeze('2026-12-18', true))],
      later,
      new Map(),
    )
    expect(ups.map((u) => [u.matchId, u.value === undefined ? 'kaldır' : u.value.lines.length])).toEqual([
      ['changed', 1],
      ['dropped', 'kaldır'],
    ])
  })

  it('bildirim anı: başlamadan 15 dakika önce', () => {
    const later = '2026-12-19T12:00:00.000Z' // 15:00 İstanbul
    expect(isAfterNotification({ date: DAY, time: '15:15' }, later)).toBe(true)
    expect(isAfterNotification({ date: DAY, time: '15:16' }, later)).toBe(false)
    expect(isAfterNotification({ date: DAY, time: undefined }, later)).toBe(false)
    expect(isAfterNotification({ date: '2026-12-18', time: undefined }, later)).toBe(true)
  })

  it('kural düzeltmesi: bildirimi gitmiş maçın kaydı silinmez, eski kural satırı işaretlenir; gitmemiş maç yeni kurala göre güncellenir', () => {
    const later = '2026-12-19T12:00:00.000Z' // 15:00 İstanbul
    const old = freeze(DAY, false, [
      ['sh05', '2Y 0.5 ÜST', 22, 24],
      ['ht05', 'İY 0.5 ÜST', 18, 20],
    ])
    const oldIy = freeze(DAY, true, [['sh05', '2Y 0.5 ÜST', 22, 24]])
    const newRule: UyariFreeze = { ...freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 22, 24]]), kural: 2 }
    const listed = new Map<string, CategoryId[]>([
      ['gitti', ['ht05']], // 2Y listesinde değil → 2Y satırı eski kural
      ['gittiListeli', ['sh05', 'ht05']], // iki satır da yeni kurala uyar → dokunulmaz
      ['gittiDosyada', ['ht05']],
      ['gittiYeni', []],
    ])
    const ups = uyariFreezeUpdates(
      DAY,
      [target('gittiDosyada', true), target('gitmedi', false, [['ht05', 'İY 0.5 ÜST', 18, 20]])],
      [
        m('gitti', DAY, '15:10', old), // 10 dk kaldı: bildirim gitti, dosyada değil
        m('gittiListeli', DAY, '15:00', old),
        m('gittiDosyada', DAY, '15:05', oldIy), // dosyada ama bildirim gitti: yeniden yazılmaz, yalnız işaretlenir
        m('gittiYeni', DAY, '15:10', newRule), // yeni kural kaydı: işaretlenmez
        m('gitmedi', DAY, '15:20', old), // 20 dk var: yeni kurala göre güncellenir
        m('gitmediDustu', DAY, '18:00', old), // dosyada değil, bildirim gitmedi: kaldırılır
      ],
      later,
      listed,
    )
    expect(ups).toEqual([
      {
        matchId: 'gitti',
        value: {
          ...old,
          lines: [
            { categoryId: 'sh05', category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7, eskiKural: true },
            { categoryId: 'ht05', category: 'İY 0.5 ÜST', hit: 18, n: 20, percent: 90 },
          ],
        },
      },
      { matchId: 'gittiDosyada', value: { ...oldIy, lines: [{ categoryId: 'sh05', category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7, eskiKural: true }] } },
      { matchId: 'gitmedi', value: { day: DAY, iyListe: false, lines: [{ categoryId: 'ht05', category: 'İY 0.5 ÜST', hit: 18, n: 20, percent: 90 }], frozenAt: later, kural: 2 } },
      { matchId: 'gitmediDustu', value: undefined },
    ])
    // Yeniden basınca aynı işaret tekrar yazılmaz
    const marked = ups[0].value!
    expect(markOldRuleLines(marked, ['ht05'])).toBe(marked)
    expect(uyariFreezeUpdates(DAY, [], [m('gitti', DAY, '15:10', marked)], later, listed)).toEqual([])
  })

  it('yazma: alan eklenir, güncellenir ve kaldırılır (gerçek Dexie şeması)', async () => {
    await db.matches.clear()
    await matchesRepo.upsertMany([m('a'), m('b')])
    await applyUyariFreeze([{ matchId: 'a', value: freeze(DAY, true) }])
    expect((await matchesRepo.get('a'))?.uyariAtFreeze?.iyListe).toBe(true)
    expect((await matchesRepo.listUyariFrozen()).map((x) => x.id)).toEqual(['a'])
    await applyUyariFreeze([{ matchId: 'a', value: freeze(DAY, false, [['sh05', '2Y 0.5 ÜST', 9, 10]]) }])
    expect((await matchesRepo.get('a'))?.uyariAtFreeze?.lines).toHaveLength(1)
    await applyUyariFreeze([{ matchId: 'a', value: undefined }])
    expect('uyariAtFreeze' in ((await matchesRepo.get('a')) ?? {})).toBe(false)
    expect(await matchesRepo.listUyariFrozen()).toEqual([])
  })

  it('dosya biçimi değişmedi: kimlikler yalnız dondurma için, dosya metnine girmez', () => {
    const day = makeMatch({ ht05Pct: 95 }, { id: 'gizli-kimlik|x', date: DAY, time: '20:00', league: 'L', home: 'Ev', away: 'Dep' })
    const input: AlertInput = { day: DAY, now: NOW, dayMatches: [day], picks: [] as Pick[], matches: [], thresholds: defaultThresholds() }
    const { file, targets } = buildAlertFileWithTargets(input)
    expect(file).toEqual(buildAlertFile(input))
    expect(targets.map((t) => t.matchId)).toEqual(['gizli-kimlik|x'])
    expect(alertFileText(file)).not.toContain('gizli-kimlik')
    expect(alertFileText(file)).not.toContain('categoryId')
  })
})

afterAll(async () => {
  db.close()
})

beforeEach(() => {
  seq = 0
})

describe('yerel kayıttan içe aktarma (uyari-kayit.jsonl)', () => {
  const row = (o: Record<string, unknown>) =>
    JSON.stringify({ day: DAY, match: '', league: 'L', time: '20:00', iyListe: false, category: null, hit: null, n: null, percent: null, publishedAt: '2026-12-19T06:56:40.746Z', ...o })

  it('son yayının satırları birleşir; eşleşmeyen, zaten dondurulmuş ve bozuk satırlar ayrı sayılır', () => {
    const text = [
      row({ home: 'A', away: 'B', iyListe: true, category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7 }),
      row({ home: 'A', away: 'B', iyListe: true, category: 'İY 0.5 ÜST', hit: 18, n: 20, percent: 90 }),
      row({ home: 'C', away: 'D', iyListe: true }),
      row({ home: 'E', away: 'F', category: '2.5 ÜST', hit: 9, n: 10, percent: 90 }),
      row({ home: 'Yok', away: 'Takım', iyListe: true }),
      row({ home: 'A', away: 'B', category: 'KG VAR', hit: 1, n: 1, percent: 100, publishedAt: '2026-12-19T05:00:00.000Z' }), // eski yayın
      'bozuk satır',
    ].join('\n')
    const ab = makeMatch({}, { id: 'ab', date: DAY, home: 'A', away: 'B' })
    const cd = makeMatch({}, { id: 'cd', date: DAY, home: 'C', away: 'D' })
    const ef = { ...makeMatch({}, { id: 'ef', date: DAY, home: 'E', away: 'F' }), uyariAtFreeze: freeze(DAY, true) }
    expect(kayitDays(text)).toEqual([DAY])
    const r = importFromKayit(text, new Map([[DAY, [ab, cd, ef]]]))
    expect(r.updates).toEqual([
      {
        matchId: 'ab',
        value: {
          day: DAY,
          iyListe: true,
          lines: [
            { categoryId: 'sh05', category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7 },
            { categoryId: 'ht05', category: 'İY 0.5 ÜST', hit: 18, n: 20, percent: 90 },
          ],
          frozenAt: '2026-12-19T06:56:40.746Z',
        },
      },
      { matchId: 'cd', value: { day: DAY, iyListe: true, lines: [], frozenAt: '2026-12-19T06:56:40.746Z' } },
    ])
    expect(r.skipped).toBe(1)
    expect(r.notFound).toEqual([`${DAY} Yok – Takım`])
    expect(r.badLines).toBe(1)
  })
})
