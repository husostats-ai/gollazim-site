import { describe, expect, it } from 'vitest'
import type { MatchResult } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { buildMatchId } from '../csv/importer'
import { ApiResultFileError, draftFor, parseApiResultFile, planImport, type ApiResultRow } from './apiImport'
import { parseScores } from './validation'

const DAY = '2026-12-19'
const matchOf = (home: string, away: string) => makeMatch({}, { id: buildMatchId(DAY, home, away), date: DAY, home, away })

const row = (home: string, away: string, values: Partial<ApiResultRow> = {}): ApiResultRow => ({
  apiId: 1,
  date: DAY,
  time: '20:00',
  league: 'Spain · La Liga',
  home,
  away,
  status: 'completed',
  htHome: 1,
  htAway: 0,
  ftHome: 3,
  ftAway: 0,
  cornersHome: 6,
  cornersAway: 2,
  cardsHome: 2,
  cardsAway: 3,
  eksik: [],
  uyari: [],
  ...values,
})

const fileText = (sonuclar: ApiResultRow[], bitmeyenler: unknown[] = []) =>
  JSON.stringify({ tur: 'gollazim-api-sonuc', surum: 1, tarih: DAY, uretildi: '2026-12-20T08:00:00Z', sonuclar, bitmeyenler })

const manual = (matchId: string, values: Partial<MatchResult>): MatchResult => ({
  matchId,
  status: 'completed',
  htHome: 1,
  htAway: 0,
  ftHome: 3,
  ftAway: 0,
  cornersHome: 6,
  cornersAway: 2,
  cardsHome: 2,
  cardsAway: 3,
  updatedAt: '2026-12-19T23:00:00Z',
  ...values,
})

describe('parseApiResultFile', () => {
  it('sonuc-cek dosyasını okur', () => {
    const f = parseApiResultFile(fileText([row('FC Barcelona', 'Real Sociedad')]))
    expect(f.tarih).toBe(DAY)
    expect(f.sonuclar[0]).toMatchObject({ home: 'FC Barcelona', ftHome: 3, cardsAway: 3 })
  })

  it('başka bir JSON dosyasını (ör. admin yedeği) reddeder', () => {
    expect(() => parseApiResultFile(JSON.stringify({ matches: [], results: [] }))).toThrow(ApiResultFileError)
    expect(() => parseApiResultFile('değil')).toThrow('JSON değil')
  })

  it('negatif ya da kesirli sayı içeren dosyayı reddeder', () => {
    expect(() => parseApiResultFile(fileText([row('A', 'B', { cardsHome: -1 })]))).toThrow('cardsHome')
    expect(() => parseApiResultFile(fileText([row('A', 'B', { ftHome: 1.5 })]))).toThrow('ftHome')
  })
})

describe('planImport', () => {
  const barca = matchOf('FC Barcelona', 'Real Sociedad')
  const city = matchOf('Manchester City', 'Hull City')
  const other = matchOf('Atalanta', 'Napoli')

  it('elle sonucu olmayan maçı yeni, aynı olanı aynı, farklı olanı çakışma olarak ayırır', () => {
    const file = parseApiResultFile(
      fileText([row('FC Barcelona', 'Real Sociedad'), row('Manchester City', 'Hull City'), row('Atalanta', 'Napoli', { ftAway: 1 })]),
    )
    const plan = planImport(file, [barca, city, other], {
      [city.id]: manual(city.id, {}),
      [other.id]: manual(other.id, { cornersHome: null, cornersAway: null }),
    })
    expect(plan.items.map((i) => [i.match.home, i.kind])).toEqual([
      ['FC Barcelona', 'new'],
      ['Manchester City', 'same'],
      ['Atalanta', 'conflict'],
    ])
    expect(plan.items[2].diffs).toEqual([
      { field: 'ftAway', manual: 0, api: 1 },
      { field: 'cornersHome', manual: null, api: 6 },
      { field: 'cornersAway', manual: null, api: 2 },
    ])
  })

  it('elle girilen "Tamamlanmadı" durumunu fark olarak gösterir', () => {
    const plan = planImport(parseApiResultFile(fileText([row('FC Barcelona', 'Real Sociedad')])), [barca], {
      [barca.id]: manual(barca.id, { status: 'pending' }),
    })
    expect(plan.items[0].kind).toBe('conflict')
    expect(plan.items[0].diffs).toContainEqual({ field: 'status', manual: 'pending', api: 'completed' })
  })

  it("API'de boş alan elle girilen değeri silmez ve fark sayılmaz", () => {
    const api = row('FC Barcelona', 'Real Sociedad', { cardsHome: null, cardsAway: null })
    const plan = planImport(parseApiResultFile(fileText([api])), [barca], { [barca.id]: manual(barca.id, { cardsHome: 1, cardsAway: 3 }) })
    expect(plan.items[0].kind).toBe('same')
    expect(plan.items[0].keptManual).toEqual(['cardsHome', 'cardsAway'])
    const { draft } = draftFor(plan.items[0])
    expect([draft.cardsHome, draft.cardsAway]).toEqual(['1', '3'])
  })

  it('eşleşmeyenleri, ad farkı adayını, İY skoru olmayanları ve bitmeyenleri ayırır', () => {
    const file = parseApiResultFile(
      fileText(
        [row('Barcelona', 'Real Sociedad'), row('Kyoto Sanga', 'Gamba Osaka'), row('Manchester City', 'Hull City', { htHome: null, htAway: null })],
        [{ apiId: 9, date: DAY, time: '18:00', league: 'X', home: 'Atalanta', away: 'Napoli', durum: 'ertelendi', apiDurum: 'suspended' }],
      ),
    )
    const plan = planImport(file, [barca, city, other], {})
    expect(plan.items).toEqual([])
    expect(plan.unmatched.map((u) => [u.api.home, u.candidate?.home])).toEqual([
      ['Barcelona', 'FC Barcelona'],
      ['Kyoto Sanga', undefined],
    ])
    expect(plan.noHalfTime.map((n) => n.api.home)).toEqual(['Manchester City'])
    expect(plan.unfinished.map((u) => [u.api.durum, u.match?.id])).toEqual([['ertelendi', other.id]])
    expect(plan.adminWithoutApi.map((m) => m.home)).toEqual(['FC Barcelona'])
  })

  it('üretilen taslak elle giriş doğrulamasından geçer', () => {
    const plan = planImport(parseApiResultFile(fileText([row('FC Barcelona', 'Real Sociedad', { cornersHome: null, cornersAway: null })])), [barca], {})
    const { draft, status } = draftFor(plan.items[0])
    const parsed = parseScores(draft, status)
    expect(parsed).toEqual({
      ok: true,
      scores: { htHome: 1, htAway: 0, ftHome: 3, ftAway: 0, cornersHome: null, cornersAway: null, cardsHome: 2, cardsAway: 3 },
    })
  })
})
