import { COLUMN_ALIASES, TEXT_FIELDS, type FieldKey } from '../../../config/columnAliases'
import { defaultThresholds } from '../../../config/categories'
import type { AiVerdict, Highlight, LeagueTable, LeagueTableSnapshot, Match, MatchNote, MatchResult, Pick, SharedPick, StreakStep, TeamAlias } from '../../../types'
import { importCsv } from '../../csv/importer'
import { addHighlight } from '../../highlights/highlights'
import { aiInputsOf, highlightInputOf, streakInputOf } from '../../memberAdmin/publish'
import { memberNoteInputs } from '../../notes/matchNote'
import { buildStreak, streakStepId } from '../../streak/streak'
import { factsFrom } from '../../streak/streakFacts'
import { buildPicksForResult } from '../../results/freeze'
import { recordShare } from '../../story/shared'
import type { MemberPayloadInput, MemberStreakInput } from '../payload'
import { memberTeamInputs } from '../../teamData/memberTeam'
import { API_TEAM_LIST_SOURCE } from '../../teamLists/matching'
import type { TeamList } from '../../teamLists/types'
import type { MatchTeamExtras } from '../../../types'
import { statLineInputsOf } from '../../statLines/inputs'
import type { LeagueSummary } from '../../statLines/leagueSummary'

// Sızıntı testlerinin verisi. Kolon adları gerçek FootyStats dışa aktarımındakiyle
// aynıdır (107 kolon); takımlar ve tüm sayılar uydurmadır. Ham alanların her hücresi
// başka hiçbir yerde geçmeyen ayırt edici bir değer ("kanarya") taşır: bu değerlerden
// biri pakette görünürse ham veri sızmış demektir.

export const RAW_HEADERS = [
  'date_unix',
  'date_GMT',
  'Country',
  'League',
  'Home Team',
  'Away Team',
  'Home Team Points Per Game (Pre-Match)',
  'Away Team Points Per Game (Pre-Match)',
  'Home Team Points Per Game (Current)',
  'Away Team Points Per Game (Current)',
  'Average Goals',
  'BTTS Average',
  'Over05 Average',
  'Over15 Average',
  'Over25 Average',
  'Over35 Average',
  'Over45 Average',
  'Over05 FHG HT Average',
  'Over15 FHG HT Average',
  'Over05 2HG Average',
  'Over15 2HG Average',
  'Average Corners',
  'Average Cards',
  'Average Over 8.5 Corners',
  'Average Over 9.5 Corners',
  'Average Over 10.5 Corners',
  'Match Status',
  'Result - Home Team Goals',
  'Result - Away Team Goals',
  'Home Team Corners',
  'Away Team Corners',
  'Home Team Offsides',
  'Away Team Offsides',
  'Home Team Yellow Cards',
  'Away Team Yellow Cards',
  'Home Team Red Cards',
  'Away Team Red Cards',
  'Home Team Shots',
  'Away Team Shots',
  'Home Team Shots On Target',
  'Away Team Shots On Target',
  'Home Team Shots Off Target',
  'Away Team Shots Off Target',
  'Home Team Possession',
  'Away Team Possession',
  'Odds_Home_Win',
  'Odds_Draw',
  'Odds_Away_Win',
  'Odds_Over15',
  'Odds_Over25',
  'Odds_Over35',
  'Odds_Over45',
  'Odds_BTTS_Yes',
  'Odds_BTTS_No',
  'Home Team Pre-Match xG',
  'Away Team Pre-Match xG',
  'Home Team xG',
  'Away Team xG',
  'Odds_Under05',
  'Odds_Under15',
  'Odds_Under25',
  'Odds_Under35',
  'Odds_Under45',
  'Odds_DoubleChance_1x',
  'Odds_DoubleChance_12',
  'Odds_DoubleChance_x2',
  'Odds_DrawNoBet_1',
  'Odds_DrawNoBet_2',
  'Odds_Corners_Over75',
  'Odds_Corners_Over85',
  'Odds_Corners_Over95',
  'Odds_Corners_Over105',
  'Odds_Corners_Over115',
  'Odds_Corners_Under75',
  'Odds_Corners_Under85',
  'Odds_Corners_Under95',
  'Odds_Corners_Under105',
  'Odds_Corners_Under115',
  'Under05 Average',
  'Under15 Average',
  'Under25 Average',
  'Under35 Average',
  'Under45 Average',
  'Odds_1st_Half_Over05',
  'Odds_1st_Half_Over15',
  'Odds_1st_Half_Over25',
  'Odds_1st_Half_Under05',
  'Odds_1st_Half_Under15',
  'Odds_1st_Half_Under25',
  'Odds_2nd_Half_Over05',
  'Odds_2nd_Half_Over15',
  'Odds_2nd_Half_Over25',
  'Odds_2nd_Half_Under05',
  'Odds_2nd_Half_Under15',
  'Odds_2nd_Half_Under25',
  'Odds_1st_Half_BTTS_Yes',
  'Odds_1st_Half_BTTS_No',
  'Odds_2nd_Half_BTTS_Yes',
  'Odds_2nd_Half_BTTS_No',
  '1H BTTS Average',
  'Odds_Home_Team_Had_More_Corners',
  'Odds_Both_Teams_Same_Corners',
  'Odds_Away_Team_Had_More_Corners',
  'Home Team Overall Points Per Game (Pre-Match)',
  'Away Team Overall Points Per Game (Pre-Match)',
  'Game Week',
  'Match FootyStats URL',
] as const

type Header = (typeof RAW_HEADERS)[number]

export const DAY = '2026-10-05'
export const PREVIOUS_DAY = '2026-10-04'
export const PUBLISHED_AT = '2026-10-05T06:30:00.000Z'
const FROZEN_AT = '2026-10-05T19:00:00.000Z'
export const URL_CANARY = 'kanarya-mac-yolu'
export const LEAGUE = 'Testland · Deneme Ligi'

/**
 * Pakette görünmesi serbest olan ham kolonlar: maçın kimliği (takım, lig, saat) ve
 * kategorilerin "hazır yüzde"si olarak doğrudan yayınlanan yüzde kolonları.
 */
const PUBLIC_HEADERS: readonly Header[] = [
  'date_unix',
  'date_GMT',
  'Country',
  'League',
  'Home Team',
  'Away Team',
  'BTTS Average',
  'Over25 Average',
  'Over35 Average',
  'Over45 Average',
  'Over05 FHG HT Average',
  'Over15 FHG HT Average',
  'Over05 2HG Average',
  'Average Over 8.5 Corners',
  'Average Over 9.5 Corners',
  'Average Over 10.5 Corners',
]

interface RowSpec {
  home: string
  away: string
  /** 5 Ekim 2026 12:00 (TSİ) üzerine eklenen saat */
  hourOffset: number
  /** Önceki gün */
  previousDay?: boolean
  values?: Partial<Record<Header, string>>
}

// Analizin kullandığı ham alanlar: değerler geçerli ama ayırt edici (üç ondalıklı).
const BASE: Partial<Record<Header, string>> = {
  Country: 'Testland',
  League: 'Deneme Ligi',
  'Match Status': 'incomplete',
  'Home Team Points Per Game (Pre-Match)': '2.137',
  'Away Team Points Per Game (Pre-Match)': '1.291',
  'Average Goals': '3.371',
  'BTTS Average': '89',
  'Over25 Average': '88',
  'Over35 Average': '77',
  'Over45 Average': '66',
  'Over05 FHG HT Average': '91',
  'Over15 FHG HT Average': '72',
  'Over05 2HG Average': '93',
  'Average Corners': '11.371',
  'Average Cards': '5.431',
  'Average Over 8.5 Corners': '86',
  'Average Over 9.5 Corners': '81',
  'Average Over 10.5 Corners': '74',
  'Home Team Pre-Match xG': '1.913',
  'Away Team Pre-Match xG': '1.277',
  Odds_Home_Win: '1.737',
  Odds_Draw: '3.913',
  Odds_Away_Win: '4.817',
  Odds_Over25: '1.613',
  Odds_Under25: '2.371',
}

const ROWS: RowSpec[] = [
  // Genel PPG lig tablosundakiyle aynı (2.5 / 1.57): form satırları doğrulanır ve pakete girer
  { home: 'Kuzey Yıldızı', away: 'Güney Spor', hourOffset: 0, values: { 'Home Team Overall Points Per Game (Pre-Match)': '2.5', 'Away Team Overall Points Per Game (Pre-Match)': '1.57', 'Game Week': '9' } },
  // Ev sahibi net favori ve xG yüksek: Ev kazanır listeleri ve 2.5 Üst & KG Var
  {
    home: 'Doğu Gençlik',
    away: 'Batı Akademi',
    hourOffset: 2,
    // Genel PPG tablodakinden (0.75) farklı: tablo eski olabilir, form satırı pakete GİRMEZ
    values: { 'Home Team Overall Points Per Game (Pre-Match)': '1.25', Odds_Home_Win: '1.213', Odds_Draw: '6.513', Odds_Away_Win: '11.317', Odds_Over25: '1.313', Odds_Under25: '3.417', 'Home Team Pre-Match xG': '2.713', 'Away Team Pre-Match xG': '2.413' },
  },
  // Hazır yüzde çok yüksek, xG çok düşük: model çelişkisi
  { home: 'İç Anadolu FK', away: 'Çağlayan Gücü', hourOffset: 3, values: { 'Over25 Average': '100', 'Home Team Pre-Match xG': '0.413', 'Away Team Pre-Match xG': '0.317' } },
  // Deplasman favori: Deplasman kazanır listeleri
  { home: 'Ova Belediyespor', away: 'Liman İdman Yurdu', hourOffset: 5, values: { Odds_Home_Win: '12.213', Odds_Draw: '6.713', Odds_Away_Win: '1.207', Odds_Over25: '1.337', Odds_Under25: '3.297' } },
  // Örneklemi çıkarılabilen maç (ev 9 + deplasman 9): güvenilirlik "Yüksek"
  {
    home: 'Yayla Gençlerbirliği',
    away: 'Vadi Demirspor',
    hourOffset: 8,
    values: {
      'Home Team Points Per Game (Pre-Match)': '1.11',
      'Away Team Points Per Game (Pre-Match)': '0.78',
      'BTTS Average': '89',
      'Over05 Average': '100',
      'Over15 Average': '89',
      'Over25 Average': '78',
      'Over35 Average': '72',
      'Over45 Average': '61',
      'Over05 FHG HT Average': '94',
      'Over15 FHG HT Average': '61',
      'Over05 2HG Average': '94',
      'Over15 2HG Average': '50',
    },
  },
  { home: 'Dünkü Ev', away: 'Dünkü Deplasman', hourOffset: -20, previousDay: true },
]

/** Hücre değeri: satır belirtmişse o, yoksa satır ve kolona özgü dört ondalıklı kanarya */
const cell = (row: RowSpec, rowIndex: number, header: Header, column: number): string => {
  if (header === 'Home Team') return row.home
  if (header === 'Away Team') return row.away
  if (header === 'date_unix') return String(1791190800 + row.hourOffset * 3600)
  if (header === 'date_GMT') return ''
  if (header === 'Match FootyStats URL') return `https://footystats.org/${URL_CANARY}-${rowIndex + 1}`
  return row.values?.[header] ?? BASE[header] ?? `${41 + rowIndex}.${1000 + column}`
}

const TABLE = ROWS.map((row, rowIndex) => RAW_HEADERS.map((header, column) => cell(row, rowIndex, header, column)))

export const RAW_CSV = [RAW_HEADERS.join(','), ...TABLE.map((r) => r.join(','))].join('\n')

/** Ham alanlardaki ayırt edici değerler (CSV'de yazdığı biçimde); pakette hiçbiri bulunmamalı */
export const RAW_CANARIES: string[] = [
  ...new Set(
    TABLE.flatMap((r) => r.filter((value, column) => !PUBLIC_HEADERS.includes(RAW_HEADERS[column]) && /^\d+\.\d{3,}$/.test(value))),
  ),
]

/** Maç kaydında saklanan ham istatistik anahtarları (kimlik alanları dışında) */
export const RAW_STAT_KEYS: string[] = (Object.keys(COLUMN_ALIASES) as FieldKey[]).filter((k) => !TEXT_FIELDS.includes(k) && k !== 'dateUnix')

// ---------------------------------------------------------------- takım verisi (paket sürümü 17)

/** Pakete girmesi serbest tek dış adres biçimi: takım görseli (yalnızca logo alanında) */
export const TEAM_LOGO = { home: 'https://cdn.footystats.org/img/teams/testland-kuzey-yildizi.png', away: 'https://cdn.footystats.org/img/teams/testland-guney-spor.png' } as const
/** Takım verisinde bulunup pakete GİRMEMESİ gereken ayırt edici değerler (v2 alanları, H2H gol sayıları, şut listesi, takım golü bilgisi) */
export const TEAM_CANARIES = { v2Scored: 9137, v2Minutes: 8123, h2hGoals: 917, h2hOver25: 4, shots: 7319, shotsGoals: 6131, goalInfoRate: 0.8713, playerMinutes: 5917 } as const
/** Takım verisi dosyasının veri anı (Türkiye saatiyle 5 Ekim 2026) */
export const TEAM_DATA_AT = '2026-10-05T04:30:00.000Z'

const v2Stats = {
  homeAway: { home: { played: 4, scored: TEAM_CANARIES.v2Scored, conceded: 3, source: 'table' as const }, away: null },
  firstHalf: { overall: { failedToScorePct: 31, cleanSheetPct: 41, scoredPct: 69, concededPct: 59, scoredAvg: 0.913, concededAvg: 0.713, scored: 7, conceded: 5 }, home: { failedToScorePct: null, cleanSheetPct: null, scoredPct: null, concededPct: null, scoredAvg: null, concededAvg: null, scored: null, conceded: null }, away: { failedToScorePct: null, cleanSheetPct: null, scoredPct: null, concededPct: null, scoredAvg: null, concededAvg: null, scored: null, conceded: null } },
  minutes15: { buckets: ['0-15'], overall: { recorded: TEAM_CANARIES.v2Minutes, scored: [1], conceded: [2] }, home: { recorded: null, scored: [], conceded: [] }, away: { recorded: null, scored: [], conceded: [] } },
  rates: { overall: { played: 9, over25: { count: 6, percent: 67 }, btts: { count: 5, percent: 56 }, cleanSheet: { count: 2, percent: 22 } }, home: { played: null, over25: { count: null, percent: null }, btts: { count: null, percent: null }, cleanSheet: { count: null, percent: null } }, away: { played: null, over25: { count: null, percent: null }, btts: { count: null, percent: null }, cleanSheet: { count: null, percent: null } } },
  homeForm: { form: 'WWLDW', played: 5 },
  awayForm: null,
}

/** API takım verisi (admin kartındaki değerler): Kuzey Yıldızı – Güney Spor maçında, iki tarafta her alan dolu */
export const TEAM_EXTRAS: MatchTeamExtras = {
  at: TEAM_DATA_AT,
  home: {
    logo: TEAM_LOGO.home,
    scorers: [
      { name: 'Oyuncu Bir', goals: 7, apps: 9, lastMatch: '2026-09-28T15:00:00.000Z' },
      { name: 'Oyuncu İki', goals: 4, apps: 8, lastMatch: '2026-09-28T15:00:00.000Z' },
    ],
    assists: [
      { name: 'Oyuncu İki', assists: 5, apps: 8 },
      { name: 'Asistçi Dört Uzun Soyadlı', assists: 3, apps: 9 },
    ],
    absences: [{ name: 'Oyuncu Üç', goals: 3, apps: 5, lastMatch: '2026-09-14T15:00:00.000Z' }],
    first30: { scored: { goals: 4, total: 12, percent: 33 }, conceded: { goals: 2, total: 9, percent: 22 } },
    stats: v2Stats,
  },
  away: {
    logo: TEAM_LOGO.away,
    scorers: [{ name: 'Deplasman Golcüsü', goals: 5, apps: 9, lastMatch: '2026-09-27T15:00:00.000Z' }],
    assists: [{ name: 'Deplasman Pasörü', assists: 2, apps: 9 }],
    absences: [{ name: 'Tarihsiz Oyuncu', goals: 1, apps: 2, lastMatch: null }],
    first30: { scored: { goals: 3, total: 10, percent: 30 }, conceded: { goals: 5, total: 14, percent: 36 } },
  },
  h2h: { matches: 5, homeWins: 2, draws: 1, awayWins: 2, goals: TEAM_CANARIES.h2hGoals, over25: TEAM_CANARIES.h2hOver25, btts: 3, first: '2021-03-01T17:00:00.000Z', last: '2025-04-12T17:00:00.000Z' },
}

/** API takım listeleri (maçtan önce): 2.5 ÜST ve kalesini kapatma pakete girer, şut listesi girmez */
export const TEAM_LISTS: TeamList[] = [
  { id: 'over25|t', type: 'over25', league: LEAGUE, source: API_TEAM_LIST_SOURCE, pastedAt: '2026-10-05T04:00:00.000Z', skipped: [], rows: [{ team: 'Kuzey Yıldızı', played: 9, hits: 6, percent: 67 }, { team: 'Güney Spor', played: 9, hits: 3, percent: 33 }] },
  { id: 'cleanSheet|t', type: 'cleanSheet', league: LEAGUE, source: API_TEAM_LIST_SOURCE, pastedAt: '2026-10-05T04:00:00.000Z', skipped: [], rows: [{ team: 'Kuzey Yıldızı', played: 9, hits: 4, percent: 44 }, { team: 'Güney Spor', played: 9, hits: 1, percent: 11 }] },
  { id: 'shots|t', type: 'shots', league: LEAGUE, source: API_TEAM_LIST_SOURCE, pastedAt: '2026-10-05T04:00:00.000Z', skipped: [], rows: [{ team: 'Kuzey Yıldızı', played: 9, shots: TEAM_CANARIES.shots, goals: TEAM_CANARIES.shotsGoals }] },
]

const { matches } = importCsv(RAW_CSV, 'yukleme-kanarya')
/** Kuzey Yıldızı – Güney Spor'da API takım verisi ve (pakete girmeyen) takım golü bilgisi var */
export const MATCHES: Match[] = matches.map((m) =>
  m.home === 'Kuzey Yıldızı'
    ? {
        ...m,
        teamExtras: TEAM_EXTRAS,
        teamGoalInfoAtFreeze: { poolCutoff: '2026-10-05T06:30:00.000Z', home2: { rate: TEAM_CANARIES.goalInfoRate, n: 61 } } as unknown as Match['teamGoalInfoAtFreeze'],
      }
    : m,
)
export const dayMatches = (date: string): Match[] => MATCHES.filter((m) => m.date === date)

export const THRESHOLDS = defaultThresholds()
export const MARKET_LIMIT = 25

const result = (matchId: string, values: Partial<MatchResult>): MatchResult => ({
  matchId,
  status: 'completed',
  htHome: null,
  htAway: null,
  ftHome: null,
  ftAway: null,
  cornersHome: null,
  cornersAway: null,
  cardsHome: null,
  cardsAway: null,
  updatedAt: FROZEN_AT,
  ...values,
})

const byHome = (home: string): Match => MATCHES.find((m) => m.home === home)!

// İlk maç tam skorla, ikincisi korner/kart girilmeden tamamlandı; dördüncü ertelendi.
export const RESULTS: MatchResult[] = [
  result(byHome('Kuzey Yıldızı').id, { htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: 7, cornersAway: 5, cardsHome: 3, cardsAway: 2 }),
  result(byHome('Doğu Gençlik').id, { htHome: 0, htAway: 0, ftHome: 0, ftAway: 0 }),
  result(byHome('Ova Belediyespor').id, { status: 'postponed' }),
  result(byHome('Dünkü Ev').id, { htHome: 2, htAway: 1, ftHome: 2, ftAway: 2, cornersHome: 4, cornersAway: 4, cardsHome: 1, cardsAway: 1 }),
]

/** Öneriler uygulamanın kendi dondurma koduyla üretilir */
export const PICKS: Pick[] = RESULTS.flatMap((r) => {
  const match = MATCHES.find((m) => m.id === r.matchId)!
  return buildPicksForResult({ match, dayMatches: dayMatches(match.date), thresholds: THRESHOLDS, result: r, existing: [], now: FROZEN_AT, marketConflictLimit: MARKET_LIMIT })
})

export const SHARED: SharedPick[] = recordShare([], { date: DAY, categoryId: 'over25', matches: [byHome('Kuzey Yıldızı'), byHome('Doğu Gençlik')], now: PUBLISHED_AT })

/**
 * Öne çıkan seçimler (uygulamanın kendi ekleme koduyla, maçlar başlamadan önce). Kayıttaki yüzde
 * (HIGHLIGHT_PERCENT) pakette hiçbir yerde geçmeyen bir değerdir: görünürse kayıt sızmış demektir.
 */
export const HIGHLIGHT_PERCENT = 43
const highlight = (home: string, categoryId: Highlight['categoryId'], now: string): Highlight => {
  const added = addHighlight([], { match: byHome(home), categoryId, percent: HIGHLIGHT_PERCENT, reliability: 'unmeasured' }, new Date(now))
  if (!added.ok) throw new Error(`öne çıkan eklenemedi: ${home} (${added.reason})`)
  return added.record
}
export const HIGHLIGHTS: Highlight[] = [
  highlight('Kuzey Yıldızı', 'over25', '2026-10-05T06:00:00.000Z'), // 3-1: tuttu
  highlight('Doğu Gençlik', 'over25', '2026-10-05T06:01:00.000Z'), // 0-0: tutmadı
  highlight('İç Anadolu FK', 'over25', '2026-10-05T06:02:00.000Z'), // skor yok: bekliyor
  highlight('Kuzey Yıldızı', 'corners85', '2026-10-05T06:03:00.000Z'), // korner 12: tuttu
  highlight('Dünkü Ev', 'btts', '2026-10-04T06:00:00.000Z'), // 2-2: tuttu
]
export const dayHighlights = (date: string): Highlight[] => HIGHLIGHTS.filter((h) => h.date === date)

/**
 * Yapay zekâ kararları (maçlar başlamadan önce kaydedilmiş). Gerekçe, risk ve skor tahmini
 * ayırt edici değerler taşır: biri pakette görünürse karar kaydı sızmış demektir.
 */
export const AI_REASON_CANARY = 'kanarya-gerekce'
export const AI_RISK_CANARY = 'kanarya-risk'
export const AI_SAVED_AT = '2026-10-04T18:00:00.000Z'
type Three = [AiVerdict['decision'] | null, AiVerdict['decision'] | null, AiVerdict['decision'] | null]
/** Kategori bazlı cevaplar: her kategori için [ChatGPT, Gemini, Claude]; null = o yapay zekâ o kategoriyi atladı */
const verdictsOf = (home: string, byCategory: Partial<Record<Highlight['categoryId'], Three>>): AiVerdict[] =>
  (['chatgpt', 'gemini', 'claude'] as const).map((provider, i) => {
    const match = byHome(home)
    const asked = Object.keys(byCategory) as Highlight['categoryId'][]
    const decisions = Object.fromEntries(asked.flatMap((id) => (byCategory[id]![i] ? [[id, byCategory[id]![i]]] : [])))
    return { id: `${match.id}|${provider}`, matchId: match.id, date: match.date, provider, byCategory: decisions, asked, reason: `${AI_REASON_CANARY} ${home}`, risk: `${AI_RISK_CANARY} ${home}`, savedAt: AI_SAVED_AT, score: { home: 7, away: 6 } }
  })
/** Kategori bazlı karardan önceki biçim: maçın tümü için tek karar */
const legacyVerdictsOf = (home: string, decisions: [AiVerdict['decision'], AiVerdict['decision'], AiVerdict['decision']]): AiVerdict[] =>
  (['chatgpt', 'gemini', 'claude'] as const).map((provider, i) => {
    const match = byHome(home)
    return { id: `${match.id}|${provider}`, matchId: match.id, date: match.date, provider, decision: decisions[i], reason: `${AI_REASON_CANARY} ${home}`, risk: `${AI_RISK_CANARY} ${home}`, savedAt: AI_SAVED_AT, score: { home: 7, away: 6 } }
  })
export const AI_VERDICTS: AiVerdict[] = [
  // 2.5 ÜST 3/3 Orta: gider · KG VAR 2 Orta + 1 Zayıf: gider (2/3) · İY 0.5 ÜST 2 Zayıf + 1 Orta: gitmez
  ...verdictsOf('Kuzey Yıldızı', { over25: ['medium', 'medium', 'medium'], btts: ['medium', 'medium', 'weak'], ht05: ['weak', 'weak', 'medium'] }),
  // 2.5 ÜST 2 Güçlü + 1 Eleme: gitmez · KG VAR 3/3 Güçlü: gider (diğer kategori etkilenmez)
  ...verdictsOf('Doğu Gençlik', { over25: ['strong', 'strong', 'reject'], btts: ['strong', 'strong', 'strong'] }),
  // 2.5 ÜST: Claude atladı (cevapsız): gitmez · İY 0.5 ÜST 3/3 Orta: gider
  ...verdictsOf('İç Anadolu FK', { over25: ['medium', 'medium', null], ht05: ['medium', 'medium', 'medium'] }),
  // Eski biçim (maç geneli 3/3 Orta): hiçbir kategoride gitmez
  ...legacyVerdictsOf('Ova Belediyespor', ['medium', 'medium', 'medium']),
]
export const dayVerdicts = (date: string): AiVerdict[] => AI_VERDICTS.filter((v) => v.date === date)

export const LEAGUE_TABLES: LeagueTable[] = [
  {
    id: LEAGUE,
    league: LEAGUE,
    pastedAt: '2026-10-04T08:00:00.000Z',
    rows: [
      // Form, gol ve gol yemediği maç dışındaki sütunlar ayırt edici değerlerdir: pakette aranır ve bulunmamalıdır.
      { team: 'Kuzey Yıldızı', rank: 1, played: 8, points: 20, ppg: 2.5, won: 6, drawn: 2, lost: 0, goalsFor: 18, goalsAgainst: 6, goalDiff: 12, last5: 'WWDWW', cs: 50, btts: 63, xgf: 1.847, cards: 4.617, corners: 9.283, over15: 87, over25: 71, avgGoals: 3 },
      { team: 'Güney Spor', rank: 4, played: 7, points: 11, ppg: 1.57, won: 3, drawn: 2, lost: 2, goalsFor: 10, goalsAgainst: 9, goalDiff: 1, last5: 'LWDWL', cs: 29, btts: 57, xgf: 1.393, cards: 5.143, corners: 8.857, over15: 86, over25: 43, avgGoals: 2.71 },
      { team: 'Doğu Gençlik', rank: 9, played: 8, points: 6, ppg: 0.75, won: 1, drawn: 3, lost: 4, goalsFor: 5, goalsAgainst: 12, goalDiff: -7, last5: 'LLDDL', cs: 13, btts: 38, xgf: 0.917, cards: 6.125, corners: 7.375, over15: 62, over25: 37, avgGoals: 2.13 },
    ],
  },
]
/** Yapıştırma geçmişi: tablo maçlardan önce (4 Ekim 08:00 UTC) yapıştırılmıştır */
export const LEAGUE_SNAPSHOTS: LeagueTableSnapshot[] = LEAGUE_TABLES.map((t) => ({ id: `${t.league}|${t.pastedAt}`, league: t.league, pastedAt: t.pastedAt, rows: t.rows }))
export const TEAM_ALIASES: TeamAlias[] = []

/**
 * Seri takibi adımları, sırayla: tuttu, tutmadı (ilk seri biter), tuttu, oynanmadı (kaldırıldı), bekliyor.
 * Eklenme zamanı (STREAK_ADDED_AT) pakette hiçbir yerde geçmeyen bir değerdir.
 */
export const STREAK_ADDED_AT = '2026-10-03T21:17:43.000Z'
const streakStep = (seq: number, home: string, categoryId: StreakStep['categoryId'], extra: Partial<StreakStep> = {}): StreakStep => {
  const match = byHome(home)
  return { id: streakStepId(match.id, categoryId), matchId: match.id, categoryId, seq, addedAt: STREAK_ADDED_AT, date: match.date, home: match.home, away: match.away, time: match.time!, ...(match.league !== undefined && { league: match.league }), ...extra }
}
export const STREAK_STEPS: StreakStep[] = [
  streakStep(1, 'Dünkü Ev', 'btts'), // 2-2: tuttu
  streakStep(2, 'Doğu Gençlik', 'over25'), // 0-0: tutmadı
  streakStep(3, 'Kuzey Yıldızı', 'over25'), // 3-1: tuttu
  streakStep(4, 'Ova Belediyespor', 'over25', { removed: { at: '2026-10-05T05:00:00.000Z', reason: 'unplayed' } }), // ertelendi: oynanmadı
  streakStep(5, 'İç Anadolu FK', 'over25'), // skor yok: bekliyor
]
export const streakView = (steps: StreakStep[] = STREAK_STEPS, matches: Match[] = MATCHES, results: MatchResult[] = RESULTS, picks: Pick[] = PICKS) => buildStreak(steps, factsFrom({ matches, results, picks }))
export const STREAK_INPUT: MemberStreakInput = streakInputOf(streakView(), MATCHES)

/**
 * Maç notları. Kuzey Yıldızı (bugün) metin + görsel, Dünkü Ev (dün) yalnızca metin: üyelere gösterilir.
 * Doğu Gençlik'in notu "Üyelere göster" KAPALI: metni (NOTE_HIDDEN_CANARY) ve görseli pakette hiç görünmemeli.
 * Değişiklik anı (NOTE_UPDATED_AT) de pakete girmez.
 */
export const NOTE_IMAGE = { dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGOQqzgBRww4OQA4KhBpUsYmbgAAAABJRU5ErkJggg==', w: 4, h: 3 }
export const NOTE_HIDDEN_IMAGE = { dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGM4oaFxQkODAUIBACEuBGGeECA5AAAAAElFTkSuQmCC', w: 2, h: 2 }
export const NOTE_HIDDEN_CANARY = 'kanarya-gizli-not'
export const NOTE_UPDATED_AT = '2026-10-05T05:55:17.000Z'
export const NOTES: MatchNote[] = [
  { matchId: byHome('Kuzey Yıldızı').id, text: 'Kadro haberi maçtan önce bekleniyor.\nİki oyuncu sakat.', image: NOTE_IMAGE, publish: true, updatedAt: NOTE_UPDATED_AT },
  { matchId: byHome('Doğu Gençlik').id, text: `İç not: ${NOTE_HIDDEN_CANARY}`, image: NOTE_HIDDEN_IMAGE, publish: false, updatedAt: NOTE_UPDATED_AT },
  { matchId: byHome('Dünkü Ev').id, text: 'Dünkü maç için kısa not.', publish: true, updatedAt: NOTE_UPDATED_AT },
]
export const dayNotes = (date: string): MatchNote[] => NOTES.filter((n) => dayMatches(date).some((m) => m.id === n.matchId))

// ---------------------------------------------------------------- öne çıkan veriler (paket sürümü 19)

/** Sentetik lig özeti: yalnızca fikstür ligi, ilk 30 dk attığı / yediği gol payı dağılımı */
export const STAT_LINE_SUMMARY: LeagueSummary = { computedOn: '2026-10-01', leagues: { [LEAGUE]: { matches: 300, metrics: { first30_scored: { mean: 26, p10: 16, p90: 36, teams: 60 }, first30_conceded: { mean: 26, p10: 16, p90: 36, teams: 60 } } } } }
/**
 * Öne çıkan veri satırı üreten takım verisi: maç başına 3 satır (ev attığı 13/32, ev yediği 14/30, deplasman attığı
 * 14/30; hepsi "· lig ort. %26" ile). YALNIZCA öne çıkan veriler girdisinde,
 * STAT_LINE_HOMES'taki maçlara verilir; maç kaydına, takım bölümüne ve diğer testlere girmez.
 */
export const STAT_LINE_EXTRAS: MatchTeamExtras = { at: TEAM_DATA_AT, home: { first30: { scored: { goals: 13, total: 32, percent: 41 }, conceded: { goals: 14, total: 30, percent: 47 } } }, away: { first30: { scored: { goals: 14, total: 30, percent: 47 } } } }
/** Bu ev sahiplerinin maçlarına STAT_LINE_EXTRAS verilir (listelenen ve listelenmeyen maçlar birlikte) */
export const STAT_LINE_HOMES: readonly string[] = ['Kuzey Yıldızı']
/** Günün öne çıkan veriler girdisi: admin'deki yolla (statLineInputsOf), sentetik özet ve satır verisiyle */
export const statLineInputs = (date: string, homes: readonly string[] = STAT_LINE_HOMES) =>
  statLineInputsOf(
    dayMatches(date).map((m) => (homes.includes(m.home) ? { ...m, teamExtras: STAT_LINE_EXTRAS } : m)),
    LEAGUE_SNAPSHOTS,
    TEAM_ALIASES,
    STAT_LINE_SUMMARY,
    TEAM_LISTS,
    [],
  )

/** teamLogos: yayındaki logo şalteri (varsayılan açık; kapalıyken logo adresleri pakete girmez) */
/** statLines: "Üyeye öne çıkan veriler gönder" (varsayılan açık; kapalıyken günlerde anahtar yok) */
export const memberInput = ({ teamLogos = true, statLines = true, ...overrides }: Partial<MemberPayloadInput> & { teamLogos?: boolean; statLines?: boolean } = {}): MemberPayloadInput => ({
  n: 7,
  publishedAt: PUBLISHED_AT,
  texts: { disclaimer: 'Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+', account: 'Hesap kişiye özeldir, paylaşılamaz.' },
  thresholds: THRESHOLDS,
  marketConflictLimit: MARKET_LIMIT,
  days: [DAY, PREVIOUS_DAY].map((date) => ({ date, matches: dayMatches(date), results: RESULTS.filter((r) => dayMatches(date).some((m) => m.id === r.matchId)), highlights: dayHighlights(date).map(highlightInputOf), ai: aiInputsOf(dayMatches(date), dayVerdicts(date)).inputs, notes: memberNoteInputs(dayNotes(date)), teams: memberTeamInputs(dayMatches(date), TEAM_LISTS, [], { logos: teamLogos }), ...(statLines && { statLines: statLineInputs(date) }) })),
  leagueTables: LEAGUE_TABLES,
  leagueTableSnapshots: LEAGUE_SNAPSHOTS,
  teamAliases: TEAM_ALIASES,
  picks: PICKS,
  shared: SHARED,
  streak: STREAK_INPUT,
  ...overrides,
})
