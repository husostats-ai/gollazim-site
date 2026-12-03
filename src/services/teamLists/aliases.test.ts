import { describe, expect, it } from 'vitest'
import type { TeamAlias } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { aliasId } from '../league/matching'
import { BIG3_NAMES } from './__fixtures__/big3Names'
import { frozenTeamNotes } from './freeze'
import { matchListing, rowMatches, teamListAliasId } from './matching'
import { matchTeamNotes, noteLine } from './notes'
import { teamListId, type RateRow, type ShotsRow, type TeamList } from './types'

// Denetimdeki hata (3 Aralık): takma ad "CSV takımı -> gol yememe listesinin yazımı" olarak çalışıyordu;
// şut listesindeki kısa ad ("Roma") CSV adıyla aynı olsa bile eşleşmiyordu. Artık önce ad kendisi
// eşleştirilir, takma ad yalnızca eşleşmeyen yazım için kullanılır.

const SA = 'Italy · Serie A'
const AT = '2026-12-03T08:30:00.000Z'
const rate = (team: string, hits = 3, played = 13): RateRow => ({ team, played, hits, percent: Math.round((hits / played) * 100) })
const shot = (team: string, shots = 150): ShotsRow => ({ team, played: 13, shots, goals: 20 })
const list = (type: TeamList['type'], league: string, rows: (RateRow | ShotsRow)[]): TeamList =>
  ({ id: teamListId(type, league, AT), type, league, source: 'FootyStats', pastedAt: AT, skipped: [], rows }) as TeamList
/** Yedekteki gibi eski kimlik biçimli ("lig|CSV takımı") takma adlar */
const oldAliases = (league: string): TeamAlias[] => BIG3_NAMES[league].aliases.map(([csvTeam, tableTeam]) => ({ id: aliasId(league, csvTeam), league, csvTeam, tableTeam }))

describe('Roma / AS Roma: tek takma ad iki liste türünde de çalışır', () => {
  const aliases: TeamAlias[] = [{ id: aliasId(SA, 'Roma'), league: SA, csvTeam: 'Roma', tableTeam: 'AS Roma' }]
  const csv = BIG3_NAMES[SA].csv

  it('gol yememe ("AS Roma", takma adla) ve şut ("Roma", doğrudan) aynı CSV takımına bağlanır', () => {
    expect(rowMatches(list('cleanSheet', SA, [rate('AS Roma')]), csv, aliases)).toEqual([{ team: 'AS Roma', csvTeam: 'Roma', kind: 'alias' }])
    expect(rowMatches(list('shots', SA, [shot('Roma')]), csv, aliases)).toEqual([{ team: 'Roma', csvTeam: 'Roma', kind: 'exact' }])
  })

  it('takma ad yazımı küçük/büyük harf ve ek farkını tolere eder; hedef de normalize eşleşir', () => {
    expect(rowMatches(list('cleanSheet', SA, [rate('as roma')]), csv, aliases)[0].csvTeam).toBe('Roma')
    const loose: TeamAlias[] = [{ id: teamListAliasId(SA, 'Associazione Sportiva Roma'), league: SA, csvTeam: 'Roma FC', tableTeam: 'Associazione Sportiva Roma' }]
    expect(rowMatches(list('cleanSheet', SA, [rate('Associazione Sportiva Roma')]), csv, loose)[0].csvTeam).toBe('Roma')
  })

  it('başka ligin takma adı kullanılmaz', () => {
    const other: TeamAlias[] = [{ id: aliasId('Spain · La Liga', 'Roma'), league: 'Spain · La Liga', csvTeam: 'Roma', tableTeam: 'AS Roma' }]
    expect(rowMatches(list('cleanSheet', SA, [rate('AS Roma')]), csv, other)[0]).toEqual({ team: 'AS Roma', csvTeam: null, reason: 'no-team' })
  })
})

describe('Serie A, Bundesliga, La Liga: gol yememe ve şut listeleri aynı takımları eşleştirir (yedekteki adlar ve 36 eski takma ad)', () => {
  for (const [league, names] of Object.entries(BIG3_NAMES)) {
    it(league, () => {
      const aliases = oldAliases(league)
      const clean = rowMatches(list('cleanSheet', league, names.cleanSheet.map((t) => rate(t))), names.csv, aliases)
      const shots = rowMatches(list('shots', league, names.shots.map((t) => shot(t))), names.csv, aliases)
      expect(clean.filter((m) => !m.csvTeam)).toEqual([])
      expect(shots.filter((m) => !m.csvTeam)).toEqual([])
      expect(new Set(clean.map((m) => m.csvTeam))).toEqual(new Set(names.csv))
      expect(new Set(shots.map((m) => m.csvTeam))).toEqual(new Set(names.csv))
    })
  }

  it('eski takma adların hepsi kendi yazımlarında çalışır (36 kayıt)', () => {
    let count = 0
    for (const [league, names] of Object.entries(BIG3_NAMES)) {
      for (const [csvTeam, tableTeam] of names.aliases) {
        expect(rowMatches(list('cleanSheet', league, [rate(tableTeam)]), names.csv, oldAliases(league))[0].csvTeam, tableTeam).toBe(csvTeam)
        count++
      }
    }
    expect(count).toBe(36)
  })

  it('"Borussia Mgladbach" (şut) ile "Borussia M\'gladbach" (CSV): takma adsız eşleşir (kesme işareti)', () => {
    const league = 'Germany · Bundesliga'
    expect(rowMatches(list('shots', league, [shot('Borussia Mgladbach')]), BIG3_NAMES[league].csv, [])[0]).toEqual({ team: 'Borussia Mgladbach', csvTeam: "Borussia M'gladbach", kind: 'normalized' })
  })
})

describe('kart: Roma – Lazio', () => {
  it('şut notu iki takım için de çıkar (önceden takma ad yüzünden hiç çıkmıyordu)', () => {
    const names = BIG3_NAMES[SA]
    const match = makeMatch({}, { id: 'rl', date: '2026-12-06', time: '20:45', league: SA, home: 'Roma', away: 'Lazio' })
    const lists = [
      list('cleanSheet', SA, names.cleanSheet.map((t) => (t === 'AS Roma' ? rate(t, 7) : rate(t)))),
      list('shots', SA, names.shots.map((t) => (t === 'Roma' ? shot(t, 187) : t === 'Lazio' ? shot(t, 130) : shot(t)))),
    ]
    const { notes } = matchTeamNotes('over25', match, [match], lists, oldAliases(SA), new Date('2026-12-06T10:00:00.000Z'))
    expect(notes.map(noteLine)).toEqual(['Çelişki: Ev AS Roma · Kalesini gole kapattığı maç: 7/13 (%54)', 'Ev Roma · Maç başı şut: 14,4 (13 maç)', 'Dep Lazio · Maç başı şut: 10,0 (13 maç)'])
    // Dondurma aynı eşleşmeyi kullanır (matchListing)
    expect(matchListing(match, [match], lists, oldAliases(SA)).listed.map((l) => [l.side, l.list.type, l.row.team])).toEqual([
      ['home', 'cleanSheet', 'AS Roma'],
      ['away', 'cleanSheet', 'SS Lazio'],
      ['home', 'shots', 'Roma'],
      ['away', 'shots', 'Lazio'],
    ])
    const frozen = frozenTeamNotes('over25', match, [match], lists, oldAliases(SA), new Date('2026-12-06T22:00:00.000Z'))!
    expect(frozen.teamListsAtFreeze.find((l) => l.type === 'shots')).toEqual({ type: 'shots', pastedAt: AT, home: { played: 13, shots: 187 }, away: { played: 13, shots: 130 } })
  })
})
