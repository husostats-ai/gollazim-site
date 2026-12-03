import { describe, expect, it } from 'vitest'
import type { TeamAlias } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { aliasId } from '../league/matching'
import { isTeamListLeague, listCutoff, listFor, matchListing, TEAM_LIST_LEAGUES, unmatchedRows } from './matching'
import { teamListId, type RatioRow, type ShotsRow, type TeamList } from './types'

const PL = 'England · Premier League'
const DAY = '2026-12-06'

const ratio = (team: string, nextMatch = DAY, hits = 9, total = 10): RatioRow => ({ team, hits, total, percent: Math.round((hits / total) * 100), nextMatch, nextMatchRaw: '6/12' })
const shots = (team: string, played = 14, s = 73): ShotsRow => ({ team, played, shots: s, goals: 28 })

const list = (type: TeamList['type'], rows: (RatioRow | ShotsRow)[], pastedAt = '2026-12-05T09:00:00.000Z', league = PL): TeamList =>
  ({ id: teamListId(type, league, pastedAt), type, league, source: 'kaynak', pastedAt, skipped: [], rows }) as TeamList

const match = makeMatch({}, { id: 'a', date: DAY, time: '17:00', league: PL, home: 'Arsenal FC', away: 'Chelsea' })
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

  it('beş lig dışındaki maçta, liste aynı adla kaydedilmiş olsa bile not yok', () => {
    const wales = makeMatch({}, { date: DAY, league: 'Wales · Premier League', home: 'Arsenal FC', away: 'Chelsea' })
    expect(matchListing(wales, [wales], [list('cleanSheet', [ratio('Arsenal')], undefined, 'Wales · Premier League')], [])).toEqual({ lists: [], listed: [] })
  })
})

describe('listFor: hangi liste', () => {
  const old = list('cleanSheet', [ratio('Arsenal')], '2026-12-01T09:00:00.000Z')
  const latest = list('cleanSheet', [ratio('Chelsea')], '2026-12-06T18:00:00.000Z')
  const lists = [latest, old, list('over25', [], '2026-12-07T09:00:00.000Z')]

  it('verilmezse en son yapıştırılan; tür ve lig ayrı', () => {
    expect(listFor(lists, 'cleanSheet', PL)?.id).toBe(latest.id)
    expect(listFor(lists, 'under25', PL)).toBeNull()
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

describe('matchListing: maçın takımları', () => {
  it('oran listesinde yalnızca sıradaki maç günü maç gününe eşitse', () => {
    const lists = [list('cleanSheet', [ratio('Arsenal'), ratio('Chelsea', '2026-12-07')])]
    const { lists: available, listed } = matchListing(match, day, lists, [])
    expect(available.map((l) => l.type)).toEqual(['cleanSheet'])
    expect(listed.map((l) => [l.side, l.csvTeam, l.row.team])).toEqual([['home', 'Arsenal FC', 'Arsenal']])
  })

  it('şut listesinde tarih yok: lig + takım yeter', () => {
    const { listed } = matchListing(match, day, [list('shotsOnTarget', [shots('Chelsea'), shots('Arsenal')])], [])
    expect(listed.map((l) => [l.side, l.row.team])).toEqual([['home', 'Arsenal'], ['away', 'Chelsea']])
  })

  it('takım listede yoksa kapsam yine görünür (liste var, satır yok)', () => {
    const { lists, listed } = matchListing(match, day, [list('over25', [ratio('Liverpool')])], [])
    expect(lists).toHaveLength(1)
    expect(listed).toEqual([])
  })

  it('takma ad: kaynak sitedeki farklı yazım ayrı tablodaki seçimle bağlanır', () => {
    const lists = [list('cleanSheet', [ratio('The Gunners')])]
    expect(matchListing(match, day, lists, []).listed).toEqual([])
    const alias: TeamAlias = { id: aliasId(PL, 'Arsenal FC'), league: PL, csvTeam: 'Arsenal FC', tableTeam: 'The Gunners' }
    expect(matchListing(match, day, lists, [alias]).listed.map((l) => l.csvTeam)).toEqual(['Arsenal FC'])
    // Başka ligin takma adı kullanılmaz
    expect(matchListing(match, day, lists, [{ ...alias, league: 'Spain · La Liga', id: aliasId('Spain · La Liga', 'Arsenal FC') }]).listed).toEqual([])
  })

  it('belirsiz normalize eşleşme yapılmaz (lig tablosuyla aynı kural)', () => {
    const lists = [list('cleanSheet', [ratio('Arsenal'), ratio('Arsenal AFC')])]
    expect(matchListing(match, day, lists, []).listed).toEqual([])
  })

  it('before: maçtan sonra yapıştırılan liste kullanılmaz', () => {
    const after = list('cleanSheet', [ratio('Arsenal')], '2026-12-06T16:00:00.000Z')
    expect(matchListing(match, day, [after], []).listed).toHaveLength(1)
    expect(matchListing(match, day, [after], [], listCutoff(match)!)).toEqual({ lists: [], listed: [] })
  })
})

describe('unmatchedRows: eşleşmeyen satırlar', () => {
  it('takım adı bulunamadı / hiçbir maçla eşleşmedi; eşleşen satır listelenmez', () => {
    const l = list('cleanSheet', [ratio('Arsenal'), ratio('Bilinmeyen Kulüp'), ratio('Liverpool', '2026-12-09')])
    expect(unmatchedRows(l, day, [])).toEqual([
      { team: 'Bilinmeyen Kulüp', reason: 'no-team' },
      { team: 'Liverpool', reason: 'no-match' },
    ])
  })

  it('şut listesinde tarih denetimi yok', () => {
    expect(unmatchedRows(list('shotsOnTarget', [shots('Everton'), shots('Yok FC')]), day, [])).toEqual([{ team: 'Yok FC', reason: 'no-team' }])
  })
})
