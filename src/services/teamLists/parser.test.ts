import { describe, expect, it } from 'vitest'
import { makeMatch } from '../analysis/testUtils'
import { BIG3_NAMES } from './__fixtures__/big3Names'
import { CLEAN_SHEET_PL, CLEAN_SHEET_PL_EN_20, CLEAN_SHEET_PL_EN_REAL, OVER25_PL, PL_CSV_TEAMS, SHOTS_PL } from './__fixtures__/premierLeague'
import { matchListing, rowMatches } from './matching'
import { noteLine, teamNotes } from './notes'
import { cleanTeamName, IMAGE_ALT_WORDS, isHeaderLine, parseTeamList, sameTeamName, shareDistinctiveWord } from './parser'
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

describe('gerçek sayfa kopyası (İngilizce, "Ad Badge" + bağlantı)', () => {
  it('kullanıcının verdiği 7 satır: hepsi okunur, "birden çok ad" yok, başlık geçilir', () => {
    const parsed = parseTeamList(CLEAN_SHEET_PL_EN_REAL, 'cleanSheet')
    expect(parsed.skipped).toEqual([])
    expect(parsed.headerLine).toBe(1)
    expect(parsed.rows).toEqual([
      { team: 'Brighton & Hove Albion FC', played: 13, hits: 8, percent: 62 },
      { team: 'Arsenal FC', played: 13, hits: 7, percent: 54 },
      { team: 'Tottenham Hotspur FC', played: 12, hits: 6, percent: 50 },
      { team: 'AFC Bournemouth', played: 13, hits: 5, percent: 38 },
      { team: 'Liverpool FC', played: 13, hits: 5, percent: 38 },
      { team: 'Hull City AFC', played: 13, hits: 4, percent: 31 },
      { team: 'Ipswich Town FC', played: 13, hits: 0, percent: 0 },
    ])
  })

  it('20 satır aynı biçimde: 20/20 okunur, 20/20 verideki takıma bağlanır; Türkçe kopyayla aynı sonuç', () => {
    const parsed = parseTeamList(CLEAN_SHEET_PL_EN_20, 'cleanSheet')
    expect(parsed.skipped).toEqual([])
    expect(parsed.rows).toHaveLength(20)
    expect(parsed.rows).toEqual(parseTeamList(CLEAN_SHEET_PL, 'cleanSheet').rows)
    const matched = rowMatches(toList('cleanSheet', CLEAN_SHEET_PL_EN_20), PL_CSV_TEAMS, [])
    expect(matched.filter((m) => m.csvTeam === null)).toEqual([])
    expect(new Set(matched.map((m) => m.csvTeam)).size).toBe(20)
  })

  it('düz tablo ve tek boşluklu kopyası da aynı satırları verir', () => {
    const expected = parseTeamList(CLEAN_SHEET_PL_EN_20, 'cleanSheet').rows
    const tabs = CLEAN_SHEET_PL_EN_20.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/ {2,}/g, '\t')
    expect(parseTeamList(tabs, 'cleanSheet').rows).toEqual(expected)
    const single = parseTeamList(singleSpaces(CLEAN_SHEET_PL_EN_20), 'cleanSheet')
    expect(single.skipped).toEqual([])
    expect(single.rows).toEqual(expected)
  })

  it('diğer ekler de (büyük/küçük harf duyarsız): Crest, Rozet, Amblem, logo, BADGE', () => {
    for (const alt of ['Crest', 'Rozet', 'Amblem', 'logo', 'BADGE', 'Emblem']) {
      const text = `1    Arsenal FC ${alt}    [Arsenal FC](https://footystats.org/clubs/arsenal-fc-59)    13    7    54%    50%    57%`
      const parsed = parseTeamList(text, 'cleanSheet')
      expect(parsed.skipped, alt).toEqual([])
      expect(parsed.rows[0].team, alt).toBe('Arsenal FC')
    }
    expect(IMAGE_ALT_WORDS).toEqual(expect.arrayContaining(['logo', 'badge', 'crest', 'rozet', 'amblem']))
  })

  it('şut tablosu İngilizce sayfadan: "Team/MP/Shots/Goals" başlığı ve "Ad Badge" bağlantısı', () => {
    const text = ['#    Team    MP    Shots    Goals    Home    Away', '1    [Brighton & Hove Albion Badge Brighton & Hove Albion](https://footystats.org/clubs/brighton-hove-albion-fc-209)    13    171    26    92    79'].join('\n')
    const parsed = parseTeamList(text, 'shots')
    expect(parsed).toMatchObject({ headerLine: 1, skipped: [], rows: [{ team: 'Brighton & Hove Albion', played: 13, shots: 171, goals: 26 }] })
  })
})

describe('ad temizliği ve aynı takım kuralı', () => {
  it('sondaki ek sözcük silinir; ad içindeki benzer harf dizileri dokunulmaz', () => {
    expect(cleanTeamName('Arsenal FC Badge')).toBe('Arsenal FC')
    expect(cleanTeamName('Arsenal FC badge')).toBe('Arsenal FC')
    expect(cleanTeamName('Arsenal Crest Arsenal')).toBe('Arsenal')
    expect(cleanTeamName('FC Armavir')).toBe('FC Armavir')
    expect(cleanTeamName('Logroñés')).toBe('Logroñés')
    expect(cleanTeamName('Crestwood United')).toBe('Crestwood United')
  })

  it('eşit ya da ön ek: tek takım; gerçekten farklı iki ad: "birden çok ad"', () => {
    expect(sameTeamName('Arsenal FC', 'Arsenal')).toBe(true)
    expect(sameTeamName('Brighton & Hove Albion FC', 'Brighton and Hove Albion')).toBe(true)
    expect(sameTeamName('Tottenham Hotspur FC', 'Tottenham')).toBe(true)
    expect(sameTeamName('Arsenal', 'Chelsea')).toBe(false)
    expect(sameTeamName('Manchester City', 'Manchester United')).toBe(false)
    const one = parseTeamList('1    Tottenham    [Tottenham Hotspur FC](https://x/y)    12    6    50%', 'cleanSheet')
    expect(one.rows).toEqual([{ team: 'Tottenham Hotspur FC', played: 12, hits: 6, percent: 50 }])
    // Ek sözcük olmadan iki farklı ad: "birden çok ad"
    const two = parseTeamList('1    Arsenal FC    [Chelsea FC](https://x/y)    13    7    54%', 'cleanSheet')
    expect(two.skipped[0].message).toBe('birden çok ad: Arsenal FC / Chelsea FC')
    // Ek sözcüklü hücre: alt metin + görünen ad tek takımın iki yazımı; farklı takımlara uyarsa eşleşmede belirsiz
    const marked = parseTeamList('1    Arsenal FC Badge    [Chelsea FC](https://x/y)    13    7    54%', 'cleanSheet')
    expect(marked).toMatchObject({ skipped: [], rows: [{ team: 'Chelsea FC', altTeam: 'Arsenal FC' }] })
    expect(rowMatches(toList('cleanSheet', '1    Arsenal FC Badge    [Chelsea FC](https://x/y)    13    7    54%'), ['Arsenal', 'Chelsea'], [])).toEqual([{ team: 'Chelsea FC', csvTeam: null, reason: 'ambiguous' }])
  })
})

describe('başlık satırı: Türkçe ve İngilizce tanınır, tür tahmini yapılmaz', () => {
  it.each([
    '#         Team    MP    Clean Sheets    CS%    Home    Away',
    '#    Team    MP    Over 2.5    %    Home    Away',
    '# Team MP Over 2.5',
    'Team    MP    Shots    Goals    Home    Away',
    '#         Takım    O    Gol yememeden    GYM%    Ev Sahibi    Deplasman',
    '     Takım    O    2.5 Üst    %    Ev Sahibi    Deplasman',
    'Oyuncu    O    Şutlar    Goller    Ev Sahibi    Deplasman',
  ])('%s', (line) => {
    expect(isHeaderLine(line)).toBe(true)
    expect(parseTeamList(`${line}\n1    Arsenal    13    7    54%`, 'cleanSheet')).toMatchObject({ headerLine: 1, skipped: [] })
  })

  it('veri satırı ya da takım adı başlık sayılmaz', () => {
    expect(isHeaderLine('1    Arsenal FC    13    7    54%')).toBe(false)
    expect(isHeaderLine('Ara başlık')).toBe(false)
    expect(isHeaderLine('#')).toBe(false)
  })

  it('İngilizce "Over 2.5" başlığı tek boşluklu kopyada da veri sanılmaz', () => {
    const parsed = parseTeamList(singleSpaces(OVER25_PL.replace(/^.*\n/, '#    Team    MP    Over 2.5\n')), 'over25')
    expect(parsed).toMatchObject({ headerLine: 1, skipped: [] })
    expect(parsed.rows).toHaveLength(20)
  })

  it('tür başlıktan çıkarılmaz: şut başlığıyla gelen oran satırları "cleanSheet" seçilince oran olarak okunur', () => {
    const parsed = parseTeamList('#    Team    MP    Shots    Goals\n1    Arsenal    13    7    54%', 'cleanSheet')
    expect(parsed.rows).toEqual([{ team: 'Arsenal', played: 13, hits: 7, percent: 54 }])
  })
})

describe('La Liga: alt metin uzun resmî ad, görünen ad kısa ad ("Real Racing Club de Santander Badge Racing Santander")', () => {
  const LL = 'Spain · La Liga'
  const names = BIG3_NAMES[LL]
  /** Kullanıcının verdiği 5 satır, aynen (tek boşluklu kopya) */
  const FIVE = [
    'Real Racing Club de Santander Badge Racing Santander 14 12 86% 100% 71%',
    'Club Atlético de Madrid Badge Atlético Madrid 15 11 73% 67% 78%',
    'Reial Club Deportiu Espanyol Badge RCD Espanyol 14 6 43% 43% 43%',
    'Real Club Celta de Vigo Badge Celta de Vigo 14 6 43% 50% 33%',
    'Real Club Deportivo de La Coruña Badge Deportivo La Coruña 14 6 43% 43% 43%',
  ]
  const split = (line: string) => /^(.+?) Badge (.+?) (\d+ .*)$/.exec(line)!
  /** Sekmeli düz kopya ("Uzun Ad Badge<TAB>Kısa Ad<TAB>…") */
  const tabbed = FIVE.map((l, i) => {
    const [, alt, visible, rest] = split(l)
    return [String(i + 1), `${alt} Badge`, visible, ...rest.split(' ')].join('\t')
  })
  /** Markdown kopya ("Uzun Ad Badge    [Kısa Ad](bağlantı)    …") */
  const markdown = FIVE.map((l, i) => {
    const [, alt, visible, rest] = split(l)
    return [String(i + 1), `${alt} Badge`, `[${visible}](https://footystats.org/clubs/x-${i})`, ...rest.split(' ')].join('    ')
  })
  const expected = [
    { team: 'Racing Santander', altTeam: 'Real Racing Club de Santander', played: 14, hits: 12, percent: 86 },
    { team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 15, hits: 11, percent: 73 },
    { team: 'RCD Espanyol', altTeam: 'Reial Club Deportiu Espanyol', played: 14, hits: 6, percent: 43 },
    { team: 'Celta de Vigo', altTeam: 'Real Club Celta de Vigo', played: 14, hits: 6, percent: 43 },
    { team: 'Deportivo La Coruña', altTeam: 'Real Club Deportivo de La Coruña', played: 14, hits: 6, percent: 43 },
  ]

  for (const [label, lines] of [['tek boşluklu', FIVE], ['sekmeli', tabbed], ['markdown bağlantılı', markdown]] as const) {
    it(`${label}: 5 satır okunur, uyarı yok, verideki 5 takıma eşleşir (takma adsız ve eski takma adlarla)`, () => {
      const parsed = parseTeamList(lines.join('\n'), 'cleanSheet')
      expect(parsed.skipped).toEqual([])
      expect(parsed.rows).toEqual(expected)
      const list = { league: LL, rows: parsed.rows }
      const csvOf = (aliases: Parameters<typeof rowMatches>[2]) => rowMatches(list, names.csv, aliases).map((m) => m.csvTeam)
      const want = ['Racing Santander', 'Atlético Madrid', 'RCD Espanyol', 'Celta de Vigo', 'Deportivo La Coruña']
      expect(csvOf([])).toEqual(want)
      expect(csvOf(names.aliases.map(([csvTeam, tableTeam]) => ({ id: `${LL}|${csvTeam}`, league: LL, csvTeam, tableTeam })))).toEqual(want)
    })
  }

  it('görünen ad eşleşmezse alt metin adı denenir; ikisi de eşleşmezse "takım adı bulunamadı"', () => {
    const rows = parseTeamList(['Club Atlético de Madrid Badge Atleti 15 11 73%', 'Kulüp Yok Badge Hiç Yok 15 11 73%'].join('\n'), 'cleanSheet').rows
    const aliases = [{ id: `${LL}|Atlético Madrid`, league: LL, csvTeam: 'Atlético Madrid', tableTeam: 'Club Atlético de Madrid' }]
    expect(rowMatches({ league: LL, rows }, names.csv, aliases)).toEqual([
      { team: 'Atleti', csvTeam: 'Atlético Madrid', kind: 'alias' },
      { team: 'Hiç Yok', csvTeam: null, reason: 'no-team' },
    ])
  })

  it('20 satır aynı biçimde (alt metin: yedekteki gol yememe yazımı, görünen ad: verideki ad): 20/20 okunur ve eşleşir', () => {
    const aliasOf = new Map(names.aliases.map(([csvTeam, tableTeam]) => [tableTeam, csvTeam]))
    const visible = (long: string) => aliasOf.get(long) ?? names.csv.find((c) => rowMatches({ league: LL, rows: [{ team: long, played: 1, hits: 0, percent: 0 }] }, [c], []).some((m) => m.csvTeam)) ?? long
    const lines = names.cleanSheet.map((long, i) => `${i + 1} ${long} Badge ${visible(long)} 14 6 43% 43% 43%`)
    const parsed = parseTeamList(lines.join('\n'), 'cleanSheet')
    expect(parsed.skipped).toEqual([])
    expect(parsed.rows).toHaveLength(20)
    const matched = rowMatches({ league: LL, rows: parsed.rows }, names.csv, [])
    expect(matched.filter((m) => !m.csvTeam)).toEqual([])
    expect(new Set(matched.map((m) => m.csvTeam))).toEqual(new Set(names.csv))
  })
})

describe('Ligue 1: ek sözcüğü kesilmiş alt metin ("OGC Nice Côte d" / "Nice")', () => {
  const L1 = 'France · Ligue 1'
  /** Yedekteki Ligue 1 takımları (3 Aralık; Lens, Auxerre ve Angers'ın veride maçı yok) */
  const L1_CSV = ['Brest', 'Le Havre', 'Le Mans', 'Lille', 'Lorient', 'Monaco', 'Nice', 'Olympique Lyonnais', 'Olympique Marseille', 'PSG', 'Paris', 'Rennes', 'Strasbourg', 'Toulouse', 'Troyes']
  /** Yedekte atlanan satırların ham metni, aynen (sekmeli): alt metin kesme işaretinde kesik, "Badge" yok */
  const RAW = ['5\tOGC Nice Côte d\tNice\t12\t8\t67%\t71%\t60%', '12\tAngers Sporting Club de l\tAngers SCO\t12\t6\t50%\t43%\t60%']
  const expected = [
    { team: 'Nice', altTeam: 'OGC Nice Côte d', played: 12, hits: 8, percent: 67 },
    { team: 'Angers SCO', altTeam: 'Angers Sporting Club de l', played: 12, hits: 6, percent: 50 },
  ]

  for (const [label, text] of [['sekmeli (ham)', RAW.join('\n')], ['dört boşluklu', RAW.join('\n').replace(/\t/g, '    ')], ['markdown', RAW.map((l) => l.replace(/\t(Nice|Angers SCO)\t/, '\t[$1](https://footystats.org/clubs/x)\t')).join('\n')]] as const) {
    it(`${label}: iki satır okunur, uyarı yok; Nice verideki "Nice"a eşleşir`, () => {
      const parsed = parseTeamList(text, 'over25')
      expect(parsed.skipped).toEqual([])
      expect(parsed.rows).toEqual(expected)
      expect(rowMatches({ league: L1, rows: parsed.rows }, L1_CSV, [])).toEqual([
        { team: 'Nice', csvTeam: 'Nice', kind: 'exact' },
        // Angers'ın veride (bu yedekte) maçı yok: okunur ama eşleşecek takım yok
        { team: 'Angers SCO', csvTeam: null, reason: 'no-team' },
      ])
      // Veride Angers olduğunda görünen ad ya da alt metin üzerinden eşleşir
      expect(rowMatches({ league: L1, rows: parsed.rows }, [...L1_CSV, 'Angers SCO'], [])[1].csvTeam).toBe('Angers SCO')
      // Verideki ad yalnızca "Angers" ise kendiliğinden eşleşmez (ad farklı); takma ad gerekir ve iki yazımdan biri yeter
      expect(rowMatches({ league: L1, rows: parsed.rows }, [...L1_CSV, 'Angers'], [])[1]).toEqual({ team: 'Angers SCO', csvTeam: null, reason: 'no-team' })
      const alias = { id: `${L1}|yazım:Angers Sporting Club de l`, league: L1, csvTeam: 'Angers', tableTeam: 'Angers Sporting Club de l' }
      expect(rowMatches({ league: L1, rows: parsed.rows }, [...L1_CSV, 'Angers'], [alias])[1]).toEqual({ team: 'Angers SCO', csvTeam: 'Angers', kind: 'alias' })
    })
  }

  it('tek boşluklu kopyada ad sınırı bilinmez: "birden çok ad" yerine tek (birleşik) ad okunur, uydurma yapılmaz', () => {
    const parsed = parseTeamList(RAW.map((l) => l.replace(/\t/g, ' ')).join('\n'), 'over25')
    expect(parsed.skipped).toEqual([])
    expect(parsed.rows.map((r) => r.team)).toEqual(['OGC Nice Côte d Nice', 'Angers Sporting Club de l Angers SCO'])
  })

  it('kesme işaretli tam alt metin ayrıştırıcıda kesilmez', () => {
    for (const text of ["5\tOGC Nice Côte d'Azur Badge\tNice\t12\t8\t67%", '5 OGC Nice Côte d’Azur Badge Nice 12 8 67%']) {
      expect(parseTeamList(text, 'over25').rows[0]).toMatchObject({ team: 'Nice', altTeam: expect.stringMatching(/^OGC Nice Côte d['’]Azur$/) })
    }
  })
})

describe('ek sözcüksüz iki ad: yalnızca ayırt edici ortak sözcük varsa tek takım', () => {
  it('ayırt edici sözcük kuralı', () => {
    expect(shareDistinctiveWord('OGC Nice Côte d', 'Nice')).toBe(true)
    expect(shareDistinctiveWord('Angers Sporting Club de l', 'Angers SCO')).toBe(true)
    expect(shareDistinctiveWord('Arsenal FC', 'Chelsea FC')).toBe(false)
    expect(shareDistinctiveWord('Real Madrid', 'Real Betis')).toBe(false)
    expect(shareDistinctiveWord('Olympique Lyonnais', 'Olympique Marseille')).toBe(false)
    expect(shareDistinctiveWord('Sporting Club de l', 'Club de Foot')).toBe(false)
  })

  it('gerçekten farklı adlar yine "birden çok ad"', () => {
    for (const [a, b] of [['Arsenal FC', 'Chelsea FC'], ['Real Madrid', 'Real Betis'], ['Olympique Lyonnais', 'Olympique Marseille']]) {
      expect(parseTeamList(`1\t${a}\t${b}\t13\t7\t54%`, 'cleanSheet').skipped[0].message, `${a}/${b}`).toBe(`birden çok ad: ${a} / ${b}`)
    }
  })

  it('ortak sözcük var ama iki ad verideki iki AYRI takıma uyuyor: okunur, eşleşmede belirsiz', () => {
    const parsed = parseTeamList('1\tManchester City\tManchester United\t13\t7\t54%', 'cleanSheet')
    expect(parsed.rows).toEqual([{ team: 'Manchester United', altTeam: 'Manchester City', played: 13, hits: 7, percent: 54 }])
    expect(rowMatches({ league: 'England · Premier League', rows: parsed.rows }, PL_CSV_TEAMS, [])).toEqual([{ team: 'Manchester United', csvTeam: null, reason: 'ambiguous' }])
  })
})
