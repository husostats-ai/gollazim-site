import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { BackupFile, LeagueTable, LeagueTableRow, LeagueTableSnapshot, Match, TeamAlias } from '../../types'
import { collectAiMatches } from '../ai/collect'
import { buildPrompts } from '../ai/prompt'
import { analyzeDay } from '../analysis/engine'
import { makeMatch } from '../analysis/testUtils'
import { assembleBackup, isBackupFile } from '../data/backupFormat'
import { ageGroup, aliasId, findStanding, matchTeams, normalizeAliases, normalizeLeagueTables, normalizeTeam, NOT_IN_TABLE } from './matching'
import { RENAMED_TABLE_TEAMS, renamedTableTeam } from './renamedTeams'
import { fitsAverage, checkRow, NO_PPG_WARNING, parseLeagueTable, TABLE_REJECTED } from './parser'
import { CHAMPIONSHIP_CELL_PER_LINE } from './__fixtures__/championshipCellPerLine'
import { DEVELOPMENT_LEAGUE_CELL_PER_LINE } from './__fixtures__/developmentLeagueCellPerLine'
import { SCOTLAND_PREMIERSHIP_SPLIT } from './__fixtures__/scotlandPremiership'
import { teamCountCheck, teamCountWarning } from './expectedTeams'
import { FORM_BLOCK_TEXT, matchForms, matchStandings, playedHint, ppgDiffers, roundConsistent, STANDING_BLOCK_TEXT, standingInfo, tableAgeText } from './standing'
import { nextSnapshot, normalizeSnapshots, sameRows, seedSnapshots, snapshotAt, snapshotId } from './history'
import { buildMemberPayload } from '../member/payload'
import { memberInput } from '../member/__fixtures__/rawData'

// FootyStats lig tablosu kopyasının küçültülmüş, uydurma takımlı örneği: başlıkta adı
// olmayan sütunlar, her takım için üç satır (takım satırı, "Last 5", PPG ile başlayan değerler).
const line = (rank: number, team: string, mp: number, w: number, d: number, l: number, gf: number, ga: number, gd: string, pts: number) =>
  [rank, `${team} Stats`, team, mp, w, d, l, gf, ga, gd, pts, ''].join('\t')
const SAMPLE = [
  ['', 'Team', 'MP', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts', 'Last 5', 'PPG', 'CS', 'BTTS', 'xGF', '', '', '1.5+', '2.5+', 'AVG'].join('\t'),
  line(1, 'Kuzey Yıldızı FC', 5, 5, 0, 0, 13, 5, '+8', 15),
  'WWWWW',
  ['3.00', '40%', '60%', '1.62', '3.00', '10.40', '60%', '60%', '3.60'].join('\t'),
  line(2, 'Güney Spor AFC', 5, 3, 1, 1, 9, 9, '0', 10),
  'WLDWW',
  ['2.00', '60%', '40%', '2.04', '4.60', '10.00', '100%', '80%', '3.60'].join('\t'),
  line(3, 'Doğu & Batı Birliği FC', 6, 1, 2, 3, 4, 9, '-5', 5),
  'LDDWL',
  ['0.83', '20%', '40%', '1.61', '4.40', '8.00', '40%', '40%', '2.17'].join('\t'),
].join('\n')

describe('parseLeagueTable', () => {
  it('tablonun tüm sütunları okunur: sıra, takım, MP, W, D, L, GF, GA, GD, Pts, Last 5, PPG, CS, BTTS, xGF, kart, korner, 1.5+, 2.5+, AVG', () => {
    const { rows, errors, warnings } = parseLeagueTable(SAMPLE)
    expect(errors).toEqual([])
    expect(warnings).toEqual([])
    expect(rows).toEqual([
      { rank: 1, team: 'Kuzey Yıldızı FC', played: 5, won: 5, drawn: 0, lost: 0, goalsFor: 13, goalsAgainst: 5, goalDiff: 8, points: 15, ppg: 3, last5: 'WWWWW', cs: 40, btts: 60, xgf: 1.62, cards: 3, corners: 10.4, over15: 60, over25: 60, avgGoals: 3.6 },
      { rank: 2, team: 'Güney Spor AFC', played: 5, won: 3, drawn: 1, lost: 1, goalsFor: 9, goalsAgainst: 9, goalDiff: 0, points: 10, ppg: 2, last5: 'WLDWW', cs: 60, btts: 40, xgf: 2.04, cards: 4.6, corners: 10, over15: 100, over25: 80, avgGoals: 3.6 },
      { rank: 3, team: 'Doğu & Batı Birliği FC', played: 6, won: 1, drawn: 2, lost: 3, goalsFor: 4, goalsAgainst: 9, goalDiff: -5, points: 5, ppg: 0.83, last5: 'LDDWL', cs: 20, btts: 40, xgf: 1.61, cards: 4.4, corners: 8, over15: 40, over25: 40, avgGoals: 2.17 },
    ])
  })

  const EXTRA_KEYS = ['cs', 'btts', 'xgf', 'cards', 'corners', 'over15', 'over25', 'avgGoals'] as const
  const withValues = (values: string[], last5 = 'WWWWW') => parseLeagueTable([line(1, 'A FC', 5, 5, 0, 0, 13, 5, '+8', 15), last5, values.join('\t')].join('\n'))

  it('değer satırı tam 9 alan değilse ek alanlar boş kalır; satır, PPG ve Last 5 yine kaydedilir', () => {
    for (const values of [
      ['3.00', '40%', '60%', '1.62', '3.00', '10.40', '60%', '60%'],
      ['3.00', '40%', '60%', '1.62', '3.00', '10.40', '60%', '60%', '3.60', '1'],
      ['3.00', '40%', '60%', '1.62', '3.00', '10.40', '60', '60%', '3.60'],
      ['3.00', '40%', '160%', '1.62', '3.00', '10.40', '60%', '60%', '3.60'],
    ]) {
      const { rows, errors, warnings } = withValues(values)
      expect(errors).toEqual([])
      expect(rows[0]).toMatchObject({ team: 'A FC', ppg: 3, last5: 'WWWWW', goalDiff: 8 })
      for (const key of EXTRA_KEYS) expect(rows[0], key).not.toHaveProperty(key)
      expect(warnings.map((w) => [w.line, w.message])).toEqual([[3, 'A FC: Değer satırı beklenen 9 sütun (PPG, CS, BTTS, xGF, kart, korner, 1.5+, 2.5+, AVG) biçiminde değil; ek alanlar boş bırakıldı.']])
    }
  })

  it('AVG, (GF+GA)/MP ile tutmuyorsa satır kaydedilir, ek alanlar boş kalır ve uyarı verilir', () => {
    const { rows, errors, warnings } = withValues(['3.00', '40%', '60%', '1.62', '3.00', '10.40', '60%', '60%', '4.20'])
    expect(errors).toEqual([])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ team: 'A FC', ppg: 3, last5: 'WWWWW' })
    for (const key of EXTRA_KEYS) expect(rows[0]).not.toHaveProperty(key)
    expect(warnings.map((w) => w.message)).toEqual(['A FC: AVG (4.2) (GF+GA)/MP ile tutmuyor; ek alanlar boş bırakıldı.'])
    // Yuvarlama payı: 13/6 = 2,1667 tabloda 2.17 yazar
    expect(fitsAverage(2.17, { played: 6, goalsFor: 4, goalsAgainst: 9 })).toBe(true)
    expect(fitsAverage(2.18, { played: 6, goalsFor: 4, goalsAgainst: 9 })).toBe(false)
  })

  it('Last 5 beşten kısa olabilir; hiç maç oynanmamışsa AVG sağlaması aranmaz', () => {
    expect(withValues(['3.00', '40%', '60%', '1.62', '3.00', '10.40', '60%', '60%', '3.60'], 'wd').rows[0]).toMatchObject({ last5: 'WD', avgGoals: 3.6 })
    const text = [line(1, 'A FC', 0, 0, 0, 0, 0, 0, '0', 0), ['0.00', '0%', '0%', '0.00', '0.00', '0.00', '0%', '0%', '0.00'].join('\t')].join('\n')
    const { rows, warnings } = parseLeagueTable(text)
    expect(warnings).toEqual([])
    expect(rows[0]).toMatchObject({ played: 0, cs: 0, avgGoals: 0 })
    expect(rows[0]).not.toHaveProperty('last5')
  })

  it('değer satırı olmayan düz kopyada uyarı çıkmaz', () => {
    expect(parseLeagueTable([line(1, 'A FC', 2, 2, 0, 0, 4, 0, '+4', 6), 'WW', '3.00'].join('\n')).warnings).toEqual([])
  })

  it('takım adı "Stats" ile bitmeyen sütundan alınır; başlık, "Last 5" ve değer satırları yok sayılır', () => {
    const { rows } = parseLeagueTable(SAMPLE)
    expect(rows.every((r) => !r.team.endsWith('Stats'))).toBe(true)
    expect(rows).toHaveLength(3)
  })

  it('Windows satır sonu, tipografik eksi ve virgüllü PPG okunur', () => {
    const text = [line(1, 'A FC', 2, 0, 1, 1, 1, 3, '−2', 1), 'DL', '0,50\t0%'].join('\r\n')
    expect(parseLeagueTable(text).rows[0]).toMatchObject({ team: 'A FC', points: 1, ppg: 0.5 })
  })

  it('PPG satırı yoksa PPG boş kalır; sonraki takımın değeri alınmaz, hesaplanıp yerine de konmaz', () => {
    const text = [line(1, 'A FC', 2, 2, 0, 0, 4, 0, '+4', 6), line(2, 'B FC', 2, 0, 0, 2, 0, 4, '-4', 0), 'LL', '0.00'].join('\n')
    const { rows } = parseLeagueTable(text)
    expect(rows.map((r) => r.ppg)).toEqual([null, 0])
  })

  it('"Stats" sütunu olmayan düz kopya da okunur', () => {
    const text = ['1', 'A FC', '3', '1', '1', '1', '4', '4', '0', '4'].join('\t')
    expect(parseLeagueTable(text).rows[0]).toMatchObject({ rank: 1, team: 'A FC', played: 3, points: 4, ppg: null })
  })

  it('"Last 5" beş satıra bölünmüş kopya: harfler birleşir, PPG ve ek sütunlar harflerden sonraki satırdan okunur', () => {
    const { rows, errors, warnings } = parseLeagueTable(SCOTLAND_PREMIERSHIP_SPLIT)
    expect(errors).toEqual([])
    expect(warnings).toEqual([])
    const values = (r: (typeof rows)[number]) => [r.rank, r.team, r.played, r.points, r.ppg, r.last5, r.cs, r.btts, r.xgf, r.cards, r.corners, r.over15, r.over25, r.avgGoals]
    expect(rows.map(values)).toEqual([
      [1, 'Glenorrin FC', 9, 22, 2.44, 'WWWWL', 67, 33, 2.5, 4.88, 9.83, 78, 67, 3.11],
      [2, 'Strathmuir FC', 9, 18, 2, 'LWWLL', 33, 44, 2.11, 4.45, 9.28, 78, 56, 2.78],
      [3, 'Heart of Corrievale FC', 9, 16, 1.78, 'DWWWD', 33, 56, 1.22, 4.16, 12.34, 78, 11, 1.89],
      [4, 'Invermoor FC', 9, 16, 1.78, 'DWLWW', 0, 78, 2.39, 3.41, 8.64, 100, 89, 4.11],
      [5, 'Saint Fergan FC', 9, 13, 1.44, 'WDLWL', 22, 56, 1.67, 3.17, 12.04, 78, 67, 2.67],
      [6, 'Invermoor United FC', 9, 13, 1.44, 'DLDLW', 22, 56, 1.12, 4.24, 11.53, 78, 56, 2.67],
      [7, 'Saint Aldric FC', 9, 10, 1.11, 'LLDWD', 22, 78, 1.63, 2.39, 10.31, 78, 56, 3.11],
      [8, 'Lochbrae FC', 9, 9, 1, 'LLWDW', 0, 78, 2.07, 3.46, 9.13, 89, 67, 3.67],
      [9, 'Carsewell FC', 9, 9, 1, 'DLLLW', 22, 56, 1.1, 2.88, 10, 78, 44, 3.22],
      [10, 'Benholm FC', 9, 9, 1, 'WDDDL', 0, 89, 1.68, 4.69, 11.62, 100, 78, 3.56],
      [11, 'Dunfarrow FC', 9, 8, 0.89, 'DLLLW', 0, 67, 1.14, 2.06, 9.69, 78, 56, 2.67],
      [12, 'Kilbrannoch FC', 9, 5, 0.56, 'DWDLL', 11, 44, 0.87, 2.38, 11.39, 89, 67, 3.22],
    ])
    expect(rows.map((r) => [r.won, r.drawn, r.lost, r.goalsFor, r.goalsAgainst, r.goalDiff])[0]).toEqual([7, 1, 1, 20, 8, 12])
  })

  describe('bölünmüş "Last 5" sınır durumları', () => {
    const VALUES = ['2.63', '50%', '25%', '1.91', '2.75', '9.40', '75%', '38%', '2.50'].join('\t')
    const team = line(1, 'A FC', 8, 7, 0, 1, 16, 4, '+12', 21)
    const next = line(2, 'B FC', 8, 0, 0, 8, 0, 9, '-9', 0)
    const NEXT_VALUES = ['0.00', '0%', '0%', '0.10', '1.00', '5.00', '50%', '13%', '1.13'].join('\t')

    it('beşten az harf (sezon başı): okunan harfler ve değer satırı kaydedilir', () => {
      const { rows, warnings } = parseLeagueTable([team, 'W', 'D', 'L', VALUES].join('\n'))
      expect(warnings).toEqual([])
      expect(rows[0]).toMatchObject({ last5: 'WDL', ppg: 2.63, cs: 50, avgGoals: 2.5 })
    })

    it('harfler arasındaki ve sonrasındaki boş satır (ya da boş hücre) atlanır', () => {
      for (const text of [[team, 'W', '', 'W', 'L', 'D', 'W', VALUES], [team, 'W', 'W', 'L', 'D', 'W', '\t', VALUES]]) {
        const { rows, warnings } = parseLeagueTable(text.join('\n'))
        expect(warnings).toEqual([])
        expect(rows[0]).toMatchObject({ last5: 'WWLDW', ppg: 2.63, cs: 50 })
      }
    })

    it('beşten fazla harf varsa Last 5 boş kalır ve uyarı verilir; PPG yine okunur', () => {
      const { rows, warnings } = parseLeagueTable([team, 'W', 'W', 'W', 'L', 'W', 'D', VALUES].join('\n'))
      expect(rows[0]).not.toHaveProperty('last5')
      expect(rows[0]).toMatchObject({ ppg: 2.63, cs: 50 })
      expect(warnings.map((w) => [w.line, w.message])).toEqual([[2, 'A FC: Last 5 için 6 sonuç harfi var; Last 5 boş bırakıldı.']])
    })

    it('harflerden sonraki değer satırı bozuksa satır kaydedilir, PPG okunur, ek alanlar boş kalır ve uyarı verilir', () => {
      const { rows, errors, warnings } = parseLeagueTable([team, 'W', 'W', 'W', 'L', 'W', '2.63\t50%\t38%'].join('\n'))
      expect(errors).toEqual([])
      expect(rows[0]).toMatchObject({ last5: 'WWWLW', ppg: 2.63 })
      expect(rows[0]).not.toHaveProperty('cs')
      expect(warnings.map((w) => w.line)).toEqual([7])
    })

    it('harflerden hemen sonra sonraki takım geliyorsa PPG boş kalır; komşu takımın değeri alınmaz', () => {
      const { rows } = parseLeagueTable([team, 'W', 'W', 'L', next, 'L', 'L', 'L', 'L', 'L', NEXT_VALUES].join('\n'))
      expect(rows[0]).toMatchObject({ last5: 'WWL', ppg: null })
      expect(rows[0]).not.toHaveProperty('cs')
      expect(rows[1]).toMatchObject({ last5: 'LLLLL', ppg: 0, cs: 0 })
    })

    it('son takımdan sonra en fazla 7 satıra bakılır; daha aşağıdaki metin değer satırı sayılmaz', () => {
      const { rows } = parseLeagueTable([team, 'W', 'W', 'W', 'L', 'W', '', '', VALUES].join('\n'))
      expect(rows[0]).toMatchObject({ last5: 'WWWLW', ppg: null })
      expect(rows[0]).not.toHaveProperty('cs')
    })

    it('tek harf ve hemen ardından değer satırı eski yoldan okunur', () => {
      const { rows, warnings } = parseLeagueTable([team, 'W', VALUES].join('\n'))
      expect(warnings).toEqual([])
      expect(rows[0]).toMatchObject({ last5: 'W', ppg: 2.63, cs: 50 })
    })
  })

  it('hiçbir satırda PPG okunamadıysa tablonun bütünü için uyarı verilir; PPG okunan tabloda verilmez', () => {
    const noPpg = parseLeagueTable([line(1, 'A FC', 3, 1, 1, 1, 4, 4, '0', 4), line(2, 'B FC', 3, 0, 1, 2, 1, 5, '-4', 1)].join('\n'))
    expect(noPpg.rows.map((r) => r.ppg)).toEqual([null, null])
    expect(noPpg.warnings).toEqual([{ line: 0, text: '', message: 'PPG okunamadı: bu tablo için form satırları doğrulanamaz. Tabloyu PPG sütunuyla birlikte kopyala.' }])
    expect(noPpg.warnings[0].message).toBe(NO_PPG_WARNING)
    expect(parseLeagueTable(SAMPLE).warnings).toEqual([])
    expect(parseLeagueTable(SCOTLAND_PREMIERSHIP_SPLIT).warnings).toEqual([])
    // Bir satırda bile PPG varsa uyarı yoktur (sağlamadan geçmeyen ya da boş metin de uyarı üretmez).
    expect(parseLeagueTable([line(1, 'A FC', 2, 2, 0, 0, 4, 0, '+4', 6), line(2, 'B FC', 2, 0, 0, 2, 0, 4, '-4', 0), 'LL', '0.00'].join('\n')).warnings).toEqual([])
    expect(parseLeagueTable('').warnings).toEqual([])
  })
})

describe('sağlama kuralları', () => {
  const ok = { rank: 1, team: 'A', played: 5, won: 3, drawn: 1, lost: 1, goalsFor: 9, goalsAgainst: 7, points: 10, ppg: 2 }

  it('W+D+L=MP, 3W+D=Pts, GF−GA=GD', () => {
    expect(checkRow(ok, 2)).toEqual([])
    expect(checkRow({ ...ok, played: 6 }, 2)).toEqual(["W+D+L (3+1+1) MP'ye (6) eşit değil"])
    expect(checkRow({ ...ok, points: 11 }, 2)).toEqual(["3W+D (10) Pts'ye (11) eşit değil"])
    expect(checkRow(ok, 3)).toEqual(["GF−GA (2) GD'ye (3) eşit değil"])
    expect(checkRow({ ...ok, played: 6, points: 9 }, 1)).toHaveLength(3)
  })

  it('tek bir satır bile tutmazsa tablo bütünüyle reddedilir; her hatanın satır numarası ve nedeni bildirilir', () => {
    const text = [
      line(1, 'İyi FC', 5, 5, 0, 0, 13, 5, '+8', 15),
      'WWWWW',
      '3.00',
      line(2, 'Yanlış Puan FC', 5, 3, 1, 1, 9, 9, '0', 12),
      'WLDWW',
      '2.00',
      line(3, 'Yanlış Maç FC', 7, 1, 2, 3, 4, 9, '-5', 5),
      line(4, 'Yanlış Averaj FC', 5, 1, 1, 3, 6, 10, '-5', 4),
      line(5, 'Eksik FC', 5, 1, 1, 3, 6, 10, '-4', '' as unknown as number),
    ].join('\n')
    const { rows, errors } = parseLeagueTable(text)
    expect(rows).toEqual([])
    expect(errors.map((e) => [e.line, e.message])).toEqual([
      [4, `Sağlama tutmadı: 3W+D (10) Pts'ye (12) eşit değil. ${TABLE_REJECTED}`],
      [7, "Sağlama tutmadı: W+D+L (1+2+3) MP'ye (7) eşit değil."],
      [8, 'Sağlama tutmadı: GF−GA (-4) GD\'ye (-5) eşit değil.'],
      [9, 'MP, W, D, L, GF, GA, GD, Pts sütunlarından biri okunamadı.'],
    ])
    expect(errors[0].text).toContain('Yanlış Puan FC')
  })

  it('aynı takım iki kez gelirse tablo reddedilir', () => {
    const text = [line(1, 'A FC', 1, 1, 0, 0, 1, 0, '+1', 3), line(2, 'A FC', 1, 0, 0, 1, 0, 1, '-1', 0)].join('\n')
    const { rows, errors } = parseLeagueTable(text)
    expect(rows).toEqual([])
    expect(errors.map((e) => [e.line, e.message])).toEqual([[2, `“A FC” tabloda birden fazla kez geçiyor. ${TABLE_REJECTED}`]])
  })

  it('tablo olmayan metin: satır da hata da çıkmaz', () => {
    expect(parseLeagueTable('Merhaba\n\nbu bir tablo değil')).toEqual({ rows: [], errors: [], warnings: [] })
    expect(parseLeagueTable('')).toEqual({ rows: [], errors: [], warnings: [] })
  })
})

const LEAGUE = 'Testland · Deneme Ligi'
const rows = parseLeagueTable(SAMPLE).rows.map(({ team, rank, played, points, ppg }) => ({ team, rank, played, points, ppg }))
const table = (pastedAt = '2026-10-05T09:00:00.000Z'): LeagueTable => ({ id: LEAGUE, league: LEAGUE, pastedAt, rows })
const alias = (csvTeam: string, tableTeam: string): TeamAlias => ({ id: aliasId(LEAGUE, csvTeam), league: LEAGUE, csvTeam, tableTeam })

describe('takım adı eşleştirme', () => {
  it('normalize: küçük harf, aksan, "&", FC / AFC ve yaş grubu ekleri', () => {
    expect(normalizeTeam('Kuzey Yıldızı FC')).toBe('kuzey yildizi')
    expect(normalizeTeam('Kuzey Yıldızı U21')).toBe('kuzey yildizi')
    expect(normalizeTeam('AFC Güney Spor')).toBe('guney spor')
    expect(normalizeTeam('Doğu & Batı Birliği FC')).toBe('dogu and bati birligi')
    expect(normalizeTeam('Doğu and Batı Birliği Under 21')).toBe('dogu and bati birligi')
    expect(normalizeTeam('FC')).toBe('')
  })

  it('normalize: kesme işareti adı bölmez ("M\'gladbach" = "Mgladbach")', () => {
    expect(normalizeTeam("Borussia M'gladbach")).toBe('borussia mgladbach')
    expect(normalizeTeam('Borussia Mgladbach')).toBe('borussia mgladbach')
    expect(normalizeTeam('Borussia M’gladbach')).toBe('borussia mgladbach')
    expect(normalizeTeam("Newell's Old Boys")).toBe(normalizeTeam('Newells Old Boys'))
  })

  const match = (csvTeams: string[], aliases: TeamAlias[] = []) => matchTeams(LEAGUE, csvTeams, rows, aliases).map((m) => [m.csvTeam, m.kind, m.row?.team ?? null, m.reason ?? null])

  it('yalnızca takım adı olan satırlarla da aynı sonucu verir (satır tipi genel)', () => {
    const csvTeams = ['güney spor afc', 'Kuzey Yıldızı', 'Doğu and Batı Birliği']
    const bare = rows.map((r, i) => ({ team: r.team, sira: i }))
    expect(matchTeams(LEAGUE, csvTeams, bare, []).map((m) => [m.csvTeam, m.kind, m.row?.team ?? null, m.row?.sira ?? null])).toEqual(
      matchTeams(LEAGUE, csvTeams, rows, []).map((m) => [m.csvTeam, m.kind, m.row?.team ?? null, m.row ? rows.indexOf(m.row) : null]),
    )
  })

  it('önce tam eşleşme, sonra normalize eşleşme', () => {
    expect(match(['güney spor afc', 'Kuzey Yıldızı', 'Doğu and Batı Birliği'])).toEqual([
      ['güney spor afc', 'exact', 'Güney Spor AFC', null],
      ['Kuzey Yıldızı', 'normalized', 'Kuzey Yıldızı FC', null],
      ['Doğu and Batı Birliği', 'normalized', 'Doğu & Batı Birliği FC', null],
    ])
  })

  it('yaş eki bir tarafta varsa kendiliğinden eşleşmez (her iki yönde)', () => {
    // CSV'de U21 var, tabloda yok
    for (const age of ['U17', 'U18', 'U19', 'U20', 'U21', 'U23', 'U-21', 'Under 21']) {
      expect(match([`Kuzey Yıldızı ${age}`]), age).toEqual([[`Kuzey Yıldızı ${age}`, 'none', null, 'age-mismatch']])
    }
    // Tabloda U21 var, CSV'de yok
    const youthTable = [{ team: 'Kuzey Yıldızı U21', rank: 1, played: 5, points: 15, ppg: 3 }]
    expect(matchTeams(LEAGUE, ['Kuzey Yıldızı FC'], youthTable, [])[0]).toMatchObject({ row: null, kind: 'none', reason: 'age-mismatch' })
    // Ekler farklı
    expect(matchTeams(LEAGUE, ['Kuzey Yıldızı U19'], youthTable, [])[0]).toMatchObject({ row: null, reason: 'age-mismatch' })
  })

  it('aynı yaş eki iki tarafta da varsa eşleşir; yazım farkı sorun olmaz', () => {
    const youthTable = [
      { team: 'Kuzey Yıldızı FC U21', rank: 1, played: 5, points: 15, ppg: 3 },
      { team: 'Güney Spor Under 21', rank: 2, played: 5, points: 10, ppg: 2 },
      { team: 'Kuzey Yıldızı FC', rank: 3, played: 5, points: 9, ppg: 1.8 },
    ]
    const result = matchTeams(LEAGUE, ['Kuzey Yıldızı U21', 'AFC Güney Spor U-21', 'Kuzey Yıldızı'], youthTable, [])
    expect(result.map((m) => [m.kind, m.row?.team])).toEqual([
      ['normalized', 'Kuzey Yıldızı FC U21'],
      ['normalized', 'Güney Spor Under 21'],
      ['normalized', 'Kuzey Yıldızı FC'],
    ])
    expect(ageGroup('Güney Spor Under 21')).toBe('u21')
    expect(ageGroup('Kuzey Yıldızı U-21')).toBe('u21')
    expect(ageGroup('Kuzey Yıldızı FC')).toBeNull()
    expect(ageGroup('Union 1921')).toBeNull()
  })

  it('yaş eki farklı olsa da kullanıcı elle seçebilir ve tam ad eşleşmesi çalışır', () => {
    expect(match(['Kuzey Yıldızı U21'], [alias('Kuzey Yıldızı U21', 'Kuzey Yıldızı FC')])).toEqual([['Kuzey Yıldızı U21', 'alias', 'Kuzey Yıldızı FC', null]])
    const youthTable = [{ team: 'Kuzey Yıldızı U21', rank: 1, played: 5, points: 15, ppg: 3 }]
    expect(matchTeams(LEAGUE, ['kuzey yıldızı u21'], youthTable, [])[0]).toMatchObject({ kind: 'exact' })
  })

  it('benzer ad yoksa eşleştirilmez (kısaltma tahmin edilmez)', () => {
    expect(match(['KY U21', 'Bambaşka Takım'])).toEqual([
      ['KY U21', 'none', null, 'no-candidate'],
      ['Bambaşka Takım', 'none', null, 'no-candidate'],
    ])
  })

  it('belirsizse sessizce eşleştirilmez: iki CSV takımı aynı ada düşüyorsa ikisi de sorulur', () => {
    expect(match(['Kuzey Yıldızı', 'Kuzey Yıldızı SC'])).toEqual([
      ['Kuzey Yıldızı', 'none', null, 'ambiguous'],
      ['Kuzey Yıldızı SC', 'none', null, 'ambiguous'],
    ])
    // Tabloda aynı ada düşen iki takım varsa da
    const twins = [...rows, { team: 'Kuzey Yıldızı AFC', rank: 4, played: 5, points: 3, ppg: 0.6 }]
    expect(matchTeams(LEAGUE, ['Kuzey Yıldızı'], twins, [])[0]).toMatchObject({ kind: 'none', reason: 'ambiguous' })
    // A takım ile U21 aynı listede olunca birbirini engellemez: A takım eşleşir, U21 sorulur
    expect(match(['Kuzey Yıldızı', 'Kuzey Yıldızı U21'])).toEqual([
      ['Kuzey Yıldızı', 'normalized', 'Kuzey Yıldızı FC', null],
      ['Kuzey Yıldızı U21', 'none', null, 'age-mismatch'],
    ])
  })

  it('kullanıcının seçimi hatırlanır ve her şeyin önüne geçer', () => {
    expect(match(['KY U21', 'Kuzey Yıldızı U21'], [alias('KY U21', 'Kuzey Yıldızı FC'), alias('Kuzey Yıldızı U21', 'Güney Spor AFC')])).toEqual([
      ['KY U21', 'alias', 'Kuzey Yıldızı FC', null],
      ['Kuzey Yıldızı U21', 'alias', 'Güney Spor AFC', null],
    ])
  })

  it('"tabloda yok" seçimi normalize eşleşmeyi de kapatır; başka ligin seçimi karışmaz', () => {
    expect(match(['Kuzey Yıldızı'], [alias('Kuzey Yıldızı', NOT_IN_TABLE)])).toEqual([['Kuzey Yıldızı', 'none', null, 'declared-absent']])
    const other: TeamAlias = { id: aliasId('Başka Lig', 'KY U21'), league: 'Başka Lig', csvTeam: 'KY U21', tableTeam: 'Kuzey Yıldızı FC' }
    expect(match(['KY U21'], [other])).toEqual([['KY U21', 'none', null, 'no-candidate']])
  })

  it('seçilen takım yeni tabloda yoksa başka takıma düşülmez', () => {
    expect(match(['Kuzey Yıldızı U21'], [alias('Kuzey Yıldızı U21', 'Artık Olmayan FC')])).toEqual([['Kuzey Yıldızı U21', 'none', null, 'alias-missing']])
  })

  it('tablodaki adı değişen takım: yalnızca açık listedeki bugünkü adla, birebir eşleşir', () => {
    const row = (team: string, rank: number) => ({ team, rank, played: 5, points: 3, ppg: 0.6 })
    for (const [league, names] of Object.entries(RENAMED_TABLE_TEAMS))
      for (const [old, current] of Object.entries(names)) {
        const chosen: TeamAlias = { id: aliasId(league, current), league, csvTeam: current, tableTeam: old }
        const find = (teams: string[], lg = league) => matchTeams(lg, [current], teams.map(row), [{ ...chosen, league: lg }])[0]
        expect(find([current, 'Başka Takım']), old).toMatchObject({ kind: 'alias', row: { team: current } })
        // Eski görüntüde seçilen adın kendisi önce gelir
        expect(find([current, old]).row?.team).toBe(old)
        // Benzer ad ya da başka lig yetmez
        expect(find([`${current} B`])).toMatchObject({ row: null, reason: 'alias-missing' })
        expect(find([current], 'Başka Lig')).toMatchObject({ row: null, reason: 'alias-missing' })
      }
    expect(Object.values(RENAMED_TABLE_TEAMS).flatMap((names) => Object.values(names)).sort()).toEqual(['Boreham Wood', 'Hearts', 'Queens Park Rangers', 'St. Johnstone', 'St. Mirren', 'Sutton United', 'West Ham United'])
    expect(renamedTableTeam('England · Championship', 'constructor')).toBeUndefined()
  })

  it('findStanding: tablo, lig ya da güvenli eşleşme yoksa null', () => {
    expect(findStanding(LEAGUE, 'Kuzey Yıldızı', [], [table()], [])?.row).toMatchObject({ rank: 1, played: 5 })
    // Yaş eki farklı: kendiliğinden eşleşmez, kayıtlı seçim varsa eşleşir
    expect(findStanding(LEAGUE, 'Kuzey Yıldızı U21', [], [table()], [])).toBeNull()
    expect(findStanding(LEAGUE, 'Kuzey Yıldızı U21', [], [table()], [alias('Kuzey Yıldızı U21', 'Kuzey Yıldızı FC')])?.row.rank).toBe(1)
    expect(findStanding(LEAGUE, 'KY U21', [], [table()], [])).toBeNull()
    expect(findStanding(LEAGUE, 'KY U21', [], [table()], [alias('KY U21', 'Kuzey Yıldızı FC')])?.row.rank).toBe(1)
    expect(findStanding('Başka Lig', 'Kuzey Yıldızı', [], [table()], [])).toBeNull()
    expect(findStanding(undefined, 'Kuzey Yıldızı', [], [table()], [])).toBeNull()
    expect(findStanding(LEAGUE, 'Kuzey Yıldızı', [], [], [])).toBeNull()
    // Aynı ligde aynı ada düşen başka bir CSV takımı biliniyorsa eşleştirilmez
    expect(findStanding(LEAGUE, 'Kuzey Yıldızı', ['Kuzey Yıldızı SC'], [table()], [])).toBeNull()
  })
})

describe('kartta gösterim ve bayatlık', () => {
  const now = new Date('2026-10-07T09:00:00.000Z')
  const game = (home: string, away: string, league: string | undefined = LEAGUE): Match => makeMatch({ over25Pct: 90 }, { home, away, league })

  it('"Ligde N. sıra · M maç · tablo X gün önce"', () => {
    const standing = findStanding(LEAGUE, 'Kuzey Yıldızı', [], [table()], [])!
    expect(standingInfo(standing, now)).toEqual({ text: 'Ligde 1. sıra · 5 maç · tablo 2 gün önce', rank: 1, played: 5, ageDays: 2, stale: false })
    expect(tableAgeText(0)).toBe('tablo bugün')
    expect(standingInfo(findStanding(LEAGUE, 'Kuzey Yıldızı', [], [table(now.toISOString())], [])!, now).text).toBe('Ligde 1. sıra · 5 maç · tablo bugün')
  })

  it('7 günden eski tablo "güncel değil" sayılır; tam 7 gün sayılmaz', () => {
    const at = (days: number) => standingInfo(findStanding(LEAGUE, 'Kuzey Yıldızı', [], [table(new Date(now.getTime() - days * 86_400_000).toISOString())], [])!, now)
    expect(at(7)).toMatchObject({ ageDays: 7, stale: false })
    expect(at(8)).toMatchObject({ ageDays: 8, stale: true, text: 'Ligde 1. sıra · 5 maç · tablo 8 gün önce' })
  })

  it('ev ve deplasman ayrı ayrı; eşleşmeyen taraf boş kalır', () => {
    const match = game('Kuzey Yıldızı', 'Bilinmeyen U21')
    const standings = matchStandings(match, [match], [table()], [], now)
    expect(standings.home?.text).toBe('Ligde 1. sıra · 5 maç · tablo 2 gün önce')
    expect(standings.away).toBeNull()
    expect(playedHint(standings)).toBe('Lig tablosuna göre oynanan maç: ev sahibi 5 (tablo 2 gün önce).')
    const both = game('Kuzey Yıldızı', 'Doğu and Batı Birliği')
    expect(playedHint(matchStandings(both, [both], [table()], [], now))).toBe('Lig tablosuna göre oynanan maç: ev sahibi 5, deplasman 6 (tablo 2 gün önce).')
  })

  it('tablo yoksa hiçbir şey gösterilmez', () => {
    const match = game('Kuzey Yıldızı', 'Güney Spor')
    expect(matchStandings(match, [match], [], [], now)).toEqual({ home: null, away: null })
    expect(playedHint({ home: null, away: null })).toBeNull()
    const noLeague = game('Kuzey Yıldızı', 'Güney Spor', undefined)
    expect(matchStandings({ ...noLeague, league: undefined }, [noLeague], [table()], [], now)).toEqual({ home: null, away: null })
  })
})

describe('analiz tabloya bakmaz; prompt yalnızca withTableRows ile doğrulanmış satırı alır', () => {
  it('analiz fonksiyonu tablo almaz; tablo verilmeden kurulan prompt\'ta kartın sıra satırı ve tablo sayısı geçmez', () => {
    const match = makeMatch({ over25Pct: 90, bttsPct: 85 }, { home: 'Kuzey Yıldızı U21', away: 'Güney Spor U21', league: LEAGUE })
    const analysis = analyzeDay([match], defaultThresholds())
    expect(analyzeDay.length).toBeLessThanOrEqual(4)
    const [chunk] = buildPrompts(collectAiMatches(analysis), 'chatgpt', '6 Ekim 2026 Salı')
    expect(chunk.text).not.toMatch(/Ligde \d+\. sıra|lig tablosuna göre/i)
    expect(chunk.text).toContain('Lig tablosu: ev tablo verisi yok ; deplasman tablo verisi yok')
  })
})

describe('yedek ve geri yükleme', () => {
  const content = { uploads: [], matches: [], results: [], picks: [], thresholds: defaultThresholds() }

  it('tablolar ve takım eşleştirmeleri yedekten aynen geri gelir', () => {
    const saved = { leagueTables: [table()], teamAliases: [alias('KY U21', 'Kuzey Yıldızı FC'), alias('Yok U21', NOT_IN_TABLE)] }
    const file = JSON.parse(JSON.stringify(assembleBackup({ ...content, ...saved }, new Date('2026-10-06T00:00:00Z')))) as BackupFile
    expect(isBackupFile(file)).toBe(true)
    expect(normalizeLeagueTables(file.leagueTables)).toEqual(saved.leagueTables)
    expect(normalizeAliases(file.teamAliases)).toEqual(saved.teamAliases)
  })

  it('tablosu olmayan eski yedek geçerlidir; bozuk kayıtlar atılır', () => {
    const old = JSON.parse(JSON.stringify(assembleBackup(content, new Date('2026-10-06T00:00:00Z')))) as BackupFile
    expect(isBackupFile(old)).toBe(true)
    expect(normalizeLeagueTables(old.leagueTables)).toEqual([])
    expect(normalizeAliases(old.teamAliases)).toEqual([])
    expect(isBackupFile({ ...old, leagueTables: 'x' })).toBe(false)
    const dirty = [{ league: LEAGUE, pastedAt: '2026-10-05T09:00:00.000Z', rows: [rows[0], { team: 'Bozuk', rank: 'iki' }, null] }, { league: 5, rows: [] }, null]
    expect(normalizeLeagueTables(dirty)).toEqual([{ id: LEAGUE, league: LEAGUE, pastedAt: '2026-10-05T09:00:00.000Z', rows: [rows[0]] }])
    expect(normalizeAliases([{ league: LEAGUE, csvTeam: 'A', tableTeam: 7 }, alias('B', 'C')])).toEqual([alias('B', 'C')])
  })
})

const FULL_ROWS: LeagueTableRow[] = parseLeagueTable(SAMPLE).rows

describe('ek sütunların saklanması ve yedek', () => {
  const content = { uploads: [], matches: [], results: [], picks: [], thresholds: defaultThresholds() }
  const full: LeagueTable = { id: LEAGUE, league: LEAGUE, pastedAt: '2026-10-05T09:00:00.000Z', rows: FULL_ROWS }

  it('tüm sütunlar yedekten aynen geri gelir', () => {
    const snapshots = [nextSnapshot([], full)]
    const file = JSON.parse(JSON.stringify(assembleBackup({ ...content, leagueTables: [full], leagueTableSnapshots: snapshots }, new Date('2026-10-06T00:00:00Z')))) as BackupFile
    expect(isBackupFile(file)).toBe(true)
    expect(normalizeLeagueTables(file.leagueTables)).toEqual([full])
    expect(normalizeLeagueTables(file.leagueTables)[0].rows[0]).toMatchObject({ won: 5, goalsFor: 13, goalDiff: 8, last5: 'WWWWW', cs: 40, btts: 60, xgf: 1.62, cards: 3, corners: 10.4, over15: 60, over25: 60, avgGoals: 3.6 })
    expect(normalizeSnapshots(file.leagueTableSnapshots)).toEqual(snapshots)
  })

  it('bozuk ek alan yalnızca kendisi atılır; satır ve diğer alanlar kalır', () => {
    const dirty = { ...FULL_ROWS[0], cs: 140, last5: 'WWXWW', goalsFor: -1, corners: '10', bilinmeyen: 1 }
    const [row] = normalizeLeagueTables([{ ...full, rows: [dirty] }])[0].rows
    expect(row).toMatchObject({ team: 'Kuzey Yıldızı FC', rank: 1, btts: 60, avgGoals: 3.6, won: 5 })
    for (const key of ['cs', 'last5', 'goalsFor', 'corners', 'bilinmeyen']) expect(row).not.toHaveProperty(key)
  })

  it('geçmişi olmayan eski yedek geçerlidir; hiç tablo yokken alan yedeğe yazılmaz', () => {
    const old = JSON.parse(JSON.stringify(assembleBackup({ ...content, leagueTables: [table()] }, new Date('2026-10-06T00:00:00Z')))) as BackupFile
    expect(isBackupFile(old)).toBe(true)
    expect(old).not.toHaveProperty('leagueTableSnapshots')
    expect(normalizeSnapshots(old.leagueTableSnapshots)).toEqual([])
    // Geri yüklemede kayıtlı tablo geçmişin ilk görüntüsü olur.
    expect(seedSnapshots(normalizeLeagueTables(old.leagueTables), [])).toEqual([{ id: snapshotId(LEAGUE, table().pastedAt), league: LEAGUE, pastedAt: table().pastedAt, rows }])
    expect(isBackupFile({ ...old, leagueTableSnapshots: 'x' })).toBe(false)
    expect(normalizeSnapshots([{ league: LEAGUE, pastedAt: 'tarih değil', rows: [] }, { league: 5, pastedAt: table().pastedAt, rows: [] }, null])).toEqual([])
  })
})

describe('yapıştırma geçmişi', () => {
  const at = (pastedAt: string, tableRows: LeagueTableRow[] = FULL_ROWS): LeagueTable => ({ id: LEAGUE, league: LEAGUE, pastedAt, rows: tableRows })
  const changed = FULL_ROWS.map((r, i) => (i === 0 ? { ...r, played: 6, won: 6, points: 18, last5: 'WWWWW' } : r))

  it('her yapıştırma ayrı görüntüdür; içerik aynıysa yeni kayıt açılmaz', () => {
    const first = nextSnapshot([], at('2026-10-05T09:00:00.000Z'))
    expect(first).toEqual({ id: `${LEAGUE}|2026-10-05T09:00:00.000Z`, league: LEAGUE, pastedAt: '2026-10-05T09:00:00.000Z', rows: FULL_ROWS })
    // Aynı içerik: kimlik ve ilk yapıştırma anı korunur, yalnızca son görülme güncellenir.
    const again = nextSnapshot([first], at('2026-10-06T09:00:00.000Z', JSON.parse(JSON.stringify(FULL_ROWS))))
    expect(again).toEqual({ ...first, lastSeenAt: '2026-10-06T09:00:00.000Z' })
    const second = nextSnapshot([again], at('2026-10-08T09:00:00.000Z', changed))
    expect(second.id).toBe(`${LEAGUE}|2026-10-08T09:00:00.000Z`)
    expect(second.id).not.toBe(first.id)
    // Başka ligin geçmişi karışmaz.
    expect(nextSnapshot([{ ...first, id: 'Başka|x', league: 'Başka' }], at('2026-10-06T09:00:00.000Z')).id).toBe(`${LEAGUE}|2026-10-06T09:00:00.000Z`)
    expect(sameRows(FULL_ROWS, changed)).toBe(false)
    expect(sameRows(rows, FULL_ROWS)).toBe(false)
  })

  it('snapshotAt: maçtan önceki son görüntü; maçtan sonra yapıştırılan hiç dönmez', () => {
    const history: LeagueTableSnapshot[] = [nextSnapshot([], at('2026-10-08T09:00:00.000Z', changed)), nextSnapshot([], at('2026-10-05T09:00:00.000Z'))]
    expect(snapshotAt(history, LEAGUE, new Date('2026-10-07T17:00:00.000Z'))?.pastedAt).toBe('2026-10-05T09:00:00.000Z')
    expect(snapshotAt(history, LEAGUE, new Date('2026-10-09T17:00:00.000Z'))?.rows[0].played).toBe(6)
    expect(snapshotAt(history, LEAGUE, new Date('2026-10-05T09:00:00.000Z'))).toBeNull()
    expect(snapshotAt(history, LEAGUE, new Date('2026-10-04T17:00:00.000Z'))).toBeNull()
    expect(snapshotAt(history, 'Başka Lig', new Date('2026-10-09T17:00:00.000Z'))).toBeNull()
  })

  it('seedSnapshots: yalnızca geçmişi olmayan ligler için görüntü üretir', () => {
    const other: LeagueTable = { id: 'Başka', league: 'Başka', pastedAt: '2026-10-01T09:00:00.000Z', rows }
    const existing = nextSnapshot([], at('2026-10-05T09:00:00.000Z'))
    expect(seedSnapshots([at('2026-10-08T09:00:00.000Z'), other], [existing]).map((s) => s.id)).toEqual(['Başka|2026-10-01T09:00:00.000Z'])
  })
})

describe('admin kartı: "tablo eski olabilir" işareti ve lig turu', () => {
  const fullTable: LeagueTable = { id: LEAGUE, league: LEAGUE, pastedAt: '2026-10-05T09:00:00.000Z', rows: FULL_ROWS }
  // Maç 7 Ekim 20:00 (TSİ) = 17:00 UTC
  const before = new Date('2026-10-07T09:00:00.000Z')
  const after = new Date('2026-10-07T17:00:00.000Z')
  const game = (stats: Record<string, number>, time: string | null = '20:00'): Match =>
    makeMatch({ over25Pct: 90, ...stats }, { home: 'Kuzey Yıldızı', away: 'Güney Spor', league: LEAGUE, date: '2026-10-07', time: time ?? undefined })
  const flags = (match: Match, now: Date, tables = [fullTable]) => {
    const s = matchStandings(match, [match], tables, [], now)
    return [s.home?.detail?.block !== null, s.away?.detail?.block !== null]
  }

  it('tablo PPG ile CSV genel PPG farklıysa işaretlenir; 0,01 tolerans', () => {
    expect(ppgDiffers(0.25, 0.4)).toBe(true)
    expect(ppgDiffers(1.6, 1.6)).toBe(false)
    expect(ppgDiffers(1.6, 1.61)).toBe(false)
    expect(ppgDiffers(1.6, 1.62)).toBe(true)
    expect(ppgDiffers(null, 1.6)).toBe(false)
    expect(ppgDiffers(1.6, null)).toBe(false)
    // Tabloda ev 3.00, deplasman 2.00
    expect(flags(game({ homeOverallPpg: 3, awayOverallPpg: 2 }), before)).toEqual([false, false])
    expect(flags(game({ homeOverallPpg: 2.5, awayOverallPpg: 2 }), before)).toEqual([true, false])
    expect(flags(game({ homeOverallPpg: 3, awayOverallPpg: 2.2 }), before)).toEqual([false, true])
    // CSV'de değer yoksa işaret yok
    expect(flags(game({ awayOverallPpg: 2.2 }), before)).toEqual([false, true])
    expect(flags(game({}), before)).toEqual([false, false])
  })

  it('eski yüklemede değer CSV başlığıyla saklıdır; yine okunur', () => {
    // Tabloda 5 maç; tur 7 ile tutarlı değil (beklenen 6 maç)
    const match = game({ 'Home Team Overall Points Per Game (Pre-Match)': 2.5, 'Game Week': 7 })
    const standings = matchStandings(match, [match], [fullTable], [], before)
    expect(standings.home?.detail).toMatchObject({ block: 'ppg-differs', gameWeek: 7 })
  })

  it('PPG farklı ama tablo MP = CSV turu − 1 ise tablo güncel sayılır; tur tutarsız ya da yoksa işaret kalır', () => {
    // Tabloda iki takım da 5 maç
    expect(roundConsistent(5, 6)).toBe(true)
    expect(roundConsistent(5, 7)).toBe(false)
    expect(roundConsistent(0, 0)).toBe(false)
    expect(roundConsistent(5, null)).toBe(false)
    const stale = { homeOverallPpg: 2.5, awayOverallPpg: 1 }
    expect(flags(game({ ...stale, gameWeek: 6 }), before)).toEqual([false, false])
    expect(flags(game({ ...stale, gameWeek: 7 }), before)).toEqual([true, true])
    expect(flags(game({ ...stale, gameWeek: 3 }), before)).toEqual([true, true])
    expect(flags(game({ ...stale, gameWeek: 0 }), before)).toEqual([true, true])
  })

  it('sıra satırı form satırıyla aynı nedeni gösterir: MP turdan azsa tablo eski olabilir, fazlaysa CSV turu uyuşmuyor', () => {
    // Tabloda iki takım da 5 maç
    const blocks = (stats: Record<string, number>) => {
      const s = matchStandings(game(stats), [], [fullTable], [], before)
      return [s.home?.detail?.block, s.away?.detail?.block]
    }
    expect(blocks({ homeOverallPpg: 2.5, awayOverallPpg: 1, gameWeek: 7 })).toEqual(['ppg-differs', 'ppg-differs'])
    expect(blocks({ homeOverallPpg: 2.5, awayOverallPpg: 1, gameWeek: 0 })).toEqual(['ppg-differs', 'ppg-differs'])
    expect(blocks({ homeOverallPpg: 2.5, awayOverallPpg: 1, gameWeek: 1 })).toEqual(['round-mismatch', 'round-mismatch'])
    expect(blocks({ homeOverallPpg: 2.5, awayOverallPpg: 2, gameWeek: 4 })).toEqual(['round-mismatch', null])
    expect(STANDING_BLOCK_TEXT).toEqual({ 'ppg-differs': '⚠ tablo eski olabilir', 'round-mismatch': 'CSV turu tabloyla uyuşmuyor' })
    for (const block of ['ppg-differs', 'round-mismatch'] as const) expect(FORM_BLOCK_TEXT[block]).toBe(`${STANDING_BLOCK_TEXT[block]} · üyeye gitmez`)
  })

  it('yalnızca henüz başlamamış maçta: başlamış maçta ve saati bilinmeyen maçta işaret çıkmaz', () => {
    const stale = { homeOverallPpg: 2.5, awayOverallPpg: 1 }
    expect(flags(game(stale), before)).toEqual([true, true])
    expect(flags(game(stale), after)).toEqual([false, false])
    expect(flags(game(stale, null), before)).toEqual([false, false])
  })

  it('lig turu yalnızca bilgidir: 0 ya da yoksa null, uyarı üretmez; 7 gün kuralı değişmez', () => {
    const info = (stats: Record<string, number>) => matchStandings(game(stats), [], [fullTable], [], before).home!
    expect(info({ gameWeek: 8 }).detail).toMatchObject({ gameWeek: 8, block: null })
    expect(info({ gameWeek: 0 }).detail?.gameWeek).toBeNull()
    expect(info({}).detail?.gameWeek).toBeNull()
    expect(info({ homeOverallPpg: 1 })).toMatchObject({ stale: false, ageDays: 2, text: 'Ligde 1. sıra · 5 maç · tablo 2 gün önce' })
  })
})

describe('koruma: ek sütunlar ve yeni CSV alanları analize, prompt\'a ve üye paketine girmez', () => {
  it('üye paketine tablodan yalnızca form, gol ve gol yemediği maç gider; kalan sütunlar gitmez', () => {
    const input = memberInput()
    const text = JSON.stringify(buildMemberPayload(input))
    expect(text).toContain('"homeForm":{"last":"WWDWW","gf":18,"ga":6,"cs":50}')
    // Fikstürdeki ayırt edici değerler: BTTS, xGF, kart, korner, 1.5+, 2.5+, AVG ve PPG
    for (const value of ['1.847', '4.617', '9.283', '1.393', '5.143', '8.857', '2.71', '1.57']) expect(text, value).not.toContain(value)
    expect(text).not.toMatch(/last5|goalsFor|goalsAgainst|goalDiff|xgf|avgGoals|ppg|blocked|block|maybeOld|gameWeek/i)
    // Güncel tablo ne form ne sıra satırının kaynağıdır: geçmiş (maçtan önceki görüntü) yoksa ikisi de yoktur.
    const withoutHistory = JSON.stringify(buildMemberPayload({ ...input, leagueTableSnapshots: [] }))
    expect(withoutHistory).not.toMatch(/"(home|away)Form":\{/)
    expect(withoutHistory).not.toMatch(/"(home|away)Standing":\{/)
    expect(text).toContain('"homeStanding":{"rank":1,"played":8,"stale":false}')
  })

  it('analiz ve prompt, genel PPG ve lig turu alanlarıyla ve onlarsız aynıdır', () => {
    const base = { over25Pct: 90, bttsPct: 85, over15Pct: 95, homePpg: 2, awayPpg: 1 }
    const outcome = (stats: Record<string, number>) => {
      const match = makeMatch(stats, { id: 'koruma', home: 'Kuzey Yıldızı', away: 'Güney Spor', league: LEAGUE })
      const analysis = analyzeDay([match], defaultThresholds())
      const lists = Object.fromEntries(Object.entries(analysis).map(([id, list]) => [id, list.predictions.map(({ match: _match, ...rest }) => rest)]))
      return { lists: JSON.stringify(lists), prompt: buildPrompts(collectAiMatches(analysis), 'chatgpt', '6 Ekim 2026 Salı').map((c) => c.text) }
    }
    expect(outcome({ ...base, homeOverallPpg: 0.4, awayOverallPpg: 2.9, gameWeek: 8 })).toEqual(outcome(base))
  })
})

describe('form satırı: maçtan önceki son görüntü ve üyeye gitme kuralı', () => {
  // Maç 7 Ekim 20:00 (TSİ) = 17:00 UTC. Tabloda ev 3.00, deplasman 2.00.
  const snap = (pastedAt: string, tableRows: LeagueTableRow[] = FULL_ROWS, lastSeenAt?: string): LeagueTableSnapshot => ({ id: snapshotId(LEAGUE, pastedAt), league: LEAGUE, pastedAt, ...(lastSeenAt && { lastSeenAt }), rows: tableRows })
  const game = (stats: Record<string, number>, overrides: Partial<Match> = {}): Match =>
    makeMatch({ over25Pct: 90, ...stats }, { home: 'Kuzey Yıldızı', away: 'Güney Spor', league: LEAGUE, date: '2026-10-07', time: '20:00', ...overrides })
  const OK = { homeOverallPpg: 3, awayOverallPpg: 2 }
  const forms = (match: Match, snapshots: LeagueTableSnapshot[], aliases: TeamAlias[] = []) => matchForms(match, [match], snapshots, aliases)
  const history = [snap('2026-10-05T09:00:00.000Z')]

  it('doğrulanan satır: form (ham), attığı ve yediği gol, gol yememe yüzdesi', () => {
    expect(forms(game(OK), history)).toEqual({
      home: { last5: 'WWWWW', goalsFor: 13, goalsAgainst: 5, cs: 40, blocked: null },
      away: { last5: 'WLDWW', goalsFor: 9, goalsAgainst: 9, cs: 60, blocked: null },
    })
  })

  it('tablo PPG ile CSV genel PPG farklıysa satır üyeye gitmez (tablo eski olabilir)', () => {
    const result = forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 2 }), history)
    expect(result.home).toMatchObject({ last5: 'WWWWW', blocked: 'ppg-differs' })
    expect(result.away?.blocked).toBeNull()
    expect(FORM_BLOCK_TEXT['ppg-differs']).toBe('⚠ tablo eski olabilir · üyeye gitmez')
  })

  it('PPG farklı ama tablo MP = CSV turu − 1 ise satır doğrulanır ve üyeye gider; MP turdan azsa ya da tur yoksa tablo eski olabilir', () => {
    // Tabloda iki takım da 5 maç: tur 6 tutarlı
    expect(forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 1, gameWeek: 6 }), history)).toMatchObject({ home: { blocked: null }, away: { blocked: null } })
    expect(forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 2, gameWeek: 8 }), history).home?.blocked).toBe('ppg-differs')
    expect(forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 2, gameWeek: 0 }), history).home?.blocked).toBe('ppg-differs')
    // Tur tutarlıysa PPG farkı sayılmaz ama 7 gün kuralı yine geçerlidir.
    expect(forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 2, gameWeek: 6 }), [snap('2026-09-29T09:00:00.000Z')]).home?.blocked).toBe('old-snapshot')
  })

  it('PPG farklı ve tablo MP CSV turu − 1\'den fazlaysa (ör. tur 1) CSV turu tutarsızdır: satır yine üyeye gitmez', () => {
    expect(forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 2, gameWeek: 1 }), history).home?.blocked).toBe('round-mismatch')
    expect(forms(game({ homeOverallPpg: 2.5, awayOverallPpg: 2, gameWeek: 4 }), history).home?.blocked).toBe('round-mismatch')
    // PPG aynıysa tur tutarsızlığı tek başına satırı durdurmaz.
    expect(forms(game({ ...OK, gameWeek: 1 }), history).home?.blocked).toBeNull()
    expect(FORM_BLOCK_TEXT['round-mismatch']).toBe('CSV turu tabloyla uyuşmuyor · üyeye gitmez')
  })

  it('CSV\'de ya da tabloda PPG yoksa doğrulanamaz: üyeye gitmez', () => {
    expect(forms(game({ awayOverallPpg: 2 }), history).home?.blocked).toBe('unverifiable')
    const noPpg = FULL_ROWS.map((r) => ({ ...r, ppg: null }))
    expect(forms(game(OK), [snap('2026-10-05T09:00:00.000Z', noPpg)]).home?.blocked).toBe('unverifiable')
    expect(FORM_BLOCK_TEXT.unverifiable).toBe('doğrulanamadı · üyeye gitmez')
  })

  it('görüntü maç saatinden 7 günden eskiyse üyeye gitmez; tam 7 gün gider; aynı içerik sonradan yeniden yapıştırıldıysa gider', () => {
    expect(forms(game(OK), [snap('2026-09-30T09:00:00.000Z')]).home?.blocked).toBeNull()
    expect(forms(game(OK), [snap('2026-09-29T09:00:00.000Z')]).home?.blocked).toBe('old-snapshot')
    expect(forms(game(OK), [snap('2026-09-29T09:00:00.000Z', FULL_ROWS, '2026-10-06T09:00:00.000Z')]).home?.blocked).toBeNull()
    // Son görülme maçtan sonraysa sayılmaz.
    expect(forms(game(OK), [snap('2026-09-29T09:00:00.000Z', FULL_ROWS, '2026-10-08T09:00:00.000Z')]).home?.blocked).toBe('old-snapshot')
    // PPG farkı daha önemli nedendir.
    expect(forms(game({ homeOverallPpg: 1, awayOverallPpg: 2 }), [snap('2026-09-29T09:00:00.000Z')]).home?.blocked).toBe('ppg-differs')
    expect(FORM_BLOCK_TEXT['old-snapshot']).toBe('tablo maçtan 7 günden eski · üyeye gitmez')
  })

  it('maçtan sonra tablo yenilense de kaynak maçtan ÖNCEKİ görüntüdür', () => {
    const afterMatch = FULL_ROWS.map((r, i) => (i === 0 ? { ...r, played: 6, won: 6, points: 18, goalsFor: 16, last5: 'WWWWW' as const, cs: 50 } : r))
    const both = [snap('2026-10-08T09:00:00.000Z', afterMatch), ...history]
    expect(forms(game(OK), both).home).toMatchObject({ goalsFor: 13, cs: 40, blocked: null })
    // Yalnızca maçtan sonra yapıştırılmış görüntü varsa satır hiç yoktur.
    expect(forms(game(OK), [snap('2026-10-08T09:00:00.000Z', afterMatch)])).toEqual({ home: null, away: null })
    expect(forms(game(OK), [snap('2026-10-07T17:00:00.000Z')])).toEqual({ home: null, away: null })
  })

  it('satır yok: saat bilinmiyor, lig yok, geçmiş yok, takım eşleşmiyor, görüntüde gol sütunları yok', () => {
    const none = { home: null, away: null }
    expect(forms(game(OK, { time: undefined }), history)).toEqual(none)
    expect(forms(game(OK, { league: undefined }), history)).toEqual(none)
    expect(forms(game(OK), [])).toEqual(none)
    expect(forms(game(OK, { league: 'Başka Lig' }), history)).toEqual(none)
    expect(forms(game(OK), [snap('2026-10-05T09:00:00.000Z', rows)])).toEqual(none)
    // Bir taraf eşleşmiyorsa yalnızca o taraf boş kalır; yaş grubu farklıysa kendiliğinden eşleşmez.
    const partial = forms(game(OK, { away: 'Bilinmeyen FK' }), history)
    expect(partial.home?.blocked).toBeNull()
    expect(partial.away).toBeNull()
    expect(forms(game(OK, { home: 'Kuzey Yıldızı U21' }), history).home).toBeNull()
    expect(forms(game(OK, { home: 'Kuzey Yıldızı U21' }), history, [alias('Kuzey Yıldızı U21', 'Kuzey Yıldızı FC')]).home?.last5).toBe('WWWWW')
    expect(forms(game(OK, { home: 'Kuzey Yıldızı' }), history, [alias('Kuzey Yıldızı', NOT_IN_TABLE)]).home).toBeNull()
  })

  it('eksik alanlar: form ya da CS yoksa o alan null; satır yine vardır', () => {
    const bare = FULL_ROWS.map(({ last5: _last5, cs: _cs, ...r }) => r)
    expect(forms(game(OK), [snap('2026-10-05T09:00:00.000Z', bare)]).home).toEqual({ last5: null, goalsFor: 13, goalsAgainst: 5, cs: null, blocked: null })
  })
})

describe('Aralık 2026 FootyStats görünümü: her hücre ayrı satırda', () => {
  const CH = CHAMPIONSHIP_CELL_PER_LINE
  const lines = CH.split('\n')
  const values = (r: ReturnType<typeof parseLeagueTable>['rows'][number]) => [r.rank, r.team, r.played, r.won, r.drawn, r.lost, r.goalsFor, r.goalsAgainst, r.goalDiff, r.points, r.last5, r.ppg, r.cs, r.btts, r.xgf, r.cards, r.corners, r.over15, r.over25, r.avgGoals]
  /** Fixture'da bir takımın n'inci değer hücresini değiştirir (0: MP) */
  const withCell = (team: string, offset: number, value: string) => {
    const copy = [...lines]
    copy[copy.indexOf(team) + 1 + offset] = value
    return copy.join('\n')
  }

  it('24 takımlı uydurma tablo: 24 takımın hepsi okunur, hata ve uyarı yok', () => {
    const { rows, errors, warnings } = parseLeagueTable(CH)
    expect(errors).toEqual([])
    expect(warnings).toEqual([])
    expect(rows).toHaveLength(24)
    expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))
  })

  it('örnek satırlar: sıra değişimi sıraya katılmaz, Proj atlanır, adsız iki sütun kart ve korner olur', () => {
    const { rows } = parseLeagueTable(CH)
    const byTeam = (team: string) => values(rows.find((r) => r.team === team)!)
    expect(byTeam('Hollowmere Wanderers')).toEqual([1, 'Hollowmere Wanderers', 22, 16, 2, 4, 43, 17, 26, 50, 'WWLWD', 2.27, 36, 50, 1.92, 3.57, 11.21, 64, 50, 2.73])
    // "2" ve altında "▲2": 22. sıra değil, 2. sıra
    expect(byTeam('Tarnbrook')).toEqual([2, 'Tarnbrook', 22, 15, 2, 5, 57, 27, 30, 47, 'WLDWW', 2.14, 32, 68, 2.64, 3.99, 9.55, 91, 82, 3.82])
    expect(byTeam('East Calverley Albion')).toEqual([3, 'East Calverley Albion', 22, 12, 6, 4, 35, 23, 12, 42, 'WWWLL', 1.91, 36, 50, 1.81, 3.3, 8.77, 68, 50, 2.64])
    expect(byTeam('Orrin Wanderers')).toEqual([15, 'Orrin Wanderers', 22, 9, 2, 11, 36, 44, -8, 29, 'LDLWW', 1.32, 14, 68, 1.64, 3.04, 12.12, 77, 68, 3.64])
    for (const row of rows) expect(row).not.toHaveProperty('proj')
  })

  it('Windows satır sonu ve satır başı/sonu boşlukları okunur', () => {
    const { rows, errors } = parseLeagueTable(lines.map((l) => ` ${l} `).join('\r\n'))
    expect(errors).toEqual([])
    expect(rows).toHaveLength(24)
  })

  it('markdown bağlantısı biçimindeki takım adı temizlenir', () => {
    const copy = [...lines]
    copy[copy.indexOf('Tarnbrook')] = '[Tarnbrook](https://example.org/clubs/tarnbrook-18)'
    expect(parseLeagueTable(copy.join('\n')).rows[1].team).toBe('Tarnbrook')
  })

  it('bozulmuş bir rakam: tablo reddedilir; satır, takım ve sütun bildirilir', () => {
    // Tarnbrook Pts 47 -> 48
    const { rows, errors } = parseLeagueTable(withCell('Tarnbrook', 7, '48'))
    expect(rows).toEqual([])
    expect(errors).toHaveLength(1)
    expect(errors[0].line).toBe(lines.indexOf('Tarnbrook') - 2)
    expect(errors[0].message).toBe(`Tarnbrook · Sağlama tutmadı: 3W+D (47) Pts'ye (48) eşit değil. ${TABLE_REJECTED}`)
    expect(errors[0].text).toContain('Tarnbrook')
  })

  it('PPG ve AVG de sağlanır: kaymış ya da bozuk değer tabloyu reddeder', () => {
    expect(parseLeagueTable(withCell('Orrin Wanderers', 14, '1.23')).errors[0].message).toMatch(/^Orrin Wanderers · PPG: 1\.23, Pts\/MP ise 1\.32/)
    expect(parseLeagueTable(withCell('Orrin Wanderers', 22, '3.46')).errors[0].message).toMatch(/^Orrin Wanderers · AVG: 3\.46, \(GF\+GA\)\/MP ise 3\.64/)
    expect(parseLeagueTable(withCell('Orrin Wanderers', 15, '20')).errors[0].message).toMatch(/^Orrin Wanderers · CS: “20” yüzde değil/)
    expect(parseLeagueTable(withCell('Orrin Wanderers', 2, '3.5')).errors[0].message).toMatch(/^Orrin Wanderers · D: “3.5” tam sayı değil/)
  })

  it('eksik ya da fazla hücre: sütunlar eşlenemez, tablo reddedilir', () => {
    const missing = [...lines]
    missing.splice(missing.indexOf('Fennick City') + 16, 1) // CS hücresi silinir
    const result = parseLeagueTable(missing.join('\n'))
    expect(result.rows).toEqual([])
    expect(result.errors[0].message).toMatch(/^Fennick City · sütun sayısı: başlıkta 17 adlı sütun var \(xGF'den sonra 0–2 adsız sütun olabilir\), bu takımda 18 değer var, tablonun geri kalanında 19/)
  })

  describe('xGF ile 1.5+ arasındaki adsız sütun sayısı (0, 1 ya da 2) lige göre değişir', () => {
    const teams = parseLeagueTable(CH).rows.map((r) => r.team)
    // Değer hücresi konumları takım adından sonra (0: MP): 17 xGF, 18 ve 19 adsız, 20 1.5+, 21 2.5+, 22 AVG
    const XGF = 17
    const UNNAMED_1 = 18
    const UNNAMED_2 = 19
    const BTTS = 16
    /** Her takımın verilen konumlardaki hücrelerini siler (konumlar silinmeden önceki düzene göre) */
    const dropCells = (source: string[], offsets: number[], only?: string) => {
      const out = [...source]
      for (const team of only ? [only] : teams) {
        const at = out.indexOf(team) + 1
        for (const offset of [...offsets].sort((a, b) => b - a)) out.splice(at + offset, 1)
      }
      return out
    }
    /** Her takımda xGF'nin arkasına bir hücre ekler */
    const addAfterXgf = (source: string[], value: string) => {
      const out = [...source]
      for (const team of teams) out.splice(out.indexOf(team) + 1 + XGF + 1, 0, value)
      return out
    }
    /** İlk n takım: n+1'inci takımın sıra hücresinden itibaren kesilir */
    const firstTeams = (source: string[], n: number) => {
      const out = source.slice(0, source.indexOf(teams[n]))
      while (!/^\d+$/.test(out.pop()!));
      return out
    }
    /** U21 ligi düzeni: 17 takım, xGF'den sonra tek adsız sütun (18 değer) */
    const U21 = firstTeams(dropCells(lines, [UNNAMED_1]), 17)

    it('tek adsız sütun (18 değer, 17 takım): tablo kabul edilir, adsız sütun hiçbir alana yazılmaz', () => {
      const { rows, errors, warnings } = parseLeagueTable(U21.join('\n'))
      expect(errors).toEqual([])
      expect(warnings).toEqual([])
      expect(rows).toHaveLength(17)
      expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1))
      const leader = rows[0]
      expect(values(leader)).toEqual([1, 'Hollowmere Wanderers', 22, 16, 2, 4, 43, 17, 26, 50, 'WWLWD', 2.27, 36, 50, 1.92, undefined, undefined, 64, 50, 2.73])
      for (const row of rows) {
        expect(row).not.toHaveProperty('cards')
        expect(row).not.toHaveProperty('corners')
      }
    })

    it('U21 düzeninde uydurma tablo (maç sayıları farklı): 17 takımın hepsi okunur, adsız sütun yazılmaz', () => {
      const text = DEVELOPMENT_LEAGUE_CELL_PER_LINE
      const { rows, errors, warnings } = parseLeagueTable(text)
      expect(errors).toEqual([])
      expect(warnings).toEqual([])
      expect(rows).toHaveLength(17)
      expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1))
      const byTeam = (team: string) => values(rows.find((r) => r.team === team)!)
      expect(byTeam('Quarrybank U21')).toEqual([1, 'Quarrybank U21', 8, 8, 0, 0, 22, 7, 15, 24, 'WWWWW', 3, 38, 63, 2.92, undefined, undefined, 88, 75, 3.63])
      expect(byTeam('Zeal Harbour U21')).toEqual([17, 'Zeal Harbour U21', 9, 0, 0, 9, 8, 36, -28, 0, 'LLLLL', 0, 0, 67, 0.67, undefined, undefined, 89, 78, 4.89])
      for (const row of rows) {
        expect(row).not.toHaveProperty('cards')
        expect(row).not.toHaveProperty('corners')
        expect(row).not.toHaveProperty('proj')
      }
      expect(teamCountWarning(teamCountCheck('England · Professional Development League', rows.length, null))).toBeNull()

      // Bir satırda eksik hücre (Orrin'in BTTS'i): tablo bütünüyle reddedilir
      const u21Lines = text.split('\n')
      u21Lines.splice(u21Lines.indexOf('Orrin Wanderers U21') + 1 + BTTS, 1)
      const broken = parseLeagueTable(u21Lines.join('\n'))
      expect(broken.rows).toEqual([])
      expect(broken.errors[0].message).toMatch(/^Orrin Wanderers U21 · sütun sayısı: .*bu takımda 17 değer var, tablonun geri kalanında 18; sütunlar eşlenemedi\. Tablo kabul edilmedi/)
    })

    it('17, 18 ve 19 değerli tablolar kabul edilir; kart ve korner yalnızca 19 değerde okunur', () => {
      const v17 = parseLeagueTable(dropCells(lines, [UNNAMED_1, UNNAMED_2]).join('\n'))
      const v18 = parseLeagueTable(dropCells(lines, [UNNAMED_2]).join('\n'))
      const v19 = parseLeagueTable(CH)
      for (const result of [v17, v18, v19]) {
        expect(result.errors).toEqual([])
        expect(result.rows).toHaveLength(24)
        expect(result.rows[0]).toMatchObject({ xgf: 1.92, over15: 64, over25: 50, avgGoals: 2.73 })
      }
      expect(v17.rows[0]).not.toHaveProperty('cards')
      expect(v18.rows[0]).not.toHaveProperty('cards')
      expect(v18.rows[0]).not.toHaveProperty('corners')
      expect(v19.rows[0]).toMatchObject({ cards: 3.57, corners: 11.21 })
    })

    it('16 ve 20 değerli tablolar reddedilir', () => {
      const v16 = parseLeagueTable(dropCells(lines, [BTTS, UNNAMED_1, UNNAMED_2]).join('\n'))
      expect(v16.rows).toEqual([])
      expect(v16.errors[0].message).toMatch(/^Hollowmere Wanderers · sütun sayısı: başlıkta 17 adlı sütun var \(xGF'den sonra 0–2 adsız sütun olabilir\), bu takımda 16 değer var; sütunlar eşlenemedi\. Tablo kabul edilmedi/)
      expect(v16.errors).toHaveLength(24)
      const v20 = parseLeagueTable(addAfterXgf(lines, '7.50').join('\n'))
      expect(v20.rows).toEqual([])
      expect(v20.errors[0].message).toMatch(/bu takımda 20 değer var; sütunlar eşlenemedi/)
    })

    it('tek adsız sütunlu tabloda bir satırda eksik ya da fazla hücre: tablo bütünüyle reddedilir', () => {
      const missing = parseLeagueTable(dropCells(U21, [BTTS], 'Fennick City').join('\n'))
      expect(missing.rows).toEqual([])
      expect(missing.errors).toHaveLength(1)
      expect(missing.errors[0].message).toMatch(/^Fennick City · sütun sayısı: .*bu takımda 17 değer var, tablonun geri kalanında 18; sütunlar eşlenemedi\. Tablo kabul edilmedi/)

      const extra = [...U21]
      extra.splice(extra.indexOf('Fennick City') + 1 + XGF + 1, 0, '4.10')
      const result = parseLeagueTable(extra.join('\n'))
      expect(result.rows).toEqual([])
      expect(result.errors[0].message).toMatch(/^Fennick City · sütun sayısı: .*bu takımda 19 değer var, tablonun geri kalanında 18/)
    })

    it('sağdaki ve soldaki sabit sütunlar yine denetlenir; tek adsız sütun sayı olmalı', () => {
      const at = (team: string, offset: number, value: string) => {
        const copy = [...U21]
        copy[copy.indexOf(team) + 1 + offset] = value
        return parseLeagueTable(copy.join('\n'))
      }
      // U21 düzeninde: 17 xGF, 18 adsız, 19 1.5+, 20 2.5+, 21 AVG
      expect(at('Fennick City', 21, '3.10')).toMatchObject({ rows: [], errors: [{ message: expect.stringMatching(/^Fennick City · AVG: 3\.10, \(GF\+GA\)\/MP ise 2\.18/) }] })
      expect(at('Fennick City', 19, '1.20')).toMatchObject({ rows: [], errors: [{ message: expect.stringMatching(/^Fennick City · 1\.5\+: “1\.20” yüzde değil/) }] })
      expect(at('Fennick City', 17, '70%')).toMatchObject({ rows: [], errors: [{ message: expect.stringMatching(/^Fennick City · xGF: “70%” sayı değil/) }] })
      expect(at('Fennick City', 18, '70%')).toMatchObject({ rows: [], errors: [{ message: expect.stringMatching(/^Fennick City · xGF'den sonraki adsız sütun: “70%” sayı değil/) }] })
    })
  })

  it('sıra hücresi eksik ya da sıra atlıyorsa tablo reddedilir', () => {
    const { rows, errors } = parseLeagueTable(withCell('Fennick City', -3, '5'))
    expect(rows).toEqual([])
    expect(errors.map((e) => e.message)).toContainEqual(expect.stringMatching(/^Fennick City · sıra: 5, beklenen 4/))
  })

  it('başlıkta zorunlu sütun yoksa ya da başlık hiç yoksa tablo okunmaz', () => {
    expect(parseLeagueTable(CH.replace('\nGD\n', '\nGoal Diff\n')).errors[0].message).toMatch(/^Başlıkta GD sütunu yok/)
    const noHeader = lines.slice(lines.indexOf('AVG') + 1).join('\n')
    expect(parseLeagueTable(noHeader)).toMatchObject({ rows: [], errors: [{ line: 1, message: expect.stringMatching(/^Başlık \(Team, MP/) }] })
  })

  it('tablodan sonra gelen düz yazı atlanır; sayılı artık metin tabloyu reddeder', () => {
    expect(parseLeagueTable(`${CH}\n\nKey\nPromotion\nRelegation`).errors).toEqual([])
    expect(parseLeagueTable(`${CH}\n\nKey\n12`).errors[0].message).toMatch(/bir takıma bağlanamayan değer var/)
  })

  it('başlıkta adsız sütun yoksa (kart, korner gelmiyorsa) ek alanlar yine okunur', () => {
    const header = ['Team', 'MP', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts', 'Last 5', 'PPG', 'CS', 'BTTS', 'xGF', '1.5+', '2.5+', 'AVG']
    const text = [...header, '1', '', 'A FC', '2', '1', '1', '0', '3', '1', '+2', '4', 'W', 'D', '2.00', '50%', '50%', '1.20', '100%', '50%', '2.00'].join('\n')
    const { rows, errors } = parseLeagueTable(text)
    expect(errors).toEqual([])
    expect(rows[0]).toMatchObject({ team: 'A FC', last5: 'WD', ppg: 2, xgf: 1.2, over15: 100, avgGoals: 2 })
    expect(rows[0]).not.toHaveProperty('cards')
  })

  it('sohbetten gelen bitişik biçim sessizce boş dönmez: neden bildirilir', () => {
    const glued = [
      'Team MP W D L GF GA GD Pts Last 5 Proj PPG CS BTTS xGF 1.5+ 2.5+ AVG',
      '1[Hollowmere Wanderers](https://example.org/clubs/hollowmere-wanderers-11)2216244317+2650WWLWD1052.2736%50%1.923.5711.2164%50%2.73',
      '2▲2[Tarnbrook](https://example.org/clubs/tarnbrook-18)2215255727+3047WLDWW982.1432%68%2.643.999.5591%82%3.82',
    ].join('\n')
    const { rows, errors } = parseLeagueTable(glued)
    expect(rows).toEqual([])
    expect(errors.map((e) => e.line)).toEqual([1, 2, 3])
    expect(errors[2].message).toMatch(/^Tarnbrook · sütunlar ayrılmamış/)
  })
})

describe('eski sekmeli biçimde sıra değişimi ve bağlantı', () => {
  it('"2▲2" sıra hücresi 2. sıra olarak okunur; satır atlanmaz', () => {
    const text = [['1', 'A FC', 1, 1, 0, 0, 1, 0, '+1', 3].join('\t'), ['2▲2', '[B FC](https://example.org/b)', 1, 0, 0, 1, 0, 1, '-1', 0].join('\t')].join('\n')
    const { rows, errors } = parseLeagueTable(text)
    expect(errors).toEqual([])
    expect(rows.map((r) => [r.rank, r.team])).toEqual([[1, 'A FC'], [2, 'B FC']])
  })

  it('sıra değişimi ayrı hücrede gelirse atlanır', () => {
    const text = [['1', 'A FC', 1, 1, 0, 0, 1, 0, '+1', 3].join('\t'), ['2', '▼1', 'B FC', 1, 0, 0, 1, 0, 1, '-1', 0].join('\t')].join('\n')
    const { rows, errors } = parseLeagueTable(text)
    expect(errors).toEqual([])
    expect(rows.map((r) => [r.rank, r.team, r.points])).toEqual([[1, 'A FC', 3], [2, 'B FC', 0]])
  })
})
