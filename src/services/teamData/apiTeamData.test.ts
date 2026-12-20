import { describe, expect, it } from 'vitest'
import { makeMatch } from '../analysis/testUtils'
import { withSampleFloors, type DayAnalysis } from '../analysis/engine'
import { assessReliability, exactSampleSize, sampleForFreeze, sampleText, withReliabilityFloor } from '../analysis/reliability'
import type { Reliability } from '../analysis/types'
import type { Match } from '../../types'
import { laterManualAt, manualOverrides } from './manualOverride'
import { buildMatchId } from '../csv/importer'
import { nextSnapshot } from '../league/history'
import { normalizeLeagueTables } from '../league/matching'
import { matchForms, matchStandings, playedHint, verifiedSampleFloor } from '../league/standing'
import { matchListing } from '../teamLists/matching'
import { normalizeTeamLists } from '../teamLists/normalize'
import { parseTeamDataFile, planTeamData, tableRowOf, type ApiTeamEntry } from './apiTeamData'

// Uydurma (sentetik) takım verisi: dosya biçimi api-gun'un takim-verisi-YYYY-MM-DD.json'u ile aynı, değerler gerçek değil.

const L = 'Wales · Premier League'
const DAY = '2026-12-20'
const line = (sira: number, O: number, G: number, B: number, M: number, A: number, Y: number) => ({ sira, O, G, B, M, A, Y, averaj: A - Y, puan: 3 * G + B })

const team = (id: number, ad: string, genel: ReturnType<typeof line>, ic: ReturnType<typeof line>, dis: ReturnType<typeof line>, extra: Partial<ApiTeamEntry> = {}): ApiTeamEntry => ({
  id,
  ad,
  adlar: [ad],
  tablo: { genel, ic, dis },
  son5: 'WDLWW',
  son5Mac: 5,
  sezonGol: { atilan: genel.A, yenilen: genel.Y, mac: genel.O },
  golYemedigi: { sayi: 6, mac: genel.O, yuzde: Math.round((600 / genel.O)) },
  ust25: { sayi: 9, mac: genel.O, apiSayi: 9 },
  ...extra,
})

const kuzey = team(1, 'Kuzey FC', line(1, 15, 10, 3, 2, 30, 12), line(1, 8, 6, 1, 1, 17, 5), line(2, 7, 4, 2, 1, 13, 7))
const guney = team(2, 'Güney Town', line(4, 15, 6, 4, 5, 20, 19), line(5, 7, 3, 2, 2, 9, 8), line(6, 8, 3, 2, 3, 11, 11), { son5: 'LLDWL', golYemedigi: { sayi: 3, mac: 15, yuzde: 20 } })
const bati = team(3, 'Batı Rovers', line(9, 14, 3, 5, 6, 14, 20), line(9, 7, 2, 3, 2, 8, 9), line(9, 7, 1, 2, 4, 6, 11))

const fileText = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    tur: 'gollazim-takim-verisi',
    surum: 1,
    tarih: DAY,
    uretildi: '2026-12-20T08:00:00.000Z',
    ligler: [{ anahtar: '900|guncel', lig: L, seasonId: 900, veriAni: '2026-12-20T08:00:00.000Z', maxTime: null, takimlar: [kuzey, guney, bati], kontrol: [] }],
    maclar: [
      { id: 11, date_unix: 0, lig: L, veri: '900|guncel', ev: { id: 1, ad: 'Kuzey FC' }, dep: { id: 2, ad: 'Güney Town' } },
      { id: 12, date_unix: 0, lig: L, veri: '900|guncel', ev: { id: 3, ad: 'Batı Rovers' }, dep: { id: 4, ad: 'Doğu United' } },
    ],
    ...over,
  })

// Admin'deki maçlar: ilki API adıyla (kimlik eşleşir), ikincisi farklı yazımla (normalize eşleşir), üçüncüsü dosyada yok
const m1 = makeMatch({ homeOverallPpg: 2.2, awayOverallPpg: 1.47, gameWeek: 16 }, { id: buildMatchId(DAY, 'Kuzey FC', 'Güney Town'), date: DAY, time: '17:00', league: L, home: 'Kuzey FC', away: 'Güney Town' })
const m3 = makeMatch({}, { date: DAY, time: '19:00', league: L, home: 'Kuzey FC', away: 'Bati Rovers' })

describe('parseTeamDataFile', () => {
  it('tür ve sürüm denetlenir', () => {
    expect(parseTeamDataFile(fileText()).ligler).toHaveLength(1)
    expect(() => parseTeamDataFile('{')).toThrow('JSON')
    expect(() => parseTeamDataFile(JSON.stringify({ tur: 'gollazim-api-sonuc' }))).toThrow('takım verisi değil')
    expect(() => parseTeamDataFile(fileText({ surum: 3 }))).toThrow('sürümü')
  })
})

describe('tableRowOf', () => {
  it('genel satır, PPG puan/maç, son 5, gol yemediği % ve 2.5 ÜST %', () => {
    expect(tableRowOf(kuzey, 'Kuzey FC')).toEqual({
      team: 'Kuzey FC', rank: 1, played: 15, points: 33, ppg: 2.2, won: 10, drawn: 3, lost: 2, goalsFor: 30, goalsAgainst: 12, goalDiff: 18, last5: 'WDLWW', cs: 40, over25: 60,
    })
  })
  it('genel satır yoksa null', () => {
    expect(tableRowOf({ ...kuzey, tablo: { genel: null, ic: null, dis: null } }, 'x')).toBeNull()
  })
})

describe('planTeamData', () => {
  const plan = planTeamData(parseTeamDataFile(fileText()), [m1, m3], '2026-12-20T09:00:00.000Z')

  it('maç kimliğiyle ve normalize adla eşler; eşleşmeyen ve dosyada olmayan listelenir', () => {
    expect(plan.matched.map((m) => [m.match.id, m.how])).toEqual([[m1.id, 'id']])
    // "Batı Rovers - Doğu United": admin'de deplasmanı yok, eşleşmez; admin'deki "Kuzey FC - Bati Rovers" dosyada yok
    expect(plan.unmatched.map((m) => m.id)).toEqual([12])
    expect(plan.adminWithout.map((m) => m.id)).toEqual([m3.id])
  })

  it('normalize ad: aksan farkı aynı ligde tek adaysa eşlenir', () => {
    const m2 = makeMatch({}, { date: DAY, time: '15:00', league: L, home: 'Bati Rovers', away: 'Dogu United' })
    const p = planTeamData(parseTeamDataFile(fileText()), [m1, m2], 'x')
    expect(p.matched.find((m) => m.file.id === 12)).toMatchObject({ match: { id: m2.id }, how: 'normalize' })
    // Tabloya admin'deki yazım girer
    expect(p.snapshots[0].rows.map((r) => r.team)).toContain('Bati Rovers')
  })

  it('tablo görüntüsü, güncel tablo ve API listeleri (kaynak API) yazılır', () => {
    expect(plan.snapshots).toHaveLength(1)
    expect(plan.snapshots[0]).toMatchObject({ league: L, pastedAt: '2026-12-20T08:00:00.000Z', source: 'api' })
    expect(plan.tables[0]).toMatchObject({ id: L, source: 'api' })
    expect(plan.lists.map((l) => [l.type, l.source, l.rows.length])).toEqual([
      ['cleanSheet', 'API', 3],
      ['over25', 'API', 3],
    ])
    expect(plan.lists[0].rows.find((r) => r.team === 'Güney Town')).toEqual({ team: 'Güney Town', played: 15, hits: 3, percent: 20 })
  })

  it('maçın kesin örneklemi: ev sahibinin iç saha + deplasmanın dış saha maçı', () => {
    expect(plan.sources.get(m1.id)).toMatchObject({ source: 'api', homeHome: 8, awayAway: 8, sample: 16 })
  })
})

describe('kesin örneklem: yalnızca seviye etiketi (tablo tabanı gibi), yıldız tahminden', () => {
  const src = (sample: number | null, source: 'api' | 'elle' = 'api') => ({ tableSource: { source, at: 'x', appliedAt: 'x', homeHome: null, awayAway: null, sample } })
  const one = (match: Match, level: Reliability['level'], sampleSize: number | null, stars = 4) =>
    ({ over25: { predictions: [{ match, percent: 80, stars, reliability: { level, sampleSize } }] } }) as unknown as DayAnalysis
  const after = (a: DayAnalysis) => a.over25.predictions[0]

  it('assessReliability eskisi gibi: tahminden (kesin sayı ona girmez)', () => {
    const m = makeMatch({}, src(16))
    expect(assessReliability(m)).toEqual(assessReliability(makeMatch({})))
    expect(assessReliability(m).exact).toBeUndefined()
  })

  it('kesin sayı tabanın yerine geçer: sayı ve seviye kesin sayıdan, yıldız aynı', () => {
    const p = after(withSampleFloors(one(makeMatch({}, src(16)), 'medium', 10, 4), () => 12))
    expect(p.reliability).toEqual({ level: 'high', sampleSize: 16, exact: true })
    expect(p.stars).toBe(4)
    const down = after(withSampleFloors(one(makeMatch({}, src(7)), 'high', 17, 5), () => 20))
    expect(down.reliability).toEqual({ level: 'low', sampleSize: 7, exact: true })
    expect(down.stars).toBe(5)
  })

  it('tahmin yoksa (unknown) dokunulmaz; kaynak "elle" ise eski taban', () => {
    const unknown = one(makeMatch({}, src(16)), 'unknown', null, 3)
    expect(withSampleFloors(unknown, () => 20)).toEqual(unknown)
    expect(after(withSampleFloors(one(makeMatch({}, src(16, 'elle')), 'medium', 10), () => 12)).reliability).toEqual({ level: 'medium', sampleSize: 12 })
    const rel = { level: 'medium', sampleSize: 10 } as Reliability
    expect(withReliabilityFloor(rel, 20)).toEqual({ level: 'high', sampleSize: 20 })
  })

  it('dondurma kaydı: tahmin yoksa null, varsa kesin sayı', () => {
    expect(sampleForFreeze(makeMatch({}, src(15)), 20)).toBeNull()
  })

  it('yazım', () => {
    expect(sampleText(12, true)).toBe('12 saha maçı (API)')
    expect(sampleText(12)).toBe('en az 12 saha maçı (tahmini)')
  })
})

describe('elle tablo API verisinden sonra: kaynak "elle"', () => {
  const api = { source: 'api' as const, at: '2026-12-20T08:00:00.000Z', appliedAt: 'x', homeHome: 8, awayAway: 8, sample: 16 }
  const future = makeMatch({}, { date: DAY, time: '17:00', league: L, tableSource: api })
  const started = makeMatch({}, { date: DAY, time: '10:00', league: L, tableSource: api })
  const other = makeMatch({}, { date: DAY, time: '17:00', league: 'Başka · Lig', tableSource: api })

  it('henüz başlamamış, API verisi elle tablodan eski maçlar', () => {
    const out = manualOverrides([future, started, other], L, '2026-12-20T09:00:00.000Z')
    expect(out).toEqual([{ id: future.id, tableSource: { ...api, source: 'elle', manualAt: '2026-12-20T09:00:00.000Z' } }])
    // API verisi elle tablodan yeniyse değişmez
    expect(manualOverrides([future], L, '2026-12-20T07:00:00.000Z')).toEqual([])
  })

  it('kaynak "elle" iken kesin sayı kullanılmaz; dondurmada "elle"', () => {
    expect(exactSampleSize({ ...future, tableSource: { ...api, source: 'elle' } })).toBeNull()
    expect(exactSampleSize(future)).toBe(16)
  })

  it('API yeniden yüklenirken sonradan yapıştırılmış elle görüntü varsa "elle" kalır', () => {
    const manual = { id: 'x', league: L, pastedAt: '2026-12-20T09:00:00.000Z', rows: [] }
    expect(laterManualAt(future, api.at, [manual])).toBe(manual.pastedAt)
    expect(laterManualAt(future, api.at, [{ ...manual, source: 'api' as const }])).toBeNull()
    expect(laterManualAt(future, api.at, [{ ...manual, pastedAt: '2026-12-20T07:00:00.000Z' }])).toBeNull()
  })
})

describe('kart: API tablosu', () => {
  const plan = planTeamData(parseTeamDataFile(fileText()), [m1], 'x')
  const now = new Date('2026-12-20T10:00:00.000Z')

  it('sıra satırı "Kaynak: API, maç öncesi"; ipucu da', () => {
    const st = matchStandings(m1, [m1], plan.tables, [], now, plan.snapshots)
    expect(st.home?.text).toBe('Ligde 1. sıra · 15 maç · Kaynak: API, maç öncesi')
    expect(st.home?.stale).toBe(false)
    expect(playedHint(st)).toBe('Lig tablosuna göre oynanan maç: ev sahibi 15, deplasman 15 (Kaynak: API, maç öncesi).')
  })

  it('maç başladıktan sonra yüklenen elle tablo değil, maçtan önceki API görüntüsü kullanılır', () => {
    const later = { id: L, league: L, pastedAt: '2026-12-21T09:00:00.000Z', rows: [{ team: 'Kuzey FC', rank: 2, played: 16, points: 34, ppg: 2.13 }] }
    const st = matchStandings(m1, [m1], [later], [], now, [...plan.snapshots, nextSnapshot(plan.snapshots, later)])
    expect(st.home?.rank).toBe(1)
  })

  it('CSV turu tabloyla uyuşmazsa (ertelenen maç) uyarı kalır', () => {
    const odd = makeMatch({ homeOverallPpg: 2.5, awayOverallPpg: 1.47, gameWeek: 15 }, { ...m1, id: 'odd', stats: { homeOverallPpg: 2.5, awayOverallPpg: 1.47, gameWeek: 15 } })
    const st = matchStandings(odd, [odd], plan.tables, [], now, plan.snapshots)
    expect(st.home?.detail?.block).toBe('round-mismatch')
  })

  it('form satırı ve tablo tabanı API görüntüsünden', () => {
    const forms = matchForms(m1, [m1], plan.snapshots, [])
    expect(forms.home).toEqual({ last5: 'WDLWW', goalsFor: 30, goalsAgainst: 12, cs: 40, blocked: null })
    expect(forms.away).toMatchObject({ last5: 'LLDWL', cs: 20, blocked: null })
    expect(verifiedSampleFloor(m1, [m1], plan.snapshots, [])).toBe(15)
  })

  it('API listeleri bu ligde not verir (beş büyük lig dışı)', () => {
    expect(matchListing(m1, [m1], plan.lists, [], new Date('2026-12-20T14:00:00.000Z')).listed).toHaveLength(4)
  })
})

describe('yedek', () => {
  const plan = planTeamData(parseTeamDataFile(fileText()), [m1], 'x')
  it('tablo, görüntü ve API listeleri kaynaklarıyla geri gelir', () => {
    expect(normalizeLeagueTables(plan.tables)[0].source).toBe('api')
    expect(normalizeTeamLists(plan.lists).map((l) => l.league)).toEqual([L, L])
    // Elle yapıştırılan liste beş lig dışında yine alınmaz
    expect(normalizeTeamLists(plan.lists.map((l) => ({ ...l, source: 'elle' })))).toEqual([])
  })
  it('aynı içerikli elle tablo API görüntüsüne katılmaz, ayrı görüntü açılır', () => {
    const t = plan.tables[0]
    const manual = { id: L, league: L, pastedAt: '2026-12-20T11:00:00.000Z', rows: t.rows }
    expect(nextSnapshot(plan.snapshots, manual)).toMatchObject({ pastedAt: manual.pastedAt })
    expect(nextSnapshot(plan.snapshots, manual).source).toBeUndefined()
  })
})
