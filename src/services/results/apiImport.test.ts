import { describe, expect, it } from 'vitest'
import type { MatchResult } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { buildMatchId } from '../csv/importer'
import type { Match } from '../../types'
import { ApiResultFileError, draftFor, isSavable, parseApiResultFile, planImport, relevantMatchIds, suspectZeroCards, type ApiResultFile, type ApiResultRow } from './apiImport'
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
  dogrulanamadi: [],
  uyari: [],
  golDakikalari: null,
  ...values,
})

/** Bütün maçlar listede: önceki davranış */
const planAll = (file: ApiResultFile, matches: Match[], results: Record<string, MatchResult | undefined>) =>
  planImport(file, matches, results, new Set(matches.map((m) => m.id)))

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

describe('doğrulama kuralları', () => {
  const parseOne = (values: Partial<ApiResultRow>) => parseApiResultFile(fileText([row('A', 'B', values)])).sonuclar[0]

  it('toplam kart 0 ise kart boş aktarılır ve doğrulanamadı işaretlenir (eski dosyada da)', () => {
    const r = parseOne({ cardsHome: 0, cardsAway: 0 })
    expect([r.cardsHome, r.cardsAway, r.dogrulanamadi]).toEqual([null, null, ['kart']])
    expect(parseOne({ cardsHome: 0, cardsAway: 1 }).dogrulanamadi).toEqual([])
  })

  it('toplam korner 0 ise korner için aynı kural', () => {
    const r = parseOne({ cornersHome: 0, cornersAway: 0 })
    expect([r.cornersHome, r.cornersAway, r.dogrulanamadi]).toEqual([null, null, ['korner']])
  })

  it('İY skoru gol dakikalarıyla uyuşmuyorsa uyarı verir, skoru değiştirmez', () => {
    // İY 1-0 ama 45+2'deki gol de ilk yarıda: dakikalara göre İY 2-0
    const r = parseOne({ htHome: 1, htAway: 0, ftHome: 3, ftAway: 0, golDakikalari: { home: ['12', '45+2', '70'], away: [] } })
    expect(r.uyari).toEqual(['iyGolDakika'])
    expect([r.htHome, r.htAway]).toEqual([1, 0])
    expect(parseOne({ htHome: 2, htAway: 0, ftHome: 3, ftAway: 0, golDakikalari: { home: ['12', '45+2', '70'], away: [] } }).uyari).toEqual([])
  })

  it('dakika listesi maç sonucuyla tutarlı değilse karar vermez', () => {
    expect(parseOne({ htHome: 0, ftHome: 3, ftAway: 0, golDakikalari: { home: ['12'], away: [] } }).uyari).toEqual([])
    expect(parseOne({ htHome: 0, ftHome: 3, ftAway: 0 }).uyari).toEqual([])
  })

  it('elle girilmiş İY skoru gol dakikalarıyla uyuşmuyorsa işaretler (Amed – Göztepe örneği)', () => {
    const m = matchOf('Amed', 'Göztepe')
    const api = row('Amed', 'Göztepe', { htHome: 3, htAway: 0, ftHome: 3, ftAway: 0, golDakikalari: { home: ['4', '10', '14'], away: [] } })
    const plan = planAll(parseApiResultFile(fileText([api])), [m], { [m.id]: manual(m.id, { htHome: 2, ftHome: 3 }) })
    expect(plan.items[0]).toMatchObject({ kind: 'conflict', manualHtMismatch: true })
    expect(plan.items[0].api.uyari).toEqual([])
  })

  it('kartı doğrulanamayan satırda elle girilen kart korunur ve fark sayılmaz', () => {
    const m = matchOf('A', 'B')
    const plan = planAll(parseApiResultFile(fileText([row('A', 'B', { cardsHome: 0, cardsAway: 0 })])), [m], {
      [m.id]: manual(m.id, { cardsHome: 4, cardsAway: 3 }),
    })
    expect(plan.items[0].kind).toBe('same')
    expect(plan.items[0].keptManual).toEqual(['cardsHome', 'cardsAway'])
    expect(draftFor(plan.items[0]).draft.cardsHome).toBe('4')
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
    const plan = planAll(file, [barca, city, other], {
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
    const plan = planAll(parseApiResultFile(fileText([row('FC Barcelona', 'Real Sociedad')])), [barca], {
      [barca.id]: manual(barca.id, { status: 'pending' }),
    })
    expect(plan.items[0].kind).toBe('conflict')
    expect(plan.items[0].diffs).toContainEqual({ field: 'status', manual: 'pending', api: 'completed' })
  })

  it("API'de boş alan elle girilen değeri silmez ve fark sayılmaz", () => {
    const api = row('FC Barcelona', 'Real Sociedad', { cardsHome: null, cardsAway: null })
    const plan = planAll(parseApiResultFile(fileText([api])), [barca], { [barca.id]: manual(barca.id, { cardsHome: 1, cardsAway: 3 }) })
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
    const plan = planAll(file, [barca, city, other], {})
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
    const plan = planAll(parseApiResultFile(fileText([row('FC Barcelona', 'Real Sociedad', { cornersHome: null, cornersAway: null })])), [barca], {})
    const { draft, status } = draftFor(plan.items[0])
    const parsed = parseScores(draft, status)
    expect(parsed).toEqual({
      ok: true,
      scores: { htHome: 1, htAway: 0, ftHome: 3, ftAway: 0, cornersHome: null, cornersAway: null, cardsHome: 2, cardsAway: 3 },
    })
  })

  it('listede olmayan ve elle sonucu olmayan maç ayrı gruba düşer ve kaydedilemez', () => {
    const file = parseApiResultFile(fileText([row('FC Barcelona', 'Real Sociedad'), row('Manchester City', 'Hull City'), row('Atalanta', 'Napoli', { ftAway: 1 })]))
    // Yalnız Barcelona listede; Atalanta listede değil ama elle sonucu var (farklı), City listede değil ve sonucu yok
    const plan = planImport(file, [barca, city, other], { [other.id]: manual(other.id, {}) }, new Set([barca.id]))
    expect(plan.items.map((i) => [i.match.home, i.kind, isSavable(i)])).toEqual([
      ['FC Barcelona', 'new', true],
      ['Manchester City', 'unlisted', false],
      ['Atalanta', 'conflict', true],
    ])
  })
})

describe('relevantMatchIds', () => {
  it('listedeki maçlar, dondurulmuş önerisi olanlar ve widget uyarısı dondurulmuş maçlar', () => {
    const a = matchOf('A', 'B')
    const b = matchOf('C', 'D')
    const c = { ...matchOf('E', 'F'), uyariAtFreeze: { day: DAY } as Match['uyariAtFreeze'] }
    const d = matchOf('G', 'H')
    expect([...relevantMatchIds([a, b, c, d], [a], [b.id])].sort()).toEqual([a.id, b.id, c.id].sort())
  })
})

describe('API şüpheli (0 kart)', () => {
  it('API 0, elle ≥ 2: taraf işaretlenir; elle 1 ya da API 0 değilse işaretlenmez', () => {
    expect(suspectZeroCards({ cardsHome: 0, cardsAway: 3 }, { cardsHome: 2, cardsAway: 3 })).toEqual(['home'])
    expect(suspectZeroCards({ cardsHome: 0, cardsAway: 0 }, { cardsHome: 1, cardsAway: 4 })).toEqual(['away'])
    expect(suspectZeroCards({ cardsHome: 1, cardsAway: 0 }, { cardsHome: 2, cardsAway: 1 })).toEqual([])
    expect(suspectZeroCards({ cardsHome: 0, cardsAway: 0 }, undefined)).toEqual([])
  })

  it('plan satırında yer alır; elle sonuçla farklı olduğu için varsayılan seçili değildir', () => {
    const m = matchOf('Kart', 'Sıfır')
    const plan = planAll(parseApiResultFile(fileText([row('Kart', 'Sıfır', { cardsHome: 0 })])), [m], { [m.id]: manual(m.id, { cardsHome: 3, cardsAway: 3 }) })
    expect(plan.items[0]).toMatchObject({ kind: 'conflict', suspectZeroCards: ['home'] })
  })

  it('seçilse bile API\'nin 0\'ı yazılmaz: o tarafın elle kartı korunur, diğer alanlar API\'den', () => {
    const m = matchOf('Kart', 'Korunur')
    const plan = planAll(parseApiResultFile(fileText([row('Kart', 'Korunur', { cardsHome: 0, cardsAway: 4, ftHome: 2 })])), [m], { [m.id]: manual(m.id, { cardsHome: 3, cardsAway: 3, ftHome: 3 }) })
    const { draft } = draftFor(plan.items[0])
    expect(draft).toMatchObject({ cardsHome: '3', cardsAway: '4', ftHome: '2' })
  })
})
