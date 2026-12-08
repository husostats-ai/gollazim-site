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
  it('başlık, lig başına 3 satır, sonda not; tavsiye dili yok', () => {
    const d = history('England · Premier League', [...of(21, 'won'), ...of(13, 'lost')])
    const rows = buildTodayLeagues([todayMatch('England · Premier League'), todayMatch('Turkey · Süper Lig')], d.picks, d.matches)
    const text = todayLeaguesText(rows)
    expect(text).toBe(
      [
        '📊 BUGÜNÜN LİGLERİ · geçmiş listeleme sonuçları',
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
    expect(text).toContain('listesindeki maçların ligleri · İY 0.5 ÜST, 2.5 ÜST, KG VAR · bütün zamanların')
    expect(text).toContain('Telegram metnini kopyala')
    expect(text).not.toMatch(/az veri|çok veri/i)
  })

  it('bugün listelenen maç yoksa not, buton yok', () => {
    const markup = render([])
    expect(markup).toContain('Bugün için listelenen maç yok.')
    expect(markup).not.toContain('Telegram metnini kopyala')
  })
})
