import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeagueTableRow, LeagueTableSnapshot, Match, MatchResult } from '../../types'
import { db } from '../data/dexie/db'
import { matchesRepo } from '../data/dexie/matchesRepo'
import { resultsRepo } from '../data/dexie/resultsRepo'
import { saveResult } from '../results/resultService'
import {
  buildTeamGoalPool,
  locateBin,
  makeBins,
  TEAM_GOAL_DISCLAIMER,
  teamGoalDetail,
  teamGoalInfo,
  teamGoalLine,
  teamGoalSides,
  type TeamGoalInfo,
} from './info'

const LG = 'Test · Lig'
const TEAMS = Array.from({ length: 20 }, (_, i) => `T${String(i).padStart(2, '0')}`)
const BY_LEAGUE = { [LG]: [...TEAMS, 'T99'] }
const TIMES = ['12:00', '14:00', '16:00', '18:00', '20:00', '22:00']

const row = (team: string, i: number, gf = 5 + i, ga = 24 - i): LeagueTableRow => ({ team, rank: i + 1, played: 10, points: 15, ppg: 1.5, goalsFor: gf, goalsAgainst: ga })
const snapshot = (pastedAt: string, rows: LeagueTableRow[] = TEAMS.map((t, i) => row(t, i))): LeagueTableSnapshot => ({ id: `${LG}|${pastedAt}`, league: LG, pastedAt, rows })
const BASE_SNAPSHOT = snapshot('2026-09-01T00:00:00.000Z', [...TEAMS.map((t, i) => row(t, i)), row('T99', 19, 95, 24)])

const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** k. havuz maçı: 6 maç/gün, 1 Ekim'den başlayarak; skorlar k'ye göre belirli */
function poolMatch(k: number, xg = true): { match: Match; result: MatchResult } {
  const home = TEAMS[k % 20]
  let a = (k * 7 + 3) % 20
  if (TEAMS[a] === home) a = (a + 1) % 20
  const match: Match = {
    id: `p${k}`,
    uploadId: 'u1',
    date: addDays('2026-10-01', Math.floor(k / 6)),
    time: TIMES[k % 6],
    league: LG,
    home,
    away: TEAMS[a],
    stats: xg ? { homeXg: 0.5 + (k % 25) / 10, awayXg: 0.4 + (k % 17) / 10 } : {},
  }
  return { match, result: result(match.id, (k * 3) % 4, (k * 5) % 3) }
}
const result = (matchId: string, ftHome: number, ftAway: number): MatchResult => ({
  matchId,
  status: 'completed',
  htHome: 0,
  htAway: 0,
  ftHome,
  ftAway,
  cornersHome: null,
  cornersAway: null,
  cardsHome: null,
  cardsAway: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
})

const POOL = Array.from({ length: 400 }, (_, k) => poolMatch(k))
const TARGET: Match = { id: 'target', uploadId: 'u1', date: '2026-12-10', time: '20:00', league: LG, home: 'T15', away: 'T04', stats: { homeXg: 1.8, awayXg: 1.1 } }
const KICKOFF = Date.parse('2026-12-10T17:00:00.000Z')
const at = (minutesFromKickoff: number): { date: string; time: string } => {
  const local = new Date(KICKOFF + minutesFromKickoff * 60_000 + 3 * 3_600_000).toISOString()
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

function infoFor(target: Match, items = POOL, snapshots = [BASE_SNAPSHOT], extraResults: MatchResult[] = []): TeamGoalInfo | null {
  const pool = buildTeamGoalPool(
    items.map((x) => x.match).concat(target),
    items.map((x) => x.result).concat(extraResults),
    snapshots,
    [],
    BY_LEAGUE,
  )
  return teamGoalInfo(target, pool, snapshots, [], BY_LEAGUE)
}

describe('takım golü bilgisi: temel', () => {
  it('tablo varken iki satır da tablodan; dilim n ≥ 50, taban tüm havuzdur', () => {
    const info = infoFor(TARGET)!
    expect(info.poolCutoff).toBe('2026-12-10T14:30:00.000Z')
    expect(info.tablePastedAt).toBe(BASE_SNAPSHOT.pastedAt)
    // Ev endeksi: (T15 GF/MP 2.0 + T04 GA/MP 2.0) / 2 = 2.0 ; dep: (T04 GF/MP 0.9 + T15 GA/MP 0.9) / 2 = 0.9
    expect(info.home2).toMatchObject({ source: 'table', value: 2, baseN: 400 })
    expect(info.away2).toMatchObject({ source: 'table', value: 0.9, baseN: 400 })
    for (const side of [info.home2!, info.away2!]) {
      expect(side.n).toBeGreaterThanOrEqual(50)
      expect(side.binLo).toBeLessThanOrEqual(side.value)
      expect(side.binHi).toBeGreaterThanOrEqual(side.value)
    }
  })

  it('tablo yoksa xG kullanılır ve etikette "xG’ye göre" yazar', () => {
    const info = infoFor(TARGET, POOL, [])!
    expect(info.tablePastedAt).toBeUndefined()
    expect(info.home2).toMatchObject({ source: 'xg', value: 1.8 })
    expect(info.away2).toMatchObject({ source: 'xg', value: 1.1 })
    expect(teamGoalLine('home2', info.home2!)).toMatch(/^Benzer maçlarda \(xG’ye göre\) ev ≥2 gol oranı %\d+ \(n=\d+\)$/)
  })

  it('tablo da xG de yoksa satır yok; saat bilinmiyorsa bilgi hiç yok', () => {
    const info = infoFor({ ...TARGET, stats: {} }, POOL, [])!
    expect(teamGoalSides(info)).toEqual([])
    expect(infoFor({ ...TARGET, time: undefined })).toBeNull()
  })

  it('dilim n < 50 ise satır gizlenir ve xG\'ye DÜŞÜLMEZ', () => {
    // 100 maçlık havuz: dilimler 20'şer
    const info = infoFor(TARGET, POOL.slice(0, 100))!
    expect(info.tablePastedAt).toBeDefined()
    expect(info.home2).toBeUndefined()
    expect(info.away2).toBeUndefined()
    // Tablo yalnız son 100 havuz maçında var (20 Kasım'dan önce yapıştırılmış); xG havuzu 400 maç ve
    // maçın xG'si de var: yine de satır gizlenir, xG'ye düşülmez.
    const late = snapshot('2026-11-19T20:00:00.000Z')
    expect(POOL[299].match.date).toBe('2026-11-19')
    expect(POOL[300].match.date).toBe('2026-11-20')
    const onlyLate = infoFor(TARGET, POOL, [late])!
    expect(onlyLate.tablePastedAt).toBe(late.pastedAt)
    expect(teamGoalSides(onlyLate)).toEqual([])
    expect(teamGoalSides(infoFor(TARGET, POOL, [])).map(([, s]) => s.source)).toEqual(['xg', 'xg'])
  })

  it('maçın değeri havuzun aralığı dışındaysa o satır gösterilmez', () => {
    // T99: GF/MP 9.5 → ev endeksi havuzdaki her değerden büyük
    const info = infoFor({ ...TARGET, home: 'T99' })!
    expect(info.home2).toBeUndefined()
    expect(info.away2).toBeDefined()
  })

  it('gol sütunu olmayan (eski biçim) görüntü atlanır, önceki gol sütunlu görüntü kullanılır', () => {
    const old = snapshot('2026-12-09T08:00:00.000Z', TEAMS.map((t, i) => ({ team: t, rank: i + 1, played: 10, points: 15, ppg: 1.5 })))
    expect(infoFor(TARGET, POOL, [BASE_SNAPSHOT, old])).toEqual(infoFor(TARGET))
  })
})

describe('takım golü bilgisi: sızıntı', () => {
  const base = infoFor(TARGET)

  it('maçın kendi skoru havuza girmez', () => {
    expect(infoFor(TARGET, POOL, [BASE_SNAPSHOT], [result('target', 5, 5)])).toEqual(base)
    expect(infoFor(TARGET, POOL, [BASE_SNAPSHOT], [result('target', 0, 0)])).toEqual(base)
  })

  it('maçtan sonra ya da maçtan 150 dk içinde önce başlayan maçlar girmez; tam 150 dk önce başlayan girer', () => {
    const late = [-149, 0, 30, 24 * 60].map((min, i) => {
      const { date, time } = at(min)
      return { match: { ...POOL[i].match, id: `late${i}`, date, time }, result: result(`late${i}`, 4, 4) }
    })
    expect(infoFor(TARGET, [...POOL, ...late])).toEqual(base)
    const { date, time } = at(-150)
    const edge = { match: { ...POOL[0].match, id: 'edge', date, time }, result: result('edge', 4, 4) }
    expect(infoFor(TARGET, [...POOL, edge])!.home2!.baseN).toBe(401)
  })

  it('maçın başlamasından sonra yapıştırılan tablo kullanılmaz', () => {
    const after = snapshot('2026-12-10T17:30:00.000Z', TEAMS.map((t, i) => row(t, i, 30, 1)))
    expect(infoFor(TARGET, POOL, [BASE_SNAPSHOT, after])).toEqual(base)
  })

  it('havuz maçının endeksi kendi başlamasından önceki tablodandır', () => {
    const later = snapshot('2026-11-01T00:00:00.000Z', TEAMS.map((t, i) => row(t, i, 20 - i, 3 + i)))
    const plain = buildTeamGoalPool(POOL.map((x) => x.match), POOL.map((x) => x.result), [BASE_SNAPSHOT], [], BY_LEAGUE)
    const withLater = buildTeamGoalPool(POOL.map((x) => x.match), POOL.map((x) => x.result), [BASE_SNAPSHOT, later], [], BY_LEAGUE)
    const cut = Date.parse(later.pastedAt)
    const before = (pool: typeof plain) => pool.filter((m) => m.kickoff <= cut)
    expect(before(withLater)).toEqual(before(plain))
    expect(withLater.filter((m) => m.kickoff > cut)).not.toEqual(plain.filter((m) => m.kickoff > cut))
  })

  it('girdi sırası sonucu değiştirmez', () => {
    const shuffled = [...POOL].sort((a, b) => (a.match.id.length - b.match.id.length) * -1 || (a.match.id < b.match.id ? 1 : -1))
    const later = snapshot('2026-11-01T00:00:00.000Z', TEAMS.map((t, i) => row(t, i, 20 - i, 3 + i)))
    expect(infoFor(TARGET, shuffled, [later, BASE_SNAPSHOT])).toEqual(infoFor(TARGET, POOL, [BASE_SNAPSHOT, later]))
    const pool = buildTeamGoalPool(POOL.map((x) => x.match), POOL.map((x) => x.result).reverse(), [BASE_SNAPSHOT], [], BY_LEAGUE)
    expect(pool).toEqual(buildTeamGoalPool(POOL.map((x) => x.match).reverse(), POOL.map((x) => x.result), [BASE_SNAPSHOT], [], BY_LEAGUE))
  })

  it('"şimdi" sonucu değiştirmez: saat ileri alınsa da aynı değer', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-12-10T10:00:00.000Z'))
      const morning = infoFor(TARGET)
      vi.setSystemTime(new Date('2027-03-01T10:00:00.000Z'))
      expect(infoFor(TARGET)).toEqual(morning)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('dilimler', () => {
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  it('5 eşit sayılı dilim; uç dilimler yalnızca iki yarısı da ≥ 50 iken bölünür', () => {
    expect(makeBins(range(250)).map((b) => b.members.length)).toEqual([50, 50, 50, 50, 50])
    // 490 → 98'lik uçlar: 49 + 49 bölünmez
    expect(makeBins(range(490)).map((b) => b.members.length)).toEqual([98, 98, 98, 98, 98])
    // 500 → 100'lük uçlar: 50 + 50 bölünür
    expect(makeBins(range(500)).map((b) => b.members.length)).toEqual([50, 50, 100, 100, 100, 50, 50])
  })

  it('eşit değerler aynı dilimde kalır', () => {
    const values = [...range(60), ...Array(120).fill(100), ...range(60).map((x) => 200 + x)]
    const bins = makeBins(values)
    const holding = bins.filter((b) => b.members.some((i) => values[i] === 100))
    expect(holding).toHaveLength(1)
    expect(holding[0].members.filter((i) => values[i] === 100)).toHaveLength(120)
  })

  it('aralık dışı null; iki dilim arasındaki boşlukta yakın olan, eşitlikte alttaki', () => {
    const bins = [
      { lo: 1, hi: 2, members: [] },
      { lo: 3, hi: 4, members: [] },
    ]
    expect(locateBin(bins, 0.9)).toBeNull()
    expect(locateBin(bins, 4.1)).toBeNull()
    expect(locateBin(bins, 2.4)).toBe(0)
    expect(locateBin(bins, 2.5)).toBe(0)
    expect(locateBin(bins, 2.6)).toBe(1)
    expect(locateBin(bins, 3)).toBe(1)
  })
})

describe('metin', () => {
  const side = { source: 'table' as const, value: 2, binLo: 1.9, binHi: 2.4, hits: 65, n: 112, baseHits: 520, baseN: 1000 }

  it('satır, dilim aralığı ve taban; nötr dil', () => {
    expect(teamGoalLine('home2', side)).toBe('Benzer maçlarda ev ≥2 gol oranı %58 (n=112)')
    expect(teamGoalLine('away2', side)).toBe('Benzer maçlarda dep ≥2 gol oranı %58 (n=112)')
    expect(teamGoalDetail(side)).toBe('endeks 1,90–2,40 · Taban %52 · seçilmiş örnek')
    expect(teamGoalDetail({ ...side, source: 'xg' })).toBe('xG 1,90–2,40 · Taban %52 · seçilmiş örnek')
    expect(TEAM_GOAL_DISCLAIMER).toBe('bilgi notu, tahmin değildir')
    const all = [teamGoalLine('home2', side), teamGoalDetail(side), TEAM_GOAL_DISCLAIMER].join(' ').toLocaleLowerCase('tr')
    for (const word of ['tavsiye', 'banko', 'güçlü', 'yüksek ihtimal', 'kesin', 'öneri']) expect(all).not.toContain(word)
  })
})

describe('dondurma: skor kaydında maç düzeyinde bir kez', () => {
  const draft = { htHome: '1', htAway: '0', ftHome: '2', ftAway: '1', cornersHome: '', cornersAway: '', cardsHome: '', cardsAway: '' }

  beforeEach(async () => {
    await db.delete()
    await db.open()
    await matchesRepo.upsertMany([...POOL.map((x) => x.match), TARGET])
    for (const x of POOL) await resultsRepo.save(x.result)
    await db.leagueTableSnapshots.bulkPut([BASE_SNAPSHOT])
  })
  afterEach(() => vi.useRealTimers())

  it('kayıt kartla aynı değerdir; skorun giriliş anından bağımsızdır ve sonradan üzerine yazılmaz', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T21:00:00.000Z'))
    await saveResult(TARGET.id, draft, 'completed')
    const first = (await matchesRepo.get(TARGET.id))!.teamGoalInfoAtFreeze
    expect(first).toEqual(infoFor(TARGET))

    // Bir gün sonra yeniden girilse de (önce kaydı silip) aynı değer çıkar.
    await matchesRepo.update(TARGET.id, { teamGoalInfoAtFreeze: undefined })
    vi.setSystemTime(new Date('2026-12-11T21:00:00.000Z'))
    await saveResult(TARGET.id, draft, 'completed')
    expect((await matchesRepo.get(TARGET.id))!.teamGoalInfoAtFreeze).toEqual(first)

    // Var olan kayıt yeniden kayıtta değişmez (havuz büyümüş olsa da).
    const extra = poolMatch(400)
    await matchesRepo.upsertMany([{ ...extra.match, date: '2026-12-09' }])
    await resultsRepo.save(extra.result)
    await saveResult(TARGET.id, { ...draft, ftHome: '3' }, 'completed')
    expect((await matchesRepo.get(TARGET.id))!.teamGoalInfoAtFreeze).toEqual(first)
  })

  it('saati olmayan maçta ve "tamamlandı" olmayan kayıtta alan yazılmaz', async () => {
    await matchesRepo.update(TARGET.id, { time: undefined })
    await saveResult(TARGET.id, draft, 'completed')
    expect((await matchesRepo.get(TARGET.id))!.teamGoalInfoAtFreeze).toBeUndefined()
    await matchesRepo.update(TARGET.id, { time: '20:00' })
    await saveResult(TARGET.id, { ...draft, htHome: '', htAway: '', ftHome: '', ftAway: '' }, 'postponed')
    expect((await matchesRepo.get(TARGET.id))!.teamGoalInfoAtFreeze).toBeUndefined()
  })
})
