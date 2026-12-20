import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
// @ts-expect-error -- .mjs betik kütüphanesi (api-gun), tür bildirimi yok
import { MIN15_BUCKETS, sideForm, teamEntry, v2Gaps, TEAM_DATA_FILE_VERSION as SCRIPT_VERSION } from '../../../scripts/lib/takim.mjs'
import TeamTable from '../../components/TeamTable'
import { makeMatch } from '../analysis/testUtils'
import { matchBlock } from '../ai/prompt'
import { buildMatchId } from '../csv/importer'
import type { Match } from '../../types'
import { parseTeamDataFile, planTeamData, teamExtraOf, teamStatsOf, TEAM_DATA_FILE_VERSION, type ApiTeamEntry } from './apiTeamData'
import { infoNotes } from './extras'

// Uydurma (sentetik) league-teams / league-tables / fikstür verisi; değerler gerçek değil.

const T = 7
const O = 8
const day = (d: string) => Date.parse(`${d}T15:00:00Z`) / 1000

/** league-teams stats: sürüm 2'nin okuduğu alanlar (gerçek API adlarıyla) */
function stats(over: Record<string, unknown> = {}): Record<string, unknown> {
  const s: Record<string, unknown> = {
    seasonMatchesPlayed_overall: 6, seasonMatchesPlayed_home: 3, seasonMatchesPlayed_away: 3,
    seasonScoredNum_home: 5, seasonConcededNum_home: 2, seasonScoredNum_away: 3, seasonConcededNum_away: 4,
    seasonMatchesPlayedGoalTimingRecorded_overall: 6, seasonMatchesPlayedGoalTimingRecorded_home: 3, seasonMatchesPlayedGoalTimingRecorded_away: 3,
    seasonCS_overall: 2, seasonCSPercentage_overall: 33,
  }
  for (const [api, k] of [['overall', 0], ['home', 1], ['away', 2]] as const) {
    s[`seasonFTSPercentageHT_${api}`] = 40 + k
    s[`seasonCSPercentageHT_${api}`] = 50 + k
    s[`scoredAVGHT_${api}`] = 0.5 + k / 10
    s[`concededAVGHT_${api}`] = 0.33
    s[`scoredGoalsHT_${api}`] = 3 + k
    s[`concededGoalsHT_${api}`] = 2
    s[`seasonOver25Num_${api}`] = 4 - k
    s[`seasonOver25Percentage_${api}`] = 67
    s[`seasonBTTS_${api}`] = 3
    s[`seasonBTTSPercentage_${api}`] = 50
    if (api !== 'overall') {
      s[`seasonCS_${api}`] = 1
      s[`seasonCSPercentage_${api}`] = 33
    }
    MIN15_BUCKETS.forEach((b: string, i: number) => {
      const suffix = api === 'overall' ? '' : `_${api}`
      s[`goals_scored_min_${b}${suffix}`] = i + k
      s[`goals_conceded_min_${b}${suffix}`] = 6 - i
    })
  }
  return { ...s, ...over }
}

const row = (id: number, extra: Record<string, unknown> = {}) => ({
  id, position: 1, matchesPlayed: 3, seasonWins: 2, seasonDraws: 0, seasonLosses_home: 1, seasonLosses_away: 1, seasonLosses_overall: 2,
  seasonGoals: 6, seasonConceded: 3, seasonGoalDifference: 3, points: 6, cleanName: 'Takım', ...extra,
})
const tables = { league_table: [row(T, { matchesPlayed: 6 })], all_matches_table_home: [row(T)], all_matches_table_away: [row(T, { seasonGoals: 4, seasonConceded: 5 })] }

// Ev: 3 maç evde (W, D, W), 3 maç dışarıda (L, W, L); en sondaki ev maçı veri anından sonra
const fx = (d: string, home: boolean, own: number, other: number) => ({
  id: day(d), date_unix: day(d), status: 'complete', homeID: home ? T : O, awayID: home ? O : T, homeGoalCount: home ? own : other, awayGoalCount: home ? other : own,
})
const fixtures = [
  fx('2026-11-01', true, 2, 0), fx('2026-11-08', false, 0, 1), fx('2026-11-15', true, 1, 1),
  fx('2026-11-22', false, 2, 1), fx('2026-11-29', true, 3, 2), fx('2026-12-06', false, 0, 2),
  fx('2026-12-20', true, 0, 5),
]
const kickoff = day('2026-12-20')
// Başlamış maç görüntüsü: veri anı başlama − 1 sn (max_time), beforeUnix = max_time + 1 = başlama
const entry = teamEntry(T, tables, { id: T, cleanName: 'Takım', stats: stats() }, fixtures, kickoff)

describe('takim.mjs sürüm 2 ek alanları', () => {
  it('sürüm 2 yazılır; sürüm 1 alanları aynen durur', () => {
    expect(SCRIPT_VERSION).toBe(2)
    expect(TEAM_DATA_FILE_VERSION).toBe(2)
    expect(entry.son5).toBe('LDWWL')
    expect(entry.tablo.ic).toMatchObject({ O: 3, A: 6, Y: 3 })
  })

  it('evdeDisarida: tablo.ic / tablo.dis ile aynı; tablo yoksa league-teams istatistiği', () => {
    expect(entry.evdeDisarida).toEqual({ ev: { mac: 3, atilan: 6, yenilen: 3, kaynak: 'tablo' }, dis: { mac: 3, atilan: 4, yenilen: 5, kaynak: 'tablo' } })
    const cup = teamEntry(T, { league_table: null }, { id: T, cleanName: 'Takım', stats: stats() }, fixtures, kickoff)
    expect(cup.evdeDisarida).toEqual({ ev: { mac: 3, atilan: 5, yenilen: 2, kaynak: 'istatistik' }, dis: { mac: 3, atilan: 3, yenilen: 4, kaynak: 'istatistik' } })
  })

  it('ilk yarı: atılan/yenen maç oranı 100 − FTS / 100 − CS (türetilmiş)', () => {
    expect(entry.ilkYari.genel).toEqual({ golAtamadigiYuzde: 40, golYemedigiYuzde: 50, golAttigiYuzde: 60, golYedigiYuzde: 50, atilanOrt: 0.5, yenilenOrt: 0.33, atilan: 3, yenilen: 2 })
    expect(entry.ilkYari.dis).toMatchObject({ golAtamadigiYuzde: 42, golAttigiYuzde: 58, atilan: 5 })
  })

  it('15 dk dilimleri: genel son eksiz, ev/dış _home/_away adlarından', () => {
    expect(entry.dakika15.dilimler).toEqual(['0-15', '16-30', '31-45', '46-60', '61-75', '76-90'])
    expect(entry.dakika15.genel).toEqual({ kayitliMac: 6, atilan: [0, 1, 2, 3, 4, 5], yenilen: [6, 5, 4, 3, 2, 1] })
    expect(entry.dakika15.ev.atilan).toEqual([1, 2, 3, 4, 5, 6])
    expect(entry.dakika15.dis.atilan).toEqual([2, 3, 4, 5, 6, 7])
  })

  it('sezon oranları: 2.5 ÜST, KG VAR (genel dahil), gol yemediği (genel, ev, dış)', () => {
    expect(entry.sezonOranlari.genel).toEqual({ mac: 6, ust25: { sayi: 4, yuzde: 67 }, kgVar: { sayi: 3, yuzde: 50 }, golYemedigi: { sayi: 2, yuzde: 33 } })
    expect(entry.sezonOranlari.dis).toEqual({ mac: 3, ust25: { sayi: 2, yuzde: 67 }, kgVar: { sayi: 3, yuzde: 50 }, golYemedigi: { sayi: 1, yuzde: 33 } })
  })

  it('evde / dışarıda son 5: yalnızca o sahadaki maçlar, veri anından (max_time) sonraki maç sayılmaz', () => {
    expect(entry.son5Ev).toEqual({ form: 'WDW', mac: 3 })
    expect(entry.son5Dis).toEqual({ form: 'LWL', mac: 3 })
    // 5'ten fazla maçta yalnızca son 5
    const many = Array.from({ length: 7 }, (_, i) => fx(`2026-10-0${i + 1}`, true, i % 2, 0))
    expect(sideForm(many, T, 'ev')).toEqual({ form: 'DWDWD', mac: 5 })
    expect(sideForm(many, T, 'dis')).toEqual({ form: '', mac: 0 })
  })

  it('-1 / -2 ve eksik alanlar null; v2Gaps yolları listeler', () => {
    expect(v2Gaps(entry)).toEqual([])
    const bad = teamEntry(T, tables, { id: T, stats: stats({ seasonFTSPercentageHT_home: -1, scoredAVGHT_overall: -2, goals_scored_min_31_to_45_away: undefined, seasonBTTS_overall: -1 }) }, fixtures, kickoff)
    expect(bad.ilkYari.ev).toMatchObject({ golAtamadigiYuzde: null, golAttigiYuzde: null })
    expect(bad.ilkYari.genel.atilanOrt).toBeNull()
    expect(bad.dakika15.dis.atilan[2]).toBeNull()
    expect(v2Gaps(bad)).toEqual(['ilkYari.genel.atilanOrt', 'ilkYari.ev.golAtamadigiYuzde', 'ilkYari.ev.golAttigiYuzde', 'dakika15.dis.atilan[2]', 'sezonOranlari.genel.kgVar.sayi'])
  })
})

// ---------------------------------------------------------------- admin içe aktarma

const L = 'Wales · Premier League'
const DAY = '2026-12-20'
const v1Entry = (id: number, ad: string): ApiTeamEntry => ({
  id, ad, adlar: [ad],
  tablo: { genel: { sira: id, O: 6, G: 3, B: 1, M: 2, A: 9, Y: 7, averaj: 2, puan: 10 }, ic: { sira: 1, O: 3, G: 2, B: 0, M: 1, A: 5, Y: 3, averaj: 2, puan: 6 }, dis: { sira: 2, O: 3, G: 1, B: 1, M: 1, A: 4, Y: 4, averaj: 0, puan: 4 } },
  son5: 'WDLWW', son5Mac: 5, sezonGol: { atilan: 9, yenilen: 7, mac: 6 }, golYemedigi: { sayi: 2, mac: 6, yuzde: 33 }, ust25: { sayi: 4, mac: 6, apiSayi: 4 },
})
const v2Fields = (e: typeof entry) => ({ evdeDisarida: e.evdeDisarida, ilkYari: e.ilkYari, dakika15: e.dakika15, sezonOranlari: e.sezonOranlari, son5Ev: e.son5Ev, son5Dis: e.son5Dis })
const fileOf = (surum: number, home: ApiTeamEntry, away: ApiTeamEntry) =>
  JSON.stringify({
    tur: 'gollazim-takim-verisi', surum, tarih: DAY, uretildi: '2026-12-20T08:00:00.000Z',
    ligler: [{ anahtar: '900|guncel', lig: L, seasonId: 900, veriAni: '2026-12-20T08:00:00.000Z', maxTime: null, takimlar: [home, away], kontrol: [] }],
    maclar: [{ id: 11, date_unix: 0, lig: L, veri: '900|guncel', ev: { id: 1, ad: 'Kuzey FC' }, dep: { id: 2, ad: 'Güney Town' } }],
  })
const adminMatch = makeMatch({}, { id: buildMatchId(DAY, 'Kuzey FC', 'Güney Town'), date: DAY, time: '17:00', league: L, home: 'Kuzey FC', away: 'Güney Town' })

describe('admin: sürüm 1 ve 2 dosyaları', () => {
  it('sürüm 1 dosyası eskisi gibi yüklenir; ek alan yokluğu hata vermez, stats yazılmaz', () => {
    const plan = planTeamData(parseTeamDataFile(fileOf(1, v1Entry(1, 'Kuzey FC'), v1Entry(2, 'Güney Town'))), [adminMatch], 'x')
    expect(plan.matched).toHaveLength(1)
    expect(plan.snapshots[0].rows).toHaveLength(2)
    expect(plan.extras.get(adminMatch.id)).toBeUndefined()
    expect(teamStatsOf(v1Entry(1, 'x'))).toBeNull()
  })

  it('sürüm 2 dosyası: tablo ve listeler sürüm 1 ile aynı, ek alanlar maçın teamExtras.stats alanına', () => {
    const home = { ...v1Entry(1, 'Kuzey FC'), ...v2Fields(entry) }
    const away = v1Entry(2, 'Güney Town')
    const v1 = planTeamData(parseTeamDataFile(fileOf(1, v1Entry(1, 'Kuzey FC'), away)), [adminMatch], 'x')
    const v2 = planTeamData(parseTeamDataFile(fileOf(2, home, away)), [adminMatch], 'x')
    expect(v2.snapshots).toEqual(v1.snapshots)
    expect(v2.lists).toEqual(v1.lists)
    expect(v2.tables).toEqual(v1.tables)
    expect(v2.sources).toEqual(v1.sources)
    const ex = v2.extras.get(adminMatch.id)!
    expect(ex.away).toEqual({})
    expect(ex.home.stats).toEqual({
      homeAway: { home: { played: 3, scored: 6, conceded: 3, source: 'table' }, away: { played: 3, scored: 4, conceded: 5, source: 'table' } },
      firstHalf: {
        overall: { failedToScorePct: 40, cleanSheetPct: 50, scoredPct: 60, concededPct: 50, scoredAvg: 0.5, concededAvg: 0.33, scored: 3, conceded: 2 },
        home: { failedToScorePct: 41, cleanSheetPct: 51, scoredPct: 59, concededPct: 49, scoredAvg: 0.6, concededAvg: 0.33, scored: 4, conceded: 2 },
        away: { failedToScorePct: 42, cleanSheetPct: 52, scoredPct: 58, concededPct: 48, scoredAvg: 0.7, concededAvg: 0.33, scored: 5, conceded: 2 },
      },
      minutes15: {
        buckets: ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90'],
        overall: { recorded: 6, scored: [0, 1, 2, 3, 4, 5], conceded: [6, 5, 4, 3, 2, 1] },
        home: { recorded: 3, scored: [1, 2, 3, 4, 5, 6], conceded: [6, 5, 4, 3, 2, 1] },
        away: { recorded: 3, scored: [2, 3, 4, 5, 6, 7], conceded: [6, 5, 4, 3, 2, 1] },
      },
      rates: {
        overall: { played: 6, over25: { count: 4, percent: 67 }, btts: { count: 3, percent: 50 }, cleanSheet: { count: 2, percent: 33 } },
        home: { played: 3, over25: { count: 3, percent: 67 }, btts: { count: 3, percent: 50 }, cleanSheet: { count: 1, percent: 33 } },
        away: { played: 3, over25: { count: 2, percent: 67 }, btts: { count: 3, percent: 50 }, cleanSheet: { count: 1, percent: 33 } },
      },
      homeForm: { form: 'WDW', played: 3 },
      awayForm: { form: 'LWL', played: 3 },
    })
  })

  it('girintili (eski) ve girintisiz (yeni) dosya aynı planı verir', () => {
    const text = fileOf(2, { ...v1Entry(1, 'Kuzey FC'), ...v2Fields(entry) }, v1Entry(2, 'Güney Town'))
    const data = JSON.parse(text)
    const indented = JSON.stringify(data, null, 1) + '\n'
    const minified = JSON.stringify(data) + '\n'
    expect(minified.split('\n')).toHaveLength(2)
    expect(minified.length).toBeLessThan(indented.length)
    const plan = (t: string) => planTeamData(parseTeamDataFile(t), [adminMatch], 'x')
    expect(plan(minified)).toEqual(plan(indented))
  })

  it('kısmi ya da bozuk sürüm 2 alanları hata vermez: eksik değer null', () => {
    const partial = { ...v1Entry(1, 'x'), son5Ev: { form: 'WX', mac: 2 }, ilkYari: { genel: { golAtamadigiYuzde: 140 } } } as unknown as ApiTeamEntry
    const st = teamExtraOf(partial).stats!
    expect(st.homeForm).toBeNull()
    expect(st.homeAway).toEqual({ home: null, away: null })
    expect(st.firstHalf.overall.failedToScorePct).toBeNull()
    expect(st.firstHalf.home.scoredAvg).toBeNull()
    expect(st.minutes15.overall.scored).toEqual([null, null, null, null, null, null])
    expect(st.rates.away.btts).toEqual({ count: null, percent: null })
  })
})

describe('kart ve AI prompt ek alanları kullanmaz', () => {
  const extras = teamExtraOf({ ...v1Entry(1, 'Kuzey FC'), ...v2Fields(entry) })
  const home = { first30: { scored: { goals: 7, total: 25, percent: 28 } }, scorers: [{ name: 'Golcü', goals: 5, apps: 15, lastMatch: null }] }
  const base: Match = makeMatch({}, { home: 'Kuzey FC', away: 'Güney Town', teamExtras: { at: '2026-12-20T08:00:00.000Z', home, away: {} } })
  const withStats: Match = { ...base, teamExtras: { at: '2026-12-20T08:00:00.000Z', home: { ...home, stats: extras.stats }, away: { stats: extras.stats } } }

  it('prompt bloğu, bilgi notları ve takım tablosu aynı', () => {
    expect(extras.stats).toBeDefined()
    for (const evaluate of [[], ['ht05'], ['over25', 'btts']] as never[][])
      expect(matchBlock({ match: withStats, predictions: [], evaluate }, 1)).toBe(matchBlock({ match: base, predictions: [], evaluate }, 1))
    expect(infoNotes(withStats)).toEqual(infoNotes(base))
    const props = (match: Match) => ({ match, standings: { home: null, away: null } as never, forms: { home: null, away: null } as never, teamNotes: { listing: { lists: [], listed: [] }, notes: [] } as never, footer: null })
    const table = renderToStaticMarkup(createElement(TeamTable, props(base)))
    expect(table).toContain('%28 (7/25 gol)')
    expect(renderToStaticMarkup(createElement(TeamTable, props(withStats)))).toBe(table)
  })
})
