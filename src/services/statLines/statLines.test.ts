import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { H2hSummary, MatchTeamExtras, TeamApiStats, TeamExtra } from '../../types'
import { STAT_STORY_DISCLAIMER, STAT_STORY_NOTE } from '../image/statLinesStory'
import type { CardFacts } from './cardOverlap'
import { isLeagueSummary, LEAGUE_METRICS, parseLeagueSummary, type LeagueSummaryEntry } from './leagueSummary'
import {
  byKickoff,
  dayStatLines,
  fractionOf,
  h2hTexts,
  last5Text,
  lineCopyText,
  matchCopyText,
  matchStatLines,
  MAX_LINES_PER_DAY,
  MAX_LINES_PER_MATCH,
  percentOf,
  percentOfAcc,
  STAT_LINE_KINDS,
  STAT_LINES_COPY_NOTE,
  STAT_LINES_DISCLAIMER,
  STAT_LINES_EMPTY,
  standsOut,
  statLinesAllNote,
  statLinesLimitNote,
  type StatLineInput,
} from './statLines'

// "ÖNE ÇIKAN VERİLER" satır üreticisi: eşik altı / üstü, n eksik, lig özeti yok, sıfır bölme, sıralama, yasak sözcük.

interface SideSpec {
  n?: number | null
  over25?: number | null
  btts?: number | null
  cs?: number | null
  fhScored?: number | null
  fhConceded?: number | null
  scored15?: (number | null)[]
  conceded15?: (number | null)[]
  homeScored?: number
  awayScored?: number
}
/** Lig ortalamasına yakın, hiçbir satır üretmeyen değerler (n = 10) */
const NEUTRAL: SideSpec = { n: 10, over25: 5, btts: 5, cs: 3, fhScored: 50, fhConceded: 45, scored15: [2, 2, 2, 2, 2, 3], conceded15: [2, 2, 2, 2, 2, 3], homeScored: 8, awayScored: 6 }

function statsOf(spec: SideSpec): TeamApiStats {
  const s = { ...NEUTRAL, ...spec }
  const rates = { played: s.n ?? null, over25: { count: s.over25 ?? null, percent: null }, btts: { count: s.btts ?? null, percent: null }, cleanSheet: { count: s.cs ?? null, percent: null } }
  const fh = { failedToScorePct: null, cleanSheetPct: null, scoredPct: s.fhScored ?? null, concededPct: s.fhConceded ?? null, scoredAvg: null, concededAvg: null, scored: null, conceded: null }
  const m15 = { recorded: 20, scored: s.scored15!, conceded: s.conceded15! }
  return {
    homeAway: { home: { played: 10, scored: s.homeScored!, conceded: 9, source: 'table' }, away: { played: 10, scored: s.awayScored!, conceded: 9, source: 'table' } },
    firstHalf: { overall: fh, home: fh, away: fh },
    minutes15: { buckets: ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90'], overall: m15, home: m15, away: m15 },
    rates: { overall: rates, home: rates, away: rates },
    homeForm: null,
    awayForm: null,
  }
}

const spread = (mean: number, p10: number, p90: number) => ({ mean, p10, p90, teams: 60 })
const SUMMARY: LeagueSummaryEntry = {
  matches: 1000,
  metrics: {
    first30_scored: spread(29, 20, 37),
    first30_conceded: spread(29, 20, 37),
    home_over25: spread(52, 35, 68),
    away_over25: spread(52, 35, 68),
    home_btts: spread(53, 38, 68),
    away_btts: spread(53, 38, 68),
    home_cs: spread(30, 15, 45),
    away_cs: spread(22, 8, 38),
    home_fh_scored: spread(50, 33, 66),
    away_fh_scored: spread(41, 25, 59),
    home_fh_conceded: spread(41, 26, 57),
    away_fh_conceded: spread(50, 33, 67),
    top15_share: spread(25, 21, 30),
  },
}

function input(home: SideSpec = {}, away: SideSpec = {}, extra: { home?: Partial<TeamExtra>; away?: Partial<TeamExtra>; h2h?: H2hSummary; time?: string; id?: string; last5?: StatLineInput['last5']; summary?: LeagueSummaryEntry | null } = {}): StatLineInput {
  const teamExtras: MatchTeamExtras = {
    at: '2026-12-21T06:00:00.000Z',
    home: { stats: statsOf(home), ...extra.home },
    away: { stats: statsOf(away), ...extra.away },
    ...(extra.h2h ? { h2h: extra.h2h } : {}),
  }
  const id = extra.id ?? 'A'
  return {
    match: { id: `2026-12-21|${id}|B`, date: '2026-12-21', time: extra.time ?? '20:00', league: 'Testland · Deneme Ligi', home: `Ev ${id}`, away: `Dep ${id}`, teamExtras },
    last5: extra.last5 ?? { home: null, away: null },
    summary: extra.summary === undefined ? SUMMARY : extra.summary,
  }
}
const texts = (i: StatLineInput) => matchStatLines(i).map((l) => l.text)
const kinds = (i: StatLineInput) => matchStatLines(i).map((l) => l.kind)

describe('Türkçe yüzde eki', () => {
  it('iyelik eki sayının okunuşuna göre', () => {
    expect([41, 40, 30, 25, 50, 60, 62, 3, 4, 6, 9, 10, 20, 70, 80, 90, 100, 0, 13].map(percentOf)).toEqual([
      "%41'i", "%40'ı", "%30'u", "%25'i", "%50'si", "%60'ı", "%62'si", "%3'ü", "%4'ü", "%6'sı", "%9'u", "%10'u", "%20'si", "%70'i", "%80'i", "%90'ı", "%100'ü", "%0'ı", "%13'ü",
    ])
    expect(percentOf(40.6)).toBe("%41'i")
    expect([40, 50, 41, 30, 100, 6].map(percentOfAcc)).toEqual(["%40'ını", "%50'sini", "%41'ini", "%30'unu", "%100'ünü", "%6'sını"])
  })
})

describe('lig dağılımı koşulu', () => {
  const s = spread(29, 20, 37)
  it('üst / alt %10 VE en az 8 puan sapma', () => {
    expect(standsOut(37, s)).toBe(true)
    expect(standsOut(36.9, s)).toBe(false) // %10'a girmiyor
    expect(standsOut(20, s)).toBe(true) // alt %10 ve sapma 9
    expect(standsOut(21, s)).toBe(false) // alt %10 değil
  })
  it('sapma 8 puandan azsa satır yok (dar dağılım)', () => {
    const narrow = spread(25, 22, 30)
    expect(standsOut(31, narrow)).toBe(false) // üst %10, sapma 6
    expect(standsOut(33, narrow)).toBe(true)
    expect(standsOut(17, narrow)).toBe(true)
    expect(standsOut(NaN, narrow)).toBe(false)
    expect(standsOut(40, undefined)).toBe(false)
  })
})

describe('tek tek türler: eşik altı / üstü ve n', () => {
  it('nötr değerlerde hiçbir satır yok ("veri az" da yazılmaz)', () => {
    expect(texts(input())).toEqual([])
  })

  it('1) ilk 30 dk gol payı: üstte satır, toplam gol < 15 ya da sapma azsa yok', () => {
    const f = (goals: number, total: number) => ({ first30: { scored: { goals, total, percent: Math.round((100 * goals) / total) } } })
    expect(texts(input({}, {}, { home: f(13, 32) }))).toEqual(["Ev A: attığı golün %41'i ilk 30 dk'da (13/32) · lig ort. %29"])
    expect(texts(input({}, {}, { home: f(7, 14) }))).toEqual([]) // toplam gol 14 < 15
    expect(texts(input({}, {}, { home: f(11, 32) }))).toEqual([]) // %34: üst %10 değil
    expect(texts(input({}, {}, { away: { first30: { conceded: { goals: 2, total: 20, percent: 10 } } } }))).toEqual(["Dep A: yediği golün %10'u ilk 30 dk'da (2/20) · lig ort. %29"])
    expect(texts(input({}, {}, { home: f(16, 15) }))).toEqual([]) // tutarsız
  })

  it('2) ev / dep 2.5 ÜST ve KG VAR: n ≥ 8, üst / alt %10 ve 8 puan', () => {
    expect(texts(input({ over25: 8 }))).toEqual(['Ev A evinde: 2.5 ÜST biten maç %80 (8/10) · lig ort. %52'])
    expect(texts(input({}, { btts: 2 }))).toEqual(['Dep A deplasmanda: KG VAR biten maç %20 (2/10) · lig ort. %53'])
    expect(texts(input({ n: 7, over25: 7 }))).toEqual([]) // n < 8
    expect(texts(input({ n: null, over25: 8 }))).toEqual([]) // n eksik
    expect(texts(input({ over25: null }))).toEqual([]) // sayı eksik
    expect(texts(input({ over25: 11 }))).toEqual([]) // sayı > n
    expect(texts(input({ over25: 6 }))).toEqual([]) // %60: dağılımın içinde
  })

  it('3) gol yemediği maç', () => {
    expect(texts(input({ cs: 6 }))).toEqual(['Ev A evinde: gol yemediği maç %60 (6/10) · lig ort. %30'])
    expect(texts(input({}, { cs: 0 }))).toEqual(['Dep A deplasmanda: gol yemediği maç %0 (0/10) · lig ort. %22'])
    expect(texts(input({ n: 7, cs: 0 }))).toEqual([])
  })

  it('4) ilk yarıda gol attığı / yediği maç', () => {
    expect(texts(input({ fhScored: 80 }))).toEqual(['Ev A evinde: ilk yarıda gol attığı maç %80 (8/10) · lig ort. %50'])
    expect(texts(input({}, { fhConceded: 20, fhScored: 41 }))).toEqual(['Dep A deplasmanda: ilk yarıda gol yediği maç %20 (2/10) · lig ort. %50'])
    // pay yüzde × n / 100; 8 maçta %25 → 2/8, %38 → 3/8; geri hesapta aynı yüzdeyi vermeyen pay uydurulmaz
    expect([fractionOf(25, 8), fractionOf(38, 8), fractionOf(63, 8), fractionOf(0, 9), fractionOf(100, 9), fractionOf(30, 8)]).toEqual(['2/8', '3/8', '5/8', '0/9', '9/9', '8 maç'])
    expect(texts(input({ fhScored: null }))).toEqual([])
    expect(texts(input({ n: 7, fhScored: 90 }))).toEqual([])
  })

  it('5) en yoğun 15 dk dilimi: toplam gol ≥ 15, sıfır gol bölme hatası yok', () => {
    const line = texts(input({ scored15: [1, 1, 1, 1, 1, 8], conceded15: [1, 1, 1, 1, 1, 2] }))
    expect(line).toEqual(["Ev A: maçlarındaki gollerin %50'si 76–90 dk diliminde (10/20) · en yoğun dilim lig ort. %25"])
    expect(texts(input({ scored15: [0, 0, 0, 0, 0, 7], conceded15: [0, 0, 0, 0, 0, 7] }))).toEqual([]) // 14 gol
    expect(texts(input({ scored15: [0, 0, 0, 0, 0, 0], conceded15: [0, 0, 0, 0, 0, 0] }))).toEqual([]) // sıfır gol
    expect(texts(input({ scored15: [1, null, 1, 1, 1, 8] }))).toEqual([]) // eksik dilim
    // eşitlikte erken dilim
    expect(texts(input({ scored15: [8, 0, 0, 0, 0, 8], conceded15: [0, 0, 0, 0, 0, 0] }))[0]).toContain('0–15 dk')
  })

  it('6) golcü payı: ≥ %40 ve takım golü ≥ 15', () => {
    const sc = (goals: number) => ({ scorers: [{ name: 'Ali Veli Yılmaz', goals, apps: 15, lastMatch: null }] })
    // takım golü 14 < 15: satır yok
    expect(texts(input({}, {}, { home: sc(6) }))).toEqual([])
    expect(texts(input({ homeScored: 10, awayScored: 10 }, {}, { home: sc(8) }))).toEqual(["A. Yılmaz, Ev A takımının lig gollerinin %40'ını attı (8/20)"])
    expect(texts(input({ homeScored: 10, awayScored: 10 }, {}, { home: sc(7) }))).toEqual([]) // %35
    expect(texts(input({ homeScored: 10, awayScored: 10 }, {}, { home: sc(21) }))).toEqual([]) // tutarsız
  })

  it('7) son 5 maç: yalnız 5 maç tam doluysa sabit kalıplar', () => {
    expect(['WWWWW', 'LLLLL', 'DDDDD', 'WDWDW', 'DLLDL', 'WDLWW', 'WWWW', '', null].map(last5Text)).toEqual([
      'son 5 maçının hepsini kazandı',
      'son 5 maçının hepsini kaybetti',
      'son 5 maçının hepsi berabere bitti',
      '5 maçtır yenilmiyor',
      '5 maçtır kazanamıyor',
      null,
      null,
      null,
      null,
    ])
    expect(texts(input({}, {}, { last5: { home: 'WWDWW', away: 'LDLLD' } }))).toEqual(['Ev A: 5 maçtır yenilmiyor', 'Dep A: 5 maçtır kazanamıyor'])
  })

  it('8) H2H: en az 3 maç, hepsinde aynı yön; n < 3 ya da tutarsızsa yok', () => {
    const h = (o: Partial<H2hSummary>): H2hSummary => ({ matches: 4, homeWins: 2, draws: 1, awayWins: 1, goals: 10, over25: 2, btts: 2, first: '2022-01-01T00:00:00.000Z', last: '2025-01-01T00:00:00.000Z', ...o })
    expect(h2hTexts(h({ over25: 4, btts: 4 }), 'X', 'Y')).toEqual(['Son 4 karşılaşma: hepsi 2.5 ÜST bitti (4/4)', 'Son 4 karşılaşma: hepsinde iki takım da gol attı (4/4)'])
    expect(h2hTexts(h({ homeWins: 4, draws: 0, awayWins: 0 }), 'X', 'Y')).toEqual(['Son 4 karşılaşma: hepsini X kazandı (4/4)'])
    expect(h2hTexts(h({ over25: 0, btts: 0 }), 'X', 'Y')).toEqual(['Son 4 karşılaşma: hiçbiri 2.5 ÜST bitmedi (0/4)', 'Son 4 karşılaşma: hiçbirinde iki takım birden gol atmadı (0/4)'])
    expect(h2hTexts(h({ matches: 2, homeWins: 2, draws: 0, awayWins: 0, over25: 2 }), 'X', 'Y')).toEqual([])
    expect(h2hTexts(h({ over25: 5 }), 'X', 'Y')).toEqual([])
    expect(h2hTexts(undefined, 'X', 'Y')).toEqual([])
  })
})

describe('lig özeti yok', () => {
  it('dağılıma dayanan türler (1–5) yok; golcü, son 5 ve H2H yine üretilir', () => {
    const i = input({ over25: 9, cs: 0, homeScored: 10, awayScored: 10 }, {}, { summary: null, last5: { home: 'WWWWW', away: null }, home: { scorers: [{ name: 'Tek', goals: 9, apps: 15, lastMatch: null }] } })
    expect(kinds(i)).toEqual(['scorer', 'last5'])
    expect(kinds({ ...i, summary: { matches: 10, metrics: {} } })).toEqual(['scorer', 'last5'])
  })
})

describe('sıralama ve sınırlar (tarafsız, belirlenimci)', () => {
  it('maç içinde sabit tür sırası ve en çok 3 satır', () => {
    const i = input({ over25: 9, btts: 9, cs: 0, fhScored: 90 }, {}, { last5: { home: 'WWWWW', away: 'LLLLL' } })
    const k = kinds(i)
    expect(k).toHaveLength(MAX_LINES_PER_MATCH)
    expect(k).toEqual(['sideRate', 'sideRate', 'cleanSheet'])
    const order = STAT_LINE_KINDS.indexOf.bind(STAT_LINE_KINDS)
    expect([...k].sort((a, b) => order(a) - order(b))).toEqual(k)
  })

  it('3 sınırında seçim: önce kartta hiç yazmayan, sonra kısmen, en sonda aynen yazan; kalanlar sabit tür sırasıyla', () => {
    const first30 = { scored: { goals: 13, total: 32, percent: 41 }, conceded: { goals: 14, total: 30, percent: 47 } }
    const card: CardFacts = {
      team: { home: { first30For: first30.scored, first30Against: first30.conceded, over25: { hits: 9, played: 20, percent: 45 }, cleanSheet: { hits: 1, played: 20, percent: 5 } } },
      form: { home: { last: 'WWWWW', cs: 5 }, away: null },
    }
    // Üretilen: 2 × ilk 30 dk (aynen), 2.5 ÜST (kısmen), KG VAR (hiç), gol yemediği (kısmen), ilk yarı (hiç), son 5 (aynen)
    const make = (spec: SideSpec) => ({ ...input(spec, {}, { home: { first30 }, last5: { home: 'WWWWW', away: null } }), card })
    const heads = (i: StatLineInput) => matchStatLines(i).map((l) => `${l.kind} ${l.text.split(': ')[1].split(' %')[0]}`)
    // Kart bilgisi yokken eski sıra
    expect(heads({ ...make({ over25: 9, btts: 9, cs: 0, fhScored: 90 }), card: undefined })).toEqual(["first30 attığı golün", "first30 yediği golün", 'sideRate 2.5 ÜST biten maç'])
    // İki "hiç" + eşitlikte tür sırasıyla ilk "kısmen" (2.5 ÜST, gol yemediğinden önce)
    expect(heads(make({ over25: 9, btts: 9, cs: 0, fhScored: 90 }))).toEqual(['sideRate 2.5 ÜST biten maç', 'sideRate KG VAR biten maç', 'firstHalf ilk yarıda gol attığı maç'])
    // Yer kalırsa aynen yazan satır silinmez: son yeri tür sırasındaki ilk "aynen" satır alır ve başta gösterilir
    expect(heads(make({ btts: 9, fhScored: 90 }))).toEqual(['first30 attığı golün', 'sideRate KG VAR biten maç', 'firstHalf ilk yarıda gol attığı maç'])
    // Hepsi aynen ve sınırın içinde: üçü de kalır
    expect(heads(make({}))).toEqual(['first30 attığı golün', 'first30 yediği golün', 'last5 son 5 maçının hepsini kazandı'])
    // Çıktıda yalnızca tür ve metin
    for (const line of matchStatLines(make({ btts: 9 }))) expect(Object.keys(line)).toEqual(['kind', 'text'])
  })

  it('maçlar saat sırasıyla; girdi sırası sonucu değiştirmez; satırsız maç yok', () => {
    const a = input({ over25: 9 }, {}, { id: 'A', time: '21:00' })
    const b = input({ cs: 0 }, {}, { id: 'B', time: '13:30' })
    const c = input({}, {}, { id: 'C', time: '10:00' }) // satırsız
    const d = input({ fhScored: 90 }, {}, { id: 'D' })
    d.match.time = undefined // saatsiz: sonda
    const r1 = dayStatLines([a, b, c, d])
    const r2 = dayStatLines([d, c, b, a])
    expect(r1).toEqual(r2)
    expect(r1.matches.map((m) => m.match.id.split('|')[1])).toEqual(['B', 'A', 'D'])
    expect(r1.truncatedFrom).toBeNull()
    expect([a, b].map((x) => x.match).sort(byKickoff)[0].time).toBe('13:30')
  })

  it('günde en çok 12 satır: erken maçlar kalır ve kesilme bildirilir', () => {
    const many = Array.from({ length: 6 }, (_, i) => input({ over25: 9, btts: 9, cs: 0 }, {}, { id: `M${i}`, time: `1${i}:00` }))
    const r = dayStatLines(many)
    expect(r.matches.reduce((n, m) => n + m.lines.length, 0)).toBe(MAX_LINES_PER_DAY)
    expect(r.matches.map((m) => m.match.time)).toEqual(['10:00', '11:00', '12:00', '13:00'])
    expect(r.truncatedFrom).toBe(18)
    expect(statLinesLimitNote(12, 18)).toContain('12')
    expect(dayStatLines([])).toEqual({ matches: [], truncatedFrom: null })
  })

  it('sınırsız çağrı (admin "Tümünü göster"): bütün satırlar saat sırasıyla, maç başına en çok 3; ilk 12 varsayılan görünümle aynı', () => {
    // 70 maç, karışık girdi sırası; her maç 3'ten çok satır üretebilecek veriyle
    const many = Array.from({ length: 70 }, (_, i) => input({ over25: 9, btts: 9, cs: 0, fhScored: 90 }, {}, { id: `M${i}`, time: `${10 + (i % 12)}:${10 + (i % 50)}` }))
    const all = dayStatLines(many, Infinity)
    const flat = (d: typeof all) => d.matches.flatMap((m) => m.lines.map((l) => `${m.match.id} ${l.text}`))
    expect(all.truncatedFrom).toBeNull()
    expect(all.matches).toHaveLength(70)
    expect(flat(all)).toHaveLength(210)
    expect(all.matches.every((m) => m.lines.length === MAX_LINES_PER_MATCH)).toBe(true)
    const times = all.matches.map((m) => m.match.time)
    expect(times).toEqual([...times].sort())
    const limited = dayStatLines(many)
    expect(limited.truncatedFrom).toBe(210)
    expect(flat(limited)).toEqual(flat(all).slice(0, MAX_LINES_PER_DAY))
  })

  it('kopya metinleri: maç adı, satır ve sabit dipnot', () => {
    const i = input({ over25: 9 })
    const [line] = matchStatLines(i)
    expect(lineCopyText(i.match, line)).toBe(`Ev A – Dep A: ${line.text}\n${STAT_LINES_COPY_NOTE}`)
    expect(matchCopyText(i.match, [line])).toBe(`Ev A – Dep A\n• ${line.text}\n${STAT_LINES_COPY_NOTE}`)
  })
})

describe('lig özeti dosyası', () => {
  const file = { tur: 'gollazim-lig-ozeti', surum: 1, hesap: '2026-12-21', ligler: { 'Testland · Deneme Ligi': { mac: 900, metrikler: { home_over25: { ort: 52, p10: 35, p90: 68, takim: 60 }, away_cs: { ort: 90, p10: 10, p90: 20, takim: 3 } } } } }
  it('geçerli metrikler okunur, bozuk metrik atlanır', () => {
    const s = parseLeagueSummary(file)
    expect(s.computedOn).toBe('2026-12-21')
    expect(s.leagues['Testland · Deneme Ligi']).toEqual({ matches: 900, metrics: { home_over25: { mean: 52, p10: 35, p90: 68, teams: 60 } } })
    expect(isLeagueSummary(s)).toBe(true)
    expect(isLeagueSummary({ computedOn: 'x', leagues: { a: { matches: 1, metrics: { home_cs: { mean: 'x' } } } } })).toBe(false)
    expect(LEAGUE_METRICS).toContain('top15_share')
  })
  it('yanlış tür, sürüm ya da boş lig hatası', () => {
    expect(() => parseLeagueSummary({ ...file, tur: 'baska' })).toThrow(/lig özeti değil/)
    expect(() => parseLeagueSummary({ ...file, surum: 2 })).toThrow(/sürümü/)
    expect(() => parseLeagueSummary({ ...file, ligler: {} })).toThrow(/kullanılabilir lig yok/)
    expect(() => parseLeagueSummary(null)).toThrow()
  })
})

// ---------------------------------------------------------------- yasak sözcük taraması

/** Şablon metinlerinde yasak sözcükler (sözcük başında, Türkçe harflerle; büyük/küçük harf duyarsız) */
const FORBIDDEN = /(^|[^\p{L}])(tahmin|öneri|banko|oynanabilir|güçlü|favori|avantaj|value|oran|odds|kupon|bahis)/iu
/** Yalnızca bu sabit uyarı ve dipnot metinlerinde izinli (görselin sabit alt bloğu dahil) */
const ALLOWED_FIXED = [STAT_LINES_DISCLAIMER, STAT_LINES_COPY_NOTE, STAT_STORY_NOTE, STAT_STORY_DISCLAIMER]

/** Kaynak dosyadaki dize sabitleri ve JSX metin düğümleri */
function templateTexts(source: string, jsx: boolean): string[] {
  const out: string[] = []
  for (const m of source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) out.push(m[1] ?? m[2] ?? m[3] ?? '')
  if (jsx) for (const m of source.matchAll(/>([^<>{}=]*[\p{L}][^<>{}=]*)</gu)) out.push(m[1])
  return out
}

describe('yasak sözcük taraması', () => {
  const files = ['src/services/statLines/statLines.ts', 'src/components/StatLinesPanel.tsx', 'src/services/image/statLinesStory.ts']
  it('tarayıcı yasak sözcüğü yakalar (kendi denetimi)', () => {
    for (const w of ['Tahmin', 'öneri', 'Banko', 'oynanabilir', 'GÜÇLÜ', 'favori', 'avantajlı', 'value', 'oranı', 'Odds', 'kupon', 'bahis']) expect(FORBIDDEN.test(`x ${w} y`), w).toBe(true)
    for (const w of ['karşılaşma', 'ortalama', 'koranı']) expect(FORBIDDEN.test(w), w).toBe(false)
  })

  it('sabit metinler dışında tüm şablon metinleri temiz', () => {
    for (const file of files) {
      const src = readFileSync(join(process.cwd(), file), 'utf8')
      const bad = templateTexts(src, file.endsWith('.tsx')).filter((t) => !ALLOWED_FIXED.includes(t) && FORBIDDEN.test(t))
      expect(bad, file).toEqual([])
    }
  })

  it('üretilen satırlar ve sekme metinleri temiz (her tür ayrı girdiyle)', () => {
    const h2h: H2hSummary = { matches: 3, homeWins: 3, draws: 0, awayWins: 0, goals: 12, over25: 3, btts: 3, first: '2023-01-01T00:00:00.000Z', last: '2025-01-01T00:00:00.000Z' }
    const cases = [
      input({}, {}, { home: { first30: { scored: { goals: 15, total: 30, percent: 50 }, conceded: { goals: 2, total: 20, percent: 10 } } } }),
      input({ over25: 9, btts: 1 }, { over25: 1, btts: 9 }),
      input({ cs: 0 }, { cs: 8 }),
      input({ fhScored: 90, fhConceded: 10 }),
      input({ scored15: [1, 1, 1, 1, 1, 9] }),
      input({ homeScored: 10, awayScored: 10 }, {}, { home: { scorers: [{ name: 'Bir Oyuncu', goals: 10, apps: 15, lastMatch: null }] } }),
      input({}, {}, { last5: { home: 'WWWWW', away: 'DLDLL' } }),
      input({}, {}, { h2h }),
    ]
    const lines = cases.flatMap((i) => matchStatLines(i))
    expect(new Set(lines.map((l) => l.kind))).toEqual(new Set(STAT_LINE_KINDS))
    for (const t of [...lines.map((l) => l.text), STAT_LINES_EMPTY, statLinesLimitNote(12, 20), statLinesAllNote(20)]) expect(FORBIDDEN.test(t), t).toBe(false)
  })
})

describe('lig özeti yedekte', () => {
  it('yüklendiyse yedeğe yazılır, yüklenmediyse alan yok; yedek denetimi iki hâli de kabul eder', async () => {
    const { assembleBackup, isBackupFile } = await import('../data/backupFormat')
    const ligOzeti = parseLeagueSummary({ tur: 'gollazim-lig-ozeti', surum: 1, hesap: '2026-12-21', ligler: { L: { mac: 10, metrikler: { home_cs: { ort: 30, p10: 15, p90: 45, takim: 20 } } } } })
    const base = { uploads: [], matches: [], results: [], picks: [], thresholds: {} as never }
    const withSummary = assembleBackup({ ...base, ligOzeti }, new Date('2026-12-21T10:00:00Z'))
    const without = assembleBackup(base, new Date('2026-12-21T10:00:00Z'))
    expect(withSummary.ligOzeti).toEqual(ligOzeti)
    expect('ligOzeti' in without).toBe(false)
    expect(isBackupFile(withSummary)).toBe(true)
    expect(isBackupFile(without)).toBe(true)
    expect(isBackupFile({ ...without, ligOzeti: 'bozuk' })).toBe(false)
  })
})
