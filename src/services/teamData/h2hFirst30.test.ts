import { describe, expect, it } from 'vitest'
// @ts-expect-error -- .mjs betik kütüphanesi (api-gun), tür bildirimi yok
import { first30Of, h2hSummary } from '../../../scripts/lib/takim.mjs'
import { makeMatch } from '../analysis/testUtils'
import { buildPrompts, DATA_END, DATA_START } from '../ai/prompt'
import { h2hOf, teamExtraOf, type ApiTeamEntry } from './apiTeamData'
import { first30Notes, h2hNote, infoNotes } from './extras'

// Uydurma değerler; gerçek maç verisi değil.
const A = 1
const B = 2
const at = (d: string) => Date.parse(`${d}T18:00:00Z`) / 1000
const g = (d: string, a: number, b: number, ag: number, bg: number) => ({ id: at(d), date_unix: at(d), team_a_id: a, team_b_id: b, team_a_goals: ag, team_b_goals: bg })

describe('h2hSummary', () => {
  it('yalnızca maç anından önceki karşılaşmalar; takım kimliğiyle sayılır (saha değişse de)', () => {
    const list = [g('2026-12-20', A, B, 5, 0), g('2026-05-01', B, A, 1, 2), g('2025-11-01', A, B, 0, 0), g('2025-04-01', B, A, 3, 1), g('2024-10-01', A, B, 2, 2)]
    const s = h2hSummary({ previous_matches_ids: list }, A, B, at('2026-12-20'))
    expect(s).toMatchObject({ mac: 4, evGalibiyet: 1, berabere: 2, depGalibiyet: 1, gol: 11, ust25: 3, kgVar: 3 })
    expect(s.ilk.slice(0, 10)).toBe('2024-10-01')
    expect(s.son.slice(0, 10)).toBe('2026-05-01')
  })
  it('yalnızca maç tarihinden önceki son 8 yıl; 8 yıl içinde 3\'ten azsa null', () => {
    const kick = at('2026-12-19')
    const old = [g('2017-04-08', A, B, 3, 1), g('2016-12-26', B, A, 0, 3), g('2015-12-01', A, B, 4, 1), g('2014-09-27', B, A, 2, 4)]
    expect(h2hSummary({ previous_matches_ids: old }, A, B, kick)).toBeNull()
    const mixed = [g('2018-12-20', A, B, 1, 0), g('2018-12-18', A, B, 1, 0), g('2022-01-01', A, B, 2, 2), g('2025-01-01', B, A, 0, 1), ...old]
    expect(h2hSummary({ previous_matches_ids: mixed }, A, B, kick)).toMatchObject({ mac: 3, evGalibiyet: 2, berabere: 1, depGalibiyet: 0 })
  })

  it('en çok son 10; 3\'ten az ya da başka takımların maçı sayılmaz', () => {
    const many = Array.from({ length: 14 }, (_, i) => g(`20${19 + Math.floor(i / 2)}-0${1 + (i % 2) * 6}-01`, A, B, 1, 0))
    expect(h2hSummary({ previous_matches_ids: many }, A, B, at('2026-01-02'))).toMatchObject({ mac: 10, evGalibiyet: 10 })
    expect(h2hSummary({ previous_matches_ids: [g('2025-01-01', A, B, 1, 0), g('2024-01-01', A, 9, 1, 0), g('2023-01-01', A, B, 1, 0)] }, A, B, at('2026-01-01'))).toBeNull()
    expect(h2hSummary(null, A, B, at('2026-01-01'))).toBeNull()
  })
})

const bucketStats = (scored: number[], conceded: number[], mp = 15, rec = 15) => {
  const keys = ['0_to_10', '11_to_20', '21_to_30', '31_to_40', '41_to_50', '51_to_60', '61_to_70', '71_to_80', '81_to_90']
  const s: Record<string, number> = { seasonMatchesPlayed_overall: mp, seasonMatchesPlayedGoalTimingRecorded_overall: rec }
  keys.forEach((k, i) => ((s[`goals_scored_min_${k}`] = scored[i]), (s[`goals_conceded_min_${k}`] = conceded[i])))
  s.seasonScoredNum_overall = scored.reduce((x, y) => x + y, 0)
  s.seasonConcededNum_overall = conceded.reduce((x, y) => x + y, 0)
  return { stats: s }
}

describe('first30Of', () => {
  it('ilk üç 10 dakikalık dilim / sezon golü; atılan ve yenen ayrı; 10 golden az taraf yazılmaz', () => {
    const r = first30Of(bucketStats([2, 2, 3, 2, 2, 4, 3, 5, 2], [1, 0, 0, 4, 3, 2, 1, 0, 1]))
    expect(r.atilan).toEqual({ gol: 7, toplam: 25, yuzde: 28 })
    expect(r.yenilen).toEqual({ gol: 1, toplam: 12, yuzde: 8 })
    expect(first30Of(bucketStats([1, 1, 1, 1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 0, 0])).atilan.yok).toMatch(/< 10/)
  })
  it('gol dakikası kaydı eksikse ya da dilim toplamı tutmuyorsa yok', () => {
    expect(first30Of(bucketStats([2, 2, 3, 2, 2, 4, 3, 5, 2], [1, 0, 0, 4, 3, 2, 1, 0, 1], 15, 14))).toBeNull()
    const bad = bucketStats([2, 2, 3, 2, 2, 4, 3, 5, 2], [1, 0, 0, 4, 3, 2, 1, 0, 1])
    bad.stats.seasonScoredNum_overall = 30
    expect(first30Of(bad).atilan.yok).toMatch(/tutmuyor/)
  })
})

describe('kart: Takım notları bilgi satırları', () => {
  const h2h = { mac: 10, evGalibiyet: 6, berabere: 2, depGalibiyet: 2, gol: 29, ust25: 6, kgVar: 5, ilk: '2021-03-21T20:00:00.000Z', son: '2025-12-02T20:00:00.000Z' }
  const ilk30 = { mac: 15, kayitli: 15, atilan: { gol: 12, toplam: 45, yuzde: 27 }, yenilen: { yok: 'sezon golü 8 (< 10)' } }
  const m = makeMatch({}, { home: 'Ev FC', away: 'Dep FC', teamExtras: { at: 'x', home: teamExtraOf({ ilk30 } as unknown as ApiTeamEntry), away: {}, h2h: h2hOf(h2h)! } })

  it('H2H takım adlarıyla; ilk 30 dakika yalnızca geçerli taraf', () => {
    expect(h2hNote(m)).toMatchObject({ subject: 'Son 10 maç, 2021–2025', label: 'Ev FC 6 G · 2 B · Dep FC 2 G', value: 'ort. 2,9 gol', detail: '2.5 ÜST 6/10 · KG VAR 5/10' })
    expect(first30Notes(m)).toEqual([{ key: 'ilk30|home', subject: 'Ev FC', label: 'İlk 30 dk gol payı', value: 'atılan %27 (12/45 gol)', detail: 'sezon, tüm maçlar' }])
    expect(infoNotes(m)).toHaveLength(2)
  })
  it('8 yıl kuralından önce üretilmiş dosya: en eski karşılaşma 8 yıldan eskiyse gösterilmez', () => {
    expect(h2hOf({ ...h2h, ilk: '2008-12-26T15:00:00.000Z' }, '2026-12-19')).toBeNull()
    expect(h2hOf(h2h, '2026-12-19')).not.toBeNull()
  })

  it('tutarsız H2H ve eksik gol dakikası kaydı alınmaz', () => {
    expect(h2hOf({ ...h2h, mac: 2, evGalibiyet: 0 })).toBeNull()
    expect(h2hOf({ ...h2h, berabere: 3 })).toBeNull()
    expect(teamExtraOf({ ilk30: { ...ilk30, kayitli: 14 } } as unknown as ApiTeamEntry)).toEqual({})
  })
  it('AI istemine (csv-v3): H2H tek satır; ilk 30 dakika yalnızca İLK YARI 0.5 ÜST sorulan maçta', () => {
    const full = buildPrompts([{ match: m, predictions: [], evaluate: ['over25'] }], 'chatgpt', 'x')[0].text
    const text = full.slice(full.indexOf(DATA_START), full.indexOf(DATA_END))
    expect(text).toContain('H2H: Son karşılaşmalar · 2021–2025 · Ev FC 6 G · 2 B · Dep FC 2 G (10 maç · ort. 2,9 gol · 2.5 ÜST 6/10 · KG VAR 5/10)')
    expect(text).not.toContain('Son 10 maç')
    expect(text).not.toContain('İlk 30')
    const ht = buildPrompts([{ match: m, predictions: [], evaluate: ['ht05'] }], 'chatgpt', 'x')[0].text
    // Yalnızca geçerli taraf (deplasmanın verisi yok)
    expect(ht).toContain('İlk 30 dk gol payı (API verisi): ev atılan %27 (12/45 gol)\n')
  })
})
