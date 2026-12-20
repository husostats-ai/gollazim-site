import { describe, expect, it } from 'vitest'
import type { TeamAlias } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { aliasId } from '../league/matching'
import { API_TEAM_LIST_SOURCE, isTeamListLeague, listCutoff, listFor, matchListing, rowMatches, TEAM_LIST_LEAGUES } from './matching'
import { teamListId, type RateRow, type ShotsRow, type TeamList } from './types'

const PL = 'England · Premier League'
const DAY = '2026-12-06'

const rate = (team: string, hits = 7, played = 13): RateRow => ({ team, played, hits, percent: Math.round((hits / played) * 100) })
const shots = (team: string): ShotsRow => ({ team, played: 13, shots: 124, goals: 20 })
const list = (type: TeamList['type'], rows: (RateRow | ShotsRow)[], pastedAt = '2026-12-05T09:00:00.000Z', league = PL): TeamList =>
  ({ id: teamListId(type, league, pastedAt), type, league, source: 'kaynak', pastedAt, skipped: [], rows }) as TeamList

// CSV yazımı FC'siz, kaynak yazımı FC/AFC'li (Premier Lig örneği)
const match = makeMatch({}, { id: 'a', date: DAY, time: '17:00', league: PL, home: 'Arsenal', away: 'Hull City' })
const other = makeMatch({}, { id: 'b', date: DAY, time: '20:00', league: PL, home: 'Liverpool', away: 'Everton' })
const day = [match, other]

describe('kapsam: yalnızca beş büyük lig', () => {
  it('beş lig ve yazımları', () => {
    expect(TEAM_LIST_LEAGUES).toEqual(['England · Premier League', 'Spain · La Liga', 'Germany · Bundesliga', 'Italy · Serie A', 'France · Ligue 1'])
    expect(isTeamListLeague(PL)).toBe(true)
    expect(isTeamListLeague('Wales · Premier League')).toBe(false)
    expect(isTeamListLeague('Germany · 2. Bundesliga')).toBe(false)
    expect(isTeamListLeague(undefined)).toBe(false)
  })

  it('beş lig dışındaki maçta, liste aynı adla kaydedilmiş olsa bile eşleşme yok', () => {
    const wales = makeMatch({}, { date: DAY, league: 'Wales · Premier League', home: 'Arsenal', away: 'Chelsea' })
    expect(matchListing(wales, [wales], [list('cleanSheet', [rate('Arsenal FC')], undefined, 'Wales · Premier League')], [])).toEqual({ lists: [], listed: [] })
  })

  it('API listesi (kaynak "API") beş lig dışında da kullanılır', () => {
    const W = 'Wales · Premier League'
    const wales = makeMatch({}, { date: DAY, time: '17:00', league: W, home: 'Arsenal', away: 'Chelsea' })
    const api = { ...list('cleanSheet', [rate('Arsenal')], undefined, W), source: API_TEAM_LIST_SOURCE }
    const listing = matchListing(wales, [wales], [api], [], listCutoff(wales)!)
    expect(listing.lists).toEqual([api])
    expect(listing.listed.map((l) => [l.side, l.csvTeam])).toEqual([['home', 'Arsenal']])
  })
})

describe('listFor: hangi liste', () => {
  const old = list('cleanSheet', [rate('Arsenal FC')], '2026-12-01T09:00:00.000Z')
  const latest = list('cleanSheet', [rate('Chelsea FC')], '2026-12-06T18:00:00.000Z')
  const lists = [latest, old, list('over25', [], '2026-12-07T09:00:00.000Z')]

  it('verilmezse en son yapıştırılan; tür ve lig ayrı', () => {
    expect(listFor(lists, 'cleanSheet', PL)?.id).toBe(latest.id)
    expect(listFor(lists, 'shots', PL)).toBeNull()
    expect(listFor(lists, 'cleanSheet', 'Spain · La Liga')).toBeNull()
  })

  it('before verilirse ondan ÖNCE yapıştırılan son liste (aynı an dahil değil)', () => {
    expect(listFor(lists, 'cleanSheet', PL, new Date('2026-12-06T14:00:00.000Z'))?.id).toBe(old.id)
    expect(listFor(lists, 'cleanSheet', PL, new Date('2026-12-06T18:00:00.000Z'))?.id).toBe(old.id)
    expect(listFor(lists, 'cleanSheet', PL, new Date('2026-12-01T09:00:00.000Z'))).toBeNull()
  })

  it('maçın başlama anı Türkiye saatiyle; saat yoksa null', () => {
    expect(listCutoff(match)?.toISOString()).toBe('2026-12-06T14:00:00.000Z')
    expect(listCutoff({ date: DAY })).toBeNull()
  })
})

describe('matchListing: lig + takım adı (tarih yok)', () => {
  it('FC/AFC farkı normalizasyonla tolere edilir; tarih sütunu aranmaz', () => {
    const { lists, listed } = matchListing(match, day, [list('cleanSheet', [rate('Arsenal FC'), rate('Hull City AFC'), rate('Chelsea FC')])], [])
    expect(lists.map((l) => l.type)).toEqual(['cleanSheet'])
    expect(listed.map((l) => [l.side, l.csvTeam, l.row.team])).toEqual([
      ['home', 'Arsenal', 'Arsenal FC'],
      ['away', 'Hull City', 'Hull City AFC'],
    ])
  })

  it('üç tür ayrı ayrı bağlanır', () => {
    const lists = [list('cleanSheet', [rate('Arsenal FC')]), list('over25', [rate('Arsenal FC')]), list('shots', [shots('Arsenal')])]
    expect(matchListing(match, day, lists, []).listed.map((l) => l.list.type)).toEqual(['cleanSheet', 'over25', 'shots'])
  })

  it('takım listede yoksa kapsam yine görünür (liste var, satır yok)', () => {
    const { lists, listed } = matchListing(match, day, [list('over25', [rate('Liverpool FC')])], [])
    expect(lists).toHaveLength(1)
    expect(listed).toEqual([])
  })

  it('takma ad: kaynak sitedeki farklı yazım ayrı tablodaki seçimle bağlanır; başka ligin takma adı kullanılmaz', () => {
    const lists = [list('cleanSheet', [rate('The Gunners')])]
    expect(matchListing(match, day, lists, []).listed).toEqual([])
    const alias: TeamAlias = { id: aliasId(PL, 'Arsenal'), league: PL, csvTeam: 'Arsenal', tableTeam: 'The Gunners' }
    expect(matchListing(match, day, lists, [alias]).listed.map((l) => l.csvTeam)).toEqual(['Arsenal'])
    expect(matchListing(match, day, lists, [{ ...alias, league: 'Spain · La Liga', id: aliasId('Spain · La Liga', 'Arsenal') }]).listed).toEqual([])
  })

  it('belirsiz normalize eşleşme yapılmaz (lig tablosuyla aynı kural)', () => {
    expect(matchListing(match, day, [list('cleanSheet', [rate('Arsenal FC'), rate('AFC Arsenal')])], []).listed).toEqual([])
  })

  it('before: maçtan sonra yapıştırılan liste kullanılmaz', () => {
    const after = list('cleanSheet', [rate('Arsenal FC')], '2026-12-06T16:00:00.000Z')
    expect(matchListing(match, day, [after], []).listed).toHaveLength(1)
    expect(matchListing(match, day, [after], [], listCutoff(match)!)).toEqual({ lists: [], listed: [] })
  })
})

describe('rowMatches: yapıştırma ekranında eşleşenler ve eşleşmeyenler', () => {
  const csvTeams = ['Arsenal', 'Hull City', 'Liverpool', 'Everton']

  it('eşleşen satır CSV adıyla; eşleşmeyenin nedeni gerçek nedeni', () => {
    const l = list('cleanSheet', [rate('Arsenal FC'), rate('Bilinmeyen Kulüp'), rate('Liverpool FC'), rate('Liverpool AFC'), rate('Everton')])
    expect(rowMatches(l, csvTeams, [])).toEqual([
      { team: 'Arsenal FC', csvTeam: 'Arsenal', kind: 'normalized' },
      { team: 'Bilinmeyen Kulüp', csvTeam: null, reason: 'no-team' },
      // İki satır da verideki tek "Liverpool"a uyuyor: belirsiz değil, aynı takıma iki satır
      { team: 'Liverpool FC', csvTeam: null, reason: 'shared' },
      { team: 'Liverpool AFC', csvTeam: null, reason: 'shared' },
      { team: 'Everton', csvTeam: 'Everton', kind: 'exact' },
    ])
  })

  it('belirsiz: ad verideki birden çok takıma uyuyor', () => {
    const l = list('cleanSheet', [rate('Everton AFC')])
    expect(rowMatches(l, ['Everton', 'Everton FC'], [])).toEqual([{ team: 'Everton AFC', csvTeam: null, reason: 'ambiguous' }])
  })

  it('aynı takıma iki satır: tam eşleşme normalize eşleşmeye, o da takma ada üstün gelir', () => {
    const l = list('cleanSheet', [rate('Liverpool FC'), rate('Liverpool'), rate('The Reds')])
    const alias = { id: 'x', league: PL, csvTeam: 'Liverpool', tableTeam: 'The Reds' }
    expect(rowMatches(l, csvTeams, [alias]).map((m) => [m.team, m.csvTeam, m.reason ?? m.kind])).toEqual([
      ['Liverpool FC', null, 'shared'],
      ['Liverpool', 'Liverpool', 'exact'],
      ['The Reds', null, 'shared'],
    ])
  })

  it('takma ad eklenince satır eşleşir', () => {
    const l = list('shots', [shots('The Tigers')])
    expect(rowMatches(l, csvTeams, [])[0].reason).toBe('no-team')
    expect(rowMatches(l, csvTeams, [{ id: aliasId(PL, 'Hull City'), league: PL, csvTeam: 'Hull City', tableTeam: 'The Tigers' }])[0].csvTeam).toBe('Hull City')
  })
})
