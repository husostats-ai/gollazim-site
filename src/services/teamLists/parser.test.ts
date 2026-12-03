import { describe, expect, it } from 'vitest'
import { makeMatch } from '../analysis/testUtils'
import { CLEAN_SHEET_PL, OVER25_PL, PL_CSV_TEAMS, SHOTS_PL } from './__fixtures__/premierLeague'
import { matchListing, rowMatches } from './matching'
import { noteLine, teamNotes } from './notes'
import { cleanTeamName, parseTeamList } from './parser'
import { teamListId, type RateRow, type ShotsRow, type TeamList, type TeamListType } from './types'

const PL = 'England · Premier League'
const toList = (type: TeamListType, text: string, pastedAt = '2026-12-03T08:00:00.000Z'): TeamList => {
  const { rows, skipped } = parseTeamList(text, type)
  return { id: teamListId(type, PL, pastedAt), type, league: PL, source: 'FootyStats', pastedAt, skipped, rows } as TeamList
}
/**
 * Sohbet kopyasından düz tablo kopyası: sütunlar sekmeli, bağlantı yok. Ad iki kez geçiyorsa bağlantılı
 * ikincisi düşer; tek ad bağlantıysa yerine etiketi ("Ad LogoAd") kalır.
 */
const plainTabs = (text: string) =>
  text
    .split('\n')
    .map((l) => l.replace(/([^\d\s])\s{4}\[[^\]]*\]\([^)]*\)/, '$1').replace(/\[([^\]]*)\]\([^)]*\)/, '$1').replace(/ {2,}/g, '\t'))
    .join('\n')
/** Tek boşluklu kopya (sütun ayırıcıları kaybolmuş) */
const singleSpaces = (text: string) => text.replace(/[ \t]+/g, ' ')

describe('örnek 1: kalesini gole kapattığı maç (Premier Lig, sohbet kopyası)', () => {
  const parsed = parseTeamList(CLEAN_SHEET_PL, 'cleanSheet')
  const rows = parsed.rows as RateRow[]

  it('20 satır, başlık geçildi, atlanan yok', () => {
    expect(rows).toHaveLength(20)
    expect(parsed.headerLine).toBe(1)
    expect(parsed.skipped).toEqual([])
  })

  it('O, sayı ve yüzde; bağlantı ve ad tekrarı temizlendi; ev/dep yüzdeleri saklanmadı', () => {
    expect(rows[0]).toEqual({ team: 'Brighton & Hove Albion FC', played: 13, hits: 8, percent: 62 })
    expect(rows[2]).toEqual({ team: 'Tottenham Hotspur FC', played: 12, hits: 6, percent: 50 })
    expect(rows[19]).toEqual({ team: 'Ipswich Town FC', played: 13, hits: 0, percent: 0 })
    for (const r of rows) expect(r.team).not.toMatch(/\[|\]|http|footystats/)
  })
})

describe('örnek 2: 2.5 ÜST (başlık boşlukla başlıyor)', () => {
  it('20 satır; sayılar doğru', () => {
    const parsed = parseTeamList(OVER25_PL, 'over25')
    expect(parsed.rows).toHaveLength(20)
    expect(parsed.skipped).toEqual([])
    expect(parsed.headerLine).toBe(1)
    expect(parsed.rows[0]).toEqual({ team: 'Crystal Palace FC', played: 13, hits: 9, percent: 69 })
    expect(parsed.rows[16]).toEqual({ team: 'Fulham FC', played: 12, hits: 4, percent: 33 })
  })
})

describe('örnek 3: şut (Takımlar sekmesi, "Oyuncu" başlığı, Logo tekrarı)', () => {
  const parsed = parseTeamList(SHOTS_PL, 'shots')
  const rows = parsed.rows as ShotsRow[]

  it('20 satır; "Ad LogoAd" temizlendi; ev/dep saklanmadı (Ev + Dep = Şutlar denetlendi)', () => {
    expect(rows).toHaveLength(20)
    expect(parsed.skipped).toEqual([])
    expect(rows[0]).toEqual({ team: 'Brighton & Hove Albion', played: 13, shots: 171, goals: 26 })
    expect(rows[6]).toEqual({ team: 'Tottenham Hotspur', played: 12, shots: 128, goals: 14 })
    for (const r of rows) expect(r.team).not.toMatch(/Logo|\[|http/)
  })

  it('başlıktaki "Oyuncu" sözcüğüne bakılmaz: tür yapıştırırken seçilir', () => {
    expect(parseTeamList(SHOTS_PL.replace('Oyuncu', 'Takım'), 'shots').rows).toEqual(rows)
  })
})

describe('düz tablo kopyası ve tek boşluklu kopya aynı sonucu verir', () => {
  for (const [type, text] of [['cleanSheet', CLEAN_SHEET_PL], ['over25', OVER25_PL], ['shots', SHOTS_PL]] as const) {
    it(type, () => {
      const expected = parseTeamList(text, type).rows
      const tabs = plainTabs(text)
      expect(tabs).not.toContain('](')
      expect(parseTeamList(tabs, type).rows).toEqual(expected)
      const single = parseTeamList(singleSpaces(text), type)
      expect(single.rows).toEqual(expected)
      expect(single.skipped).toEqual([])
    })
  }

  it('başlıksız kopya da okunur', () => {
    const noHeader = CLEAN_SHEET_PL.split('\n').slice(1).join('\n')
    const parsed = parseTeamList(noHeader, 'cleanSheet')
    expect(parsed.headerLine).toBeNull()
    expect(parsed.rows).toHaveLength(20)
  })
})

describe('eşleşme: FC/AFC farkı mevcut normalizasyonla tolere edilir', () => {
  for (const [type, text] of [['cleanSheet', CLEAN_SHEET_PL], ['over25', OVER25_PL], ['shots', SHOTS_PL]] as const) {
    it(`${type}: 20 satırın 20'si verideki 20 takıma birebir bağlanır`, () => {
      const matched = rowMatches(toList(type, text), PL_CSV_TEAMS, [])
      expect(matched.filter((m) => m.csvTeam === null)).toEqual([])
      expect(new Set(matched.map((m) => m.csvTeam)).size).toBe(20)
    })
  }

  it('örnek eşleşmeler', () => {
    const byTeam = Object.fromEntries(rowMatches(toList('cleanSheet', CLEAN_SHEET_PL), PL_CSV_TEAMS, []).map((m) => [m.team, m.csvTeam]))
    expect(byTeam['Hull City AFC']).toBe('Hull City')
    expect(byTeam['AFC Bournemouth']).toBe('AFC Bournemouth')
    expect(byTeam['Brighton & Hove Albion FC']).toBe('Brighton & Hove Albion')
  })
})

describe('bozuk satırlar atlanır ve raporlanır', () => {
  const broken = [
    '#    Takım    O    Gol yememeden    GYM%',
    '1    Arsenal FC    13    7    54%',
    '2    Chelsea FC    13    15    54%', // sayı > O
    '3    Fulham FC    12    3    40%', // yüzde tutmuyor
    '4    Everton FC    13    4', // yüzde eksik
    '5    Leeds United FC    13    yok    31%', // sayılar arasında metin
    '6    Arsenal    13    7    54%', // aynı takım (FC farkı)
    '7    13    4    31%', // ad yok
    'Ara başlık',
    '8    Liverpool FC    13    5    38%    43%    33%',
  ].join('\n')

  it('satır numarası, ham metin ve neden', () => {
    const parsed = parseTeamList(broken, 'cleanSheet')
    expect(parsed.rows.map((r) => r.team)).toEqual(['Arsenal FC', 'Liverpool FC'])
    expect(parsed.skipped.map((s) => [s.line, s.message])).toEqual([
      [3, 'sayı geçersiz: 15 / 13'],
      [4, 'yüzde tutmuyor: 3/12 ≠ %40'],
      [5, 'O, sayı ve yüzde sütunları eksik'],
      [6, 'sayı sütunları arasında metin var'],
      [7, 'aynı takım ikinci kez'],
      [8, 'takım adı yok'],
      [9, 'sayı sütunu yok'],
    ])
    expect(parsed.skipped[0].text).toBe('2    Chelsea FC    13    15    54%')
  })

  it('yanlış tür seçilirse satırlar atlanır (uydurulmaz)', () => {
    const shotsAsRate = parseTeamList(SHOTS_PL, 'cleanSheet')
    expect(shotsAsRate.rows).toEqual([])
    expect(shotsAsRate.skipped).toHaveLength(20)
    const rateAsShots = parseTeamList(CLEAN_SHEET_PL, 'shots')
    expect(rateAsShots.rows).toEqual([])
    expect(rateAsShots.skipped[0].message).toBe('yüzde sütunu var; tür yanlış seçilmiş olabilir')
  })

  it('şut: Ev + Deplasman ≠ Şutlar ise satır atlanır', () => {
    const parsed = parseTeamList('1    Arsenal    13    124    20    67    50', 'shots')
    expect(parsed.skipped[0].message).toBe('Ev + Deplasman (67 + 50) Şutlar (124) ile tutmuyor')
  })

  it('boş metin', () => {
    expect(parseTeamList('  \n\n', 'over25')).toEqual({ rows: [], skipped: [], headerLine: null })
  })
})

describe('takım adı temizliği', () => {
  it('bağlantı, Logo tekrarı', () => {
    expect(cleanTeamName('[Arsenal LogoArsenal](https://footystats.org/clubs/arsenal-fc-59)')).toBe('Arsenal')
    expect(cleanTeamName('Arsenal Logo Arsenal')).toBe('Arsenal')
    expect(cleanTeamName('Arsenal Logo')).toBe('Arsenal')
    expect(cleanTeamName('AFC Bournemouth LogoAFC Bournemouth')).toBe('AFC Bournemouth')
    expect(cleanTeamName('  Hull City   AFC ')).toBe('Hull City AFC')
  })
})

describe('uçtan uca: örnek listelerle kart notları (Arsenal – Chelsea, 2.5 ÜST kartı)', () => {
  it('kalesini kapatma çelişkisi, 2.5 ÜST aynı yönde, şut', () => {
    const match = makeMatch({}, { date: '2026-12-06', time: '17:00', league: PL, home: 'Arsenal', away: 'Chelsea' })
    const lists = [toList('cleanSheet', CLEAN_SHEET_PL), toList('over25', OVER25_PL), toList('shots', SHOTS_PL)]
    const notes = teamNotes('over25', matchListing(match, [match], lists, []), new Date('2026-12-06T10:00:00.000Z'))
    expect(notes.map(noteLine)).toEqual([
      'Çelişki: Ev Arsenal FC · Kalesini gole kapattığı maç: 7/13 (%54)',
      'Aynı yönde: Dep Chelsea FC · 2.5 ÜST biten maç: 9/13 (%69)',
      'Ev Arsenal · Maç başı şut: 9,5 (13 maç)',
      'Dep Chelsea · Maç başı şut: 10,2 (13 maç)',
    ])
  })

  it('Fulham (O = 12, 2.5 ÜST %33) – Tottenham (kalesini kapatma 6/12): iki çelişki', () => {
    const match = makeMatch({}, { date: '2026-12-06', time: '17:00', league: PL, home: 'Fulham', away: 'Tottenham Hotspur' })
    const lists = [toList('cleanSheet', CLEAN_SHEET_PL), toList('over25', OVER25_PL)]
    const notes = teamNotes('over25btts', matchListing(match, [match], lists, []), new Date('2026-12-06T10:00:00.000Z'))
    expect(notes.map(noteLine)).toEqual([
      'Çelişki: Dep Tottenham Hotspur FC · Kalesini gole kapattığı maç: 6/12 (%50)',
      'Çelişki: Ev Fulham FC · 2.5 ALT biten maç: 8/12 (%67)',
      'Çelişki: Dep Tottenham Hotspur FC · 2.5 ALT biten maç: 9/12 (%75)',
    ])
  })
})
