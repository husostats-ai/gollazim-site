import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
// @ts-expect-error -- .mjs betik kütüphanesi (api-gun), tür bildirimi yok
import { MIN_ASSISTS, playerLists, TOP_ASSISTS } from '../../../scripts/lib/takim.mjs'
import TeamTable, { teamTableRows } from '../../components/TeamTable'
import type { AssistNote, Match } from '../../types'
import { matchBlock } from '../ai/prompt'
import { makeMatch } from '../analysis/testUtils'
import { ASSISTS_MAX, ASSISTS_MIN, teamExtraOf, type ApiTeamEntry } from './apiTeamData'
import { ASSISTS_LABEL, ASSISTS_TITLE, assistText } from './assists'
import { DAY, dayMatches, memberInput, TEAM_EXTRAS, TEAM_LISTS } from '../member/__fixtures__/rawData'
import { buildMemberPayload, type MemberPayload } from '../member/payload'
import { withoutStatLines } from '../member/__fixtures__/oldStats'
import { assertMemberPayload, MemberPayloadError, readMemberPayload } from '../member/schema'
import { MEMBER_TEAM_ROWS, memberAssistText } from '../member/labels'
import { memberTeamInputs, memberTeamOf } from './memberTeam'

// TEST: "En çok asist yapanlar" (yalnız admin kartı). Uydurma oyuncu verisi (league-players biçiminde).
const T = 7
const day = (d: string) => Date.parse(`${d}T15:00:00Z`) / 1000
const played = ['2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'].map((d, i) => ({ id: i, date_unix: day(d) }))
const p = (id: number, name: string, assists: number, last: string | null, extra: Record<string, unknown> = {}) => ({
  id, known_as: name, full_name: `${name} Tam`, club_team_id: T, club_team_2_id: -1, goals_overall: 1, assists_overall: assists,
  appearances_overall: 12, minutes_played_overall: 900, last_match_timestamp: last ? day(last) : -1, rank_in_club_top_scorer: 0, ...extra,
})
const names = (players: unknown[]) => playerLists(players, T, played).asistciler.map((x: { ad: string }) => x.ad)

describe('betik: asistçiler (playerLists.asistciler)', () => {
  it('sabitler ve admin ayrıştırıcısı aynı sınırda', () => {
    expect([MIN_ASSISTS, TOP_ASSISTS]).toEqual([ASSISTS_MIN, ASSISTS_MAX])
  })

  it('asist sayısına göre en fazla 2; biçim { id, ad, asist, mac }', () => {
    const out = playerLists([p(1, 'Üç', 3, '2026-12-13'), p(2, 'Beş', 5, '2026-12-06'), p(3, 'İki', 2, '2026-12-13')], T, played)
    expect(out.asistciler).toEqual([{ id: 2, ad: 'Beş', asist: 5, mac: 12 }, { id: 1, ad: 'Üç', asist: 3, mac: 12 }])
  })

  it('eşik altı (< 2 asist), son 3 maçta oynamamış, ikinci kulübü olan ve başka takımın oyuncusu alınmaz', () => {
    expect(names([
      p(1, 'Bir Asist', 1, '2026-12-13'),
      p(2, 'Oynamadı', 9, '2026-10-18'),
      p(3, 'Transfer', 8, '2026-12-13', { club_team_2_id: 93 }),
      p(4, 'Başka', 7, '2026-12-13', { club_team_id: 99 }),
      p(5, 'Alan Yok', 0, '2026-12-13', { assists_overall: null }),
      p(6, 'Kalan', 2, '2026-11-29'),
    ])).toEqual(['Kalan'])
  })

  it('sınırda eşitlik: eşit grup alınmaz (keyfi seçim yok); girdi sırası sonucu değiştirmez', () => {
    const tie = [p(1, 'Lider', 4, '2026-12-13'), p(2, 'Eşit A', 2, '2026-12-13'), p(3, 'Eşit B', 2, '2026-12-13')]
    expect(names(tie)).toEqual(['Lider'])
    expect(names([...tie].reverse())).toEqual(['Lider'])
    // ilk iki eşit, üçüncü geride: ikisi de alınır
    expect(names([p(1, 'A', 5, '2026-12-13'), p(2, 'B', 5, '2026-12-13'), p(3, 'C', 3, '2026-12-13')])).toEqual(['A', 'B'])
    // üçü eşit: hiçbiri
    expect(names([p(1, 'A', 3, '2026-12-13'), p(2, 'B', 3, '2026-12-13'), p(3, 'C', 3, '2026-12-13')])).toEqual([])
  })

  it('takımın oyuncusu ya da tamamlanmış maçı yoksa liste de yok', () => {
    expect(playerLists([], T, played)).toBeNull()
    expect(playerLists([p(1, 'A', 5, '2026-12-13')], T, [])).toBeNull()
  })
})

const entry = (asistciler: unknown) =>
  ({ oyuncular: { esik: null, golculer: [], atlanan: [], eksikler: [], ...(asistciler === undefined ? {} : { asistciler }) } }) as unknown as ApiTeamEntry

describe('admin ayrıştırıcısı: teamExtraOf → assists', () => {
  it('geçerli kayıtlar, en fazla 2', () => {
    const ex = teamExtraOf(entry([{ id: 1, ad: 'Nicolas Jackson', asist: 5, mac: 15 }, { id: 2, ad: 'Isco', asist: 3, mac: 14 }, { id: 3, ad: 'Fazla', asist: 2, mac: 9 }]))
    expect(ex.assists).toEqual([{ name: 'Nicolas Jackson', assists: 5, apps: 15 }, { name: 'Isco', assists: 3, apps: 14 }])
  })

  it('alan yok (eski dosya), boş, eşik altı ya da bozuk kayıt: satır yok', () => {
    expect(teamExtraOf(entry(undefined)).assists).toBeUndefined()
    expect(teamExtraOf(entry([])).assists).toBeUndefined()
    expect(teamExtraOf(entry([{ id: 1, ad: 'Bir', asist: 1, mac: 5 }])).assists).toBeUndefined()
    expect(teamExtraOf(entry([{ id: 1, ad: '', asist: 4, mac: 5 }, { id: 2, ad: 'X', asist: -1, mac: 5 }, { id: 3, ad: 'Y', asist: 4, mac: 0 }, null])).assists).toBeUndefined()
    expect(teamExtraOf(entry('bozuk')).assists).toBeUndefined()
  })
})

describe('admin kartı: "En çok asist (test)" satırı', () => {
  it('metin "N. Jackson 5 asist"; admin ve üye kartında aynı etiket ve metin', () => {
    expect(assistText({ name: 'Nicolas Jackson', assists: 5, apps: 15 })).toBe('N. Jackson 5 asist')
    expect(assistText({ name: 'Isco', assists: 2, apps: 15 })).toBe('Isco 2 asist')
    expect(assistText({ name: 'Alysson Edward Franco da Rocha Sanches', assists: 4, apps: 15 })).toBe('A. Sanches 4 asist')
    expect(memberAssistText({ name: 'Cole Palmer', assists: 3 })).toBe('C. Palmer 3 asist')
    expect(ASSISTS_TITLE).toContain('bilgi notu, tahmin değildir')
    expect(ASSISTS_LABEL).toBe('En çok asist')
    expect(ASSISTS_LABEL).toBe(MEMBER_TEAM_ROWS.assists.label)
  })

  const base = { home: 'Ev FC', away: 'Dep FC' }
  const rowsOf = (match: Match) => teamTableRows({ match, standings: { home: null, away: null } as never, forms: { home: null, away: null }, teamNotes: { listing: { lists: [], listed: [] }, notes: [] } as never })
  const withData = makeMatch({}, {
    ...base,
    teamExtras: {
      at: 'x',
      home: { scorers: [{ name: 'Golcü', goals: 5, apps: 15, lastMatch: null }], assists: [{ name: 'Nicolas Jackson', assists: 5, apps: 15 }, { name: 'Cole Palmer', assists: 3, apps: 15 }] },
      away: {},
    },
  })

  it('"En çok gol atanlar" satırının hemen altında; yalnız veri olan tarafta değer', () => {
    const rows = rowsOf(withData)
    const keys = rows.map((r) => r.key)
    expect(keys.slice(-2)).toEqual(['scorers', 'assists'])
    const row = rows.find((r) => r.key === 'assists')!
    expect(row.cells.away).toBeNull()
    const h = renderToStaticMarkup(createElement(TeamTable, { match: withData, standings: { home: null, away: null } as never, forms: { home: null, away: null }, teamNotes: { listing: { lists: [], listed: [] }, notes: [] } as never, footer: null }))
    expect(h).toContain('N. Jackson 5 asist')
    expect(h).toContain('C. Palmer 3 asist')
    expect(h).toContain(ASSISTS_TITLE)
  })

  it('veri yoksa satır hiç çizilmez', () => {
    expect(rowsOf(makeMatch({}, { ...base, teamExtras: { at: 'x', home: { scorers: [{ name: 'Golcü', goals: 5, apps: 15, lastMatch: null }] }, away: {} } })).map((r) => r.key)).not.toContain('assists')
  })

  it('AI prompt\'una girmez', () => {
    const block = matchBlock({ match: withData, predictions: [], evaluate: [] }, 1)
    expect(block).not.toContain('asist')
    expect(block).not.toContain('Jackson')
  })
})

describe('üye paketi (sürüm 18): yalnızca ad ve asist sayısı', () => {
  const assists = [{ name: 'Asistçi Kanarya', assists: 7, apps: 15 }]
  const kuzey = () => dayMatches(DAY).find((m) => m.home === 'Kuzey Yıldızı')!
  const withAssists = (list: AssistNote[]): Match => ({ ...kuzey(), teamExtras: { ...TEAM_EXTRAS, home: { ...TEAM_EXTRAS.home, assists: list }, away: { ...TEAM_EXTRAS.away, assists: list } } })
  const side = (list: AssistNote[]) => memberTeamOf(withAssists(list), dayMatches(DAY), TEAM_LISTS, [], { logos: true }).home

  it('takım bölümüne { name, assists } girer; maç sayısı girmez; en fazla 2', () => {
    expect(side(assists)!.assists).toEqual([{ name: 'Asistçi Kanarya', assists: 7 }])
    expect(side([...assists, { name: 'İki', assists: 3, apps: 1 }, { name: 'Üç', assists: 2, apps: 1 }])!.assists).toHaveLength(2)
  })

  it('eksik ya da eşik altı veri: alan hiç yazılmaz', () => {
    expect(side([])!.assists).toBeUndefined()
    expect(side([{ name: 'Bir', assists: 1, apps: 9 }])!.assists).toBeUndefined()
    expect(side([{ name: '', assists: 4, apps: 9 }])!.assists).toBeUndefined()
    expect(side([{ name: 'x'.repeat(61), assists: 4, apps: 9 }])!.assists).toBeUndefined()
    const { assists: _drop, ...home } = TEAM_EXTRAS.home!
    void _drop
    const plain: Match = { ...kuzey(), teamExtras: { ...TEAM_EXTRAS, home, away: { ...TEAM_EXTRAS.away, assists: undefined } } }
    expect(memberTeamOf(plain, dayMatches(DAY), TEAM_LISTS, [], { logos: true }).home!.assists).toBeUndefined()
  })

  it('paketin tamamı şemadan geçer; asist alanında maç sayısı, kaynak ya da adres yok', () => {
    const input = memberInput()
    const days = input.days.map((d) => {
      if (d.date !== DAY) return d
      const matches = d.matches.map((m) => (m.id === kuzey().id ? withAssists(assists) : m))
      return { ...d, matches, teams: memberTeamInputs(matches, TEAM_LISTS, [], { logos: true }) }
    })
    const payload = buildMemberPayload({ ...input, days })
    expect(() => assertMemberPayload(payload)).not.toThrow()
    const m = payload.days.find((d) => d.date === DAY)!.matches.find((x) => x.home === 'Kuzey Yıldızı')!
    expect(m.team!.home!.assists).toEqual([{ name: 'Asistçi Kanarya', assists: 7 }])
    expect(JSON.stringify(m.team!.home!.assists)).not.toMatch(/apps|footystats|kaynak|https?:/i)
  })

  it('şema: sürüm 17 pakette assists reddedilir; sürüm 18 pakette fazladan alan ve 2 altı değer reddedilir', () => {
    const base = buildMemberPayload(memberInput())
    const variant = (change: (p: MemberPayload) => void) => {
      const copy = JSON.parse(JSON.stringify(base)) as MemberPayload
      change(copy)
      return () => assertMemberPayload(copy)
    }
    const home = (p: MemberPayload) => p.days.find((d) => d.date === DAY)!.matches.find((x) => x.home === 'Kuzey Yıldızı')!.team!.home!
    expect(variant(() => {})).not.toThrow()
    // Sürüm 17'ye indirirken sürüm 19'da gelen öne çıkan veriler de çıkarılır (bu testin konusu asist alanı).
    expect(variant((p) => void (withoutStatLines(p), ((p as { v: number }).v = 17)))).toThrow('izinli olmayan alan: assists')
    expect(variant((p) => void ((home(p).assists![0] as unknown as Record<string, unknown>).apps = 9))).toThrow(MemberPayloadError)
    expect(variant((p) => void (home(p).assists![0].assists = 1))).toThrow(MemberPayloadError)
    expect(variant((p) => void (home(p).assists = []))).toThrow(MemberPayloadError)
    expect(variant((p) => void (home(p).assists = [...home(p).assists!, { name: 'Üç', assists: 2 }]))).toThrow(MemberPayloadError)
  })

  it('üye okuyucusu: sürüm 17 pakette assists yok sayılır (kartın geri kalanı açılır)', () => {
    const copy = JSON.parse(JSON.stringify(buildMemberPayload(memberInput()))) as MemberPayload
    ;(copy as { v: number }).v = 17
    withoutStatLines(copy)
    const read = readMemberPayload(copy)
    const m = read.days.find((d) => d.date === DAY)!.matches.find((x) => x.home === 'Kuzey Yıldızı')!
    expect(m.team!.home!.assists).toBeUndefined()
    expect(m.team!.home!.scorers).toBeDefined()
  })
})
