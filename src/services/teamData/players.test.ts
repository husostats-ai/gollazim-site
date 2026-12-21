import { describe, expect, it } from 'vitest'
// @ts-expect-error -- .mjs betik kütüphanesi (api-gun), tür bildirimi yok
import { logoOf, playerLists, recentCutoff } from '../../../scripts/lib/takim.mjs'
import { makeMatch } from '../analysis/testUtils'
import { matchBlock } from '../ai/prompt'
import { absenceText, PROMPT_ABSENCES_LABEL, promptAbsencesLine, scorerText } from './extras'
import { teamExtraOf, type ApiTeamEntry } from './apiTeamData'

// Uydurma oyuncu verisi (league-players biçiminde); değerler gerçek değil.
const T = 7
const day = (d: string) => Date.parse(`${d}T15:00:00Z`) / 1000
const played = ['2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'].map((d, i) => ({ id: i, date_unix: day(d) }))
const p = (id: number, name: string, goals: number, minutes: number, last: string | null, extra: Record<string, unknown> = {}) => ({
  id, known_as: name, full_name: `${name} Tam`, club_team_id: T, goals_overall: goals, appearances_overall: 10, minutes_played_overall: minutes,
  last_match_timestamp: last ? day(last) : -1, rank_in_club_top_scorer: 0, ...extra,
})

describe('playerLists: en çok gol atanlar ve olası eksikler', () => {
  it('son 3 lig maçının en eskisi eşik; ondan eski son maç atlanır, sıradaki adaya geçilir', () => {
    expect(recentCutoff(played)).toBe(day('2026-11-29'))
    const players = [
      p(1, 'Sakat Golcü', 9, 600, '2026-10-18'),
      p(2, 'Birinci', 7, 900, '2026-12-13'),
      p(3, 'Eşikte', 5, 800, '2026-11-29'),
      p(4, 'Üçüncü', 4, 700, '2026-12-06'),
      p(5, 'Başka Takım', 20, 900, '2026-12-13', { club_team_id: 99 }),
      p(6, 'Dakikacı', 0, 1500, '2026-11-01'),
    ]
    const out = playerLists(players, T, played)
    expect(out.golculer.map((x: { ad: string }) => x.ad)).toEqual(['Birinci', 'Eşikte'])
    expect(out.atlanan.map((x: { ad: string }) => x.ad)).toEqual(['Sakat Golcü'])
    expect(out.eksikler.map((x: { ad: string }) => x.ad)).toEqual(['Sakat Golcü', 'Dakikacı'])
  })

  it('eşit golde API\'nin kulüp içi golcü sırası', () => {
    const out = playerLists([p(1, 'B', 5, 1, '2026-12-13', { rank_in_club_top_scorer: 2 }), p(2, 'A', 5, 1, '2026-12-13', { rank_in_club_top_scorer: 1 })], T, played)
    expect(out.golculer.map((x: { ad: string }) => x.ad)).toEqual(['A', 'B'])
  })

  it('tamamlanmış lig maçı ya da takımın oyuncusu yoksa null', () => {
    expect(playerLists([p(1, 'A', 1, 1, '2026-12-13')], T, [])).toBeNull()
    expect(playerLists([], T, played)).toBeNull()
  })

  it('logo: tam adres ya da maçtaki göreli yol', () => {
    expect(logoOf({ image: 'https://cdn.footystats.org/img/teams/x.png' }, null)).toBe('https://cdn.footystats.org/img/teams/x.png')
    expect(logoOf(null, 'teams/y.png')).toBe('https://cdn.footystats.org/img/teams/y.png')
    expect(logoOf(null, '')).toBeNull()
  })
})

describe('kart ekleri ve AI prompt satırı', () => {
  const entry = {
    logo: 'https://cdn.footystats.org/img/teams/england-arsenal-fc.png',
    oyuncular: {
      esik: null,
      golculer: [
        { id: 1, ad: 'Birinci', gol: 7, mac: 15, dk: 900, sonMac: '2026-12-13T14:00:00.000Z' },
        { id: 2, ad: 'İkinci', gol: 5, mac: 14, dk: 800, sonMac: '2026-12-13T14:00:00.000Z' },
      ],
      atlanan: [],
      eksikler: [{ id: 3, ad: 'Sakat', gol: 3, mac: 7, dk: 599, sonMac: '2026-10-18T15:30:00.000Z' }],
    },
  } as unknown as ApiTeamEntry

  it('teamExtraOf: logo, en fazla 2 golcü, olası eksikler; geçersiz logo adresi alınmaz', () => {
    const ex = teamExtraOf(entry)
    expect(ex.logo).toBe(entry.logo)
    expect(ex.scorers?.map(scorerText)).toEqual(['Birinci · 7 gol (15 maç)', 'İkinci · 5 gol (14 maç)'])
    // Tarih, oyuncunun son oynadığı maçın günüdür (Türkiye saati); sakatlık tarihi gibi okunmasın diye "son maçı" yazar
    expect(ex.absences?.map(absenceText)).toEqual(['Sakat (son maçı 18.10)'])
    expect(absenceText({ name: 'Tarihsiz', goals: 0, apps: 1, lastMatch: null })).toBe('Tarihsiz')
    expect(teamExtraOf({ ...entry, logo: 'javascript:alert(1)', oyuncular: null } as unknown as ApiTeamEntry)).toEqual({})
    expect(teamExtraOf(null)).toEqual({})
  })

  it('prompt: olası eksikler satırı yalnızca veri varsa', () => {
    const m = makeMatch({}, { home: 'Ev FC', away: 'Dep FC', teamExtras: { at: 'x', home: teamExtraOf(entry), away: {} } })
    expect(promptAbsencesLine(m)).toBe(`${PROMPT_ABSENCES_LABEL}: ev Ev FC: Sakat (son maçı 18.10)`)
    expect(PROMPT_ABSENCES_LABEL).toContain("parantezdeki 'son maçı' oyuncunun son oynadığı maçın tarihidir, sakatlık tarihi değildir")
    const block = matchBlock({ match: m, predictions: [], evaluate: [] }, 1)
    expect(block).toContain('Olası eksikler (API verisinden')
    const plain = makeMatch({})
    expect(promptAbsencesLine(plain)).toBeNull()
    expect(matchBlock({ match: plain, predictions: [], evaluate: [] }, 1)).not.toContain('Olası eksikler')
  })
})
