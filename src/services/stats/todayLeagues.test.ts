import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultThresholds, type CategoryId } from '../../config/categories'
import TodayLeaguesCard from '../../components/stats/TodayLeaguesCard'
import type { Match, Pick, PickOutcome } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import {
  buildTodayLeagues,
  cellText,
  listedMatchesOf,
  locative,
  NO_RECORD_TEXT,
  TODAY_LEAGUES_FOOTER,
  TODAY_LEAGUES_TITLE,
  todayLeaguesText,
} from './todayLeagues'

const TODAY = '2026-12-08'
let n = 0
/** Geçmiş günde, verilen ligde ayrı maçlarda liste kayıtları */
const history = (league: Match['league'], outcomes: PickOutcome[], categoryId: CategoryId = 'over25', stats: Match['stats'] = {}) => {
  const matches: Match[] = []
  const picks: Pick[] = []
  for (const outcome of outcomes) {
    const id = `gecmis${++n}`
    matches.push(makeMatch(stats, { id, date: '2026-11-20', league }))
    picks.push({ id: `${id}|${categoryId}`, matchId: id, categoryId, date: '2026-11-20', percent: 80, threshold: 75, outcome, frozenAt: '' })
  }
  return { matches, picks }
}
const of = (count: number, outcome: PickOutcome): PickOutcome[] => Array.from({ length: count }, () => outcome)
const todayMatch = (league: string, id = `bugun${++n}`) => makeMatch({ over25Pct: 90 }, { id, date: TODAY, league })

describe('Bugünün ligleri: sayım', () => {
  const pl = history('England · Premier League', [...of(21, 'won'), ...of(13, 'lost')])
  const plBtts = history('England · Premier League', [...of(3, 'won'), ...of(1, 'lost')], 'btts')
  const other = history('Spain · La Liga', of(9, 'won')) // bugün listede değil
  const nonMain = history('England · Premier League', of(5, 'won'), 'sh05') // ana kategori değil
  const picks = [...pl.picks, ...plBtts.picks, ...other.picks, ...nonMain.picks]
  const matches = [...pl.matches, ...plBtts.matches, ...other.matches, ...nonMain.matches]
  const rows = buildTodayLeagues([todayMatch('England · Premier League'), todayMatch('England · Premier League'), todayMatch('Turkey · Süper Lig')], picks, matches)

  it('yalnız bugün listelenen ligler; bugünkü maç sayısına göre sıralı', () => {
    expect(rows.map((r) => [r.name, r.todayMatches])).toEqual([
      ['England · Premier League', 2],
      ['Turkey · Süper Lig', 1],
    ])
  })

  it('ana 3 kategoride tuttu / sonuçlanan; diğer kategoriler sayılmaz', () => {
    const r = rows[0].cells
    expect(r.over25).toEqual({ decided: 34, won: 21, rate: (21 / 34) * 100 })
    expect(r.btts).toEqual({ decided: 4, won: 3, rate: 75 })
    expect(r.ht05).toEqual({ decided: 0, won: 0, rate: null })
    expect(cellText(r.over25)).toBe("34'te 21 tuttu · %61,8")
    expect(cellText(r.btts)).toBe("4'te 3 tuttu · %75")
  })

  it('aynı ligin farklı yazımları (CSV ülke / lig sütunu ya da "Ülke · Lig") tek lig sayılır', () => {
    const plain = history('Europe · UEFA Champions League', ['won', 'lost'])
    const columns = history('UEFA Champions League', ['won', 'won'], 'over25', { country: 'Europe', league: 'UEFA Champions League' })
    const spaced = history('  Europe · UEFA Champions League ', ['lost'])
    const women = history("Europe · UEFA Women's Champions League", of(4, 'won')) // başka turnuva
    const all = [plain, columns, spaced, women]
    const today = makeMatch({ over25Pct: 90 }, { id: 'ucl-bugun', date: TODAY, league: 'UEFA Champions League', stats: { country: 'Europe', league: 'UEFA Champions League', over25Pct: 90 } })
    const result = buildTodayLeagues([today], all.flatMap((d) => d.picks), all.flatMap((d) => d.matches))
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('Europe · UEFA Champions League')
    expect(result[0].cells.over25).toMatchObject({ decided: 5, won: 3 })
  })
})

describe('Bugünün ligleri: sonuçsuz kayıtlar ve N = 0', () => {
  it('sonucu girilmemiş (pending) ve değerlendirilemeyen (void) kayıtlar sayılmaz', () => {
    const d = history('Italy · Serie A', ['won', 'lost', 'pending', 'pending', 'void'])
    const [row] = buildTodayLeagues([todayMatch('Italy · Serie A')], d.picks, d.matches)
    expect(row.cells.over25).toEqual({ decided: 2, won: 1, rate: 50 })
  })

  it('yalnız sonuçsuz kaydı olan ya da hiç kaydı olmayan lig: N = 0 → "henüz kayıt yok"', () => {
    const d = history('Japan · J1 League', ['pending', 'pending'])
    const [row] = buildTodayLeagues([todayMatch('Japan · J1 League')], d.picks, d.matches)
    for (const cell of Object.values(row.cells)) {
      expect(cell).toEqual({ decided: 0, won: 0, rate: null })
      expect(cellText(cell)).toBe(NO_RECORD_TEXT)
    }
    expect(NO_RECORD_TEXT).toBe('henüz kayıt yok')
  })

  it('maç kaydı olmayan liste kaydı hiçbir lige sayılmaz', () => {
    const pick: Pick = { id: 'x|over25', matchId: 'kayitsiz', categoryId: 'over25', date: '2026-11-01', percent: 80, threshold: 75, outcome: 'won', frozenAt: '' }
    const [row] = buildTodayLeagues([todayMatch('Italy · Serie A')], [pick], [])
    expect(row.cells.over25.decided).toBe(0)
  })
})

describe('Bugünün ligleri: listelenen maçlar', () => {
  it('yalnız listeye giren maçlar; eşiği geçmeyen maçın ligi gelmez', () => {
    const listed = makeMatch({ over25Pct: 90 }, { id: 'listede', date: TODAY, league: 'England · Premier League' })
    const notListed = makeMatch({ over25Pct: 40 }, { id: 'listede-degil', date: TODAY, league: 'Spain · La Liga' })
    expect(listedMatchesOf([listed, notListed], defaultThresholds()).map((m) => m.id)).toEqual(['listede'])
  })
})

describe('Bugünün ligleri: Telegram metni', () => {
  it('başlık, ana bölümde lig başına 3 satır, diğer bölümde kaydı yoksa "kayıt yok", sonda not; tavsiye dili yok', () => {
    const d = history('England · Premier League', [...of(21, 'won'), ...of(13, 'lost')])
    const rows = buildTodayLeagues([todayMatch('England · Premier League'), todayMatch('Turkey · Süper Lig')], d.picks, d.matches)
    const text = todayLeaguesText(rows)
    expect(text).toBe(
      [
        '📊 BUGÜNÜN LİGLERİ · geçmiş listeleme sonuçları',
        '',
        'ANA KATEGORİLER',
        '',
        '⚽ England · Premier League',
        'İY 0.5 ÜST: henüz kayıt yok',
        "2.5 ÜST: 34'te 21 tuttu · %61,8",
        'KG VAR: henüz kayıt yok',
        '',
        '⚽ Turkey · Süper Lig',
        'İY 0.5 ÜST: henüz kayıt yok',
        '2.5 ÜST: henüz kayıt yok',
        'KG VAR: henüz kayıt yok',
        '',
        'DİĞER KATEGORİLER',
        '',
        '⚽ England · Premier League',
        'kayıt yok',
        '',
        '⚽ Turkey · Süper Lig',
        'kayıt yok',
        '',
        'Bu oranlar bizim geçmiş listelerimizde gerçekleşme sıklığıdır; olasılık ya da tavsiye değildir. 18+',
      ].join('\n'),
    )
    expect(TODAY_LEAGUES_TITLE).toBe('📊 BUGÜNÜN LİGLERİ · geçmiş listeleme sonuçları')
    expect(text.endsWith(TODAY_LEAGUES_FOOTER)).toBe(true)
    // "tavsiye değildir" dışında tavsiye / garanti / öneri dili yok
    expect(text.replace('tavsiye değildir', '')).not.toMatch(/tavsiye|garanti|öneri|kesin|banko/i)
    expect(text).not.toMatch(/az veri|çok veri/i)
  })

  it('bulunma eki sayının okunuşuna uyar', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 1000, 34, 112].map(locative)).toEqual([
      "1'de", "2'de", "3'te", "4'te", "5'te", "6'da", "7'de", "8'de", "9'da",
      "10'da", "20'de", "30'da", "40'ta", "50'de", "60'ta", "70'te", "80'de", "90'da", "100'de", "1000'de", "34'te", "112'de",
    ])
  })
})

describe('Bugünün ligleri kartı', () => {
  const render = (listedToday: Match[] | null, picks: Pick[] = [], matches: Match[] = []) =>
    renderToStaticMarkup(createElement(TodayLeaguesCard, { today: TODAY, listedToday, picks, matches }))

  it('tablo: lig satırı, 3 hücre, rozet yok; kopyalama butonu', () => {
    const d = history('England · Premier League', [...of(21, 'won'), ...of(13, 'lost')])
    const markup = render([todayMatch('England · Premier League')], d.picks, d.matches)
    const text = markup.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
    expect(text).toContain('BUGÜNÜN LİGLERİ')
    expect(text).toContain('Lig İY 0.5 ÜST 2.5 ÜST KG VAR')
    expect(text).toContain("England · Premier League bugün 1 maç henüz kayıt yok 34'te 21 tuttu · %61,8 henüz kayıt yok")
    expect(text).toContain('listesindeki maçların ligleri · ana kategoriler (İY 0.5 ÜST, 2.5 ÜST, KG VAR) ve diğer kategoriler')
    expect(text).toContain('Telegram metnini kopyala')
    expect(text).not.toMatch(/az veri|çok veri/i)
  })

  it('bugün listelenen maç yoksa not, buton yok', () => {
    const markup = render([])
    expect(markup).toContain('Bugün için listelenen maç yok.')
    expect(markup).not.toContain('Telegram metnini kopyala')
  })
})

describe('Bugünün ligleri: diğer kategoriler', () => {
  const league = 'Germany · Bundesliga'
  const parts = [
    history(league, [...of(8, 'won'), ...of(4, 'lost')], 'corners85'),
    history(league, [...of(3, 'won'), ...of(3, 'lost')], 'corners95'),
    history(league, ['won', 'lost', 'lost'], 'corners105'),
    history(league, of(2, 'won'), 'cards35'),
    history(league, ['won', 'lost'], 'homeWin15'),
    history(league, ['lost'], 'awayWin25'),
    history(league, ['won', 'won', 'lost', 'lost'], 'over35'),
    history(league, ['pending', 'void'], 'over45'), // sonuçlanmış kayıt yok → satır yazılmaz
    history(league, ['won'], 'sh05'),
    history(league, ['won', 'lost', 'won'], 'over25btts'),
    history('Spain · La Liga', of(5, 'won'), 'cards45'), // bugün listede olmayan lig
  ]
  const picks = parts.flatMap((d) => d.picks)
  const matches = parts.flatMap((d) => d.matches)
  const [row] = buildTodayLeagues([todayMatch(league)], picks, matches)

  it('her baraj / alt tür ayrı satır; tek yüzdede birleştirilmez', () => {
    const byId = Object.fromEntries(row.others.map((l) => [l.id, l]))
    expect(byId.corners85.cell).toEqual({ decided: 12, won: 8, rate: (8 / 12) * 100 })
    expect(byId.corners95.cell).toEqual({ decided: 6, won: 3, rate: 50 })
    expect(byId.corners105.cell).toEqual({ decided: 3, won: 1, rate: (1 / 3) * 100 })
    expect(byId.homeWin15.label).toBe('TARAF & GOL · EV & 1.5 ÜST')
    expect(byId.awayWin25.label).toBe('TARAF & GOL · DEP & 2.5 ÜST')
    expect(row.others.filter((l) => l.label.startsWith('KORNER'))).toHaveLength(3)
  })

  it('kaydı olmayan (ya da yalnız sonuçsuz kaydı olan) satır yazılmaz; sıra sabit liste sırası', () => {
    expect(row.others.map((l) => `${l.label}: ${cellText(l.cell)}`)).toEqual([
      "2Y 0.5 ÜST: 1'de 1 tuttu · %100",
      "KART · 3.5 ÜST: 2'de 2 tuttu · %100",
      "KORNER · 8.5 ÜST: 12'de 8 tuttu · %66,7",
      "KORNER · 9.5 ÜST: 6'da 3 tuttu · %50",
      "KORNER · 10.5 ÜST: 3'te 1 tuttu · %33,3",
      "BOL GOL · 3.5 ÜST: 4'te 2 tuttu · %50",
      "TARAF & GOL · EV & 1.5 ÜST: 2'de 1 tuttu · %50",
      "TARAF & GOL · DEP & 2.5 ÜST: 1'de 0 tuttu · %0",
      "2.5 ÜST & KG VAR: 3'te 2 tuttu · %66,7",
    ])
    expect(row.others.some((l) => l.id === 'over45' || l.id === 'cards45' || l.id === 'ht15')).toBe(false)
  })

  it('ana bölüm diğer kategori kayıtlarından etkilenmez', () => {
    for (const cell of Object.values(row.cells)) expect(cell.decided).toBe(0)
  })

  it('N = 0: diğer kategorilerde hiç kaydı olmayan lig "kayıt yok"', () => {
    const [empty] = buildTodayLeagues([todayMatch('Japan · J1 League')], picks, matches)
    expect(empty.others).toEqual([])
    expect(todayLeaguesText([empty])).toContain('DİĞER KATEGORİLER\n\n⚽ Japan · J1 League\nkayıt yok\n\n')
  })

  it('Telegram metni iki bölümlü: her lig kendi bölümünde kendi satırlarıyla', () => {
    const text = todayLeaguesText([row])
    const [, main, other] = text.split(/\n\n(?=ANA KATEGORİLER|DİĞER KATEGORİLER)/)
    expect(main.startsWith('ANA KATEGORİLER\n\n⚽ Germany · Bundesliga\nİY 0.5 ÜST: henüz kayıt yok')).toBe(true)
    expect(main).not.toContain('KORNER')
    expect(other).toContain("DİĞER KATEGORİLER\n\n⚽ Germany · Bundesliga\n2Y 0.5 ÜST: 1'de 1 tuttu · %100\nKART · 3.5 ÜST")
    expect(other).not.toContain('İY 0.5 ÜST: ')
    expect(text.endsWith(TODAY_LEAGUES_FOOTER)).toBe(true)
    expect(text.replace('tavsiye değildir', '')).not.toMatch(/tavsiye|garanti|öneri|kesin|banko/i)
    expect(text).not.toMatch(/az veri|çok veri/i)
  })

  it('kart: ayrı "DİĞER KATEGORİLER" bölümü ana tablonun altında; satırlar ve "kayıt yok"', () => {
    const markup = renderToStaticMarkup(
      createElement(TodayLeaguesCard, { today: TODAY, listedToday: [todayMatch(league), todayMatch('Japan · J1 League')], picks, matches }),
    )
    const text = markup.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
    expect(markup.indexOf('today-leagues-main')).toBeLessThan(markup.indexOf('today-leagues-other'))
    expect(text).toContain('ANA KATEGORİLER')
    expect(text).toContain("DİĞER KATEGORİLER Yalnız kaydı olan baraj / alt tür satırları yazılır. Germany · Bundesliga 2Y 0.5 ÜST 1'de 1 tuttu · %100")
    expect(text).toContain("KORNER · 9.5 ÜST 6'da 3 tuttu · %50")
    expect(text).toContain('Japan · J1 League kayıt yok')
    expect(text).toContain('diğer kategoriler (2Y 0.5 ÜST, KART, KORNER, BOL GOL, TARAF & GOL, 2.5 ÜST & KG VAR; her baraj ayrı satır)')
    expect(text).not.toMatch(/az veri|çok veri/i)
  })
})
