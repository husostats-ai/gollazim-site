import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getCategory, type CategoryId } from '../../config/categories'
import { OPEN_TEXTS } from '../../config/openTexts'
import { MemberHowItWorks, MemberOpenList } from '../../member/MemberOpenSection'
import type { Match, SharedPick } from '../../types'
import { analyzeDay } from '../analysis/engine'
import { recordShare } from '../story/shared'
import { DAY, dayMatches, MARKET_LIMIT, PREVIOUS_DAY, RAW_CANARIES, RAW_STAT_KEYS, SHARED, THRESHOLDS } from './__fixtures__/rawData'
import { buildOpenList, openListText } from './openList'
import { ACIK_VERSION, MAX_OPEN_ITEMS, OPEN_ITEM_KEYS, OPEN_LIST_KEYS, parseOpenList, serializeOpenList, type OpenList } from './openSchema'
import { loadOpenList, type OpenFetch } from './openSource'

// AÇIK (ŞİFRESİZ) "Günün paylaşılanları" dosyası: kurucu (admin), okuyucu (üye sitesi) ve yayın
// komutunun denetimi. Koruma: izin listesi dışında alan yok, yalnızca maç öncesi paylaşılanlar,
// yalnızca yayın günü, şifreli paket ve oturuma dokunulmaz.

const matches = dayMatches(DAY)
const analysis = analyzeDay(matches, THRESHOLDS, 'percent', MARKET_LIMIT)
const listed = (categoryId: CategoryId) => analysis[categoryId].predictions.map((p) => p.match)
/** Maçın başlama anından dakika kadar önce/sonra (ISO) */
const around = (match: Match, minutes: number) => new Date(new Date(`${match.date}T${match.time}:00+03:00`).getTime() + minutes * 60_000).toISOString()
const share = (categoryId: CategoryId, match: Match, minutes: number, existing: SharedPick[] = []) => recordShare(existing, { date: match.date, categoryId, matches: [match], now: around(match, minutes) })
const build = (shared: SharedPick[], day = DAY, dayList = matches) => buildOpenList({ day, matches: dayList, shared, thresholds: THRESHOLDS, marketConflictLimit: MARKET_LIMIT })

const [first, second] = listed('over25')
const before = share('over25', first, -30)
const lateShare = share('over25', second, 15)

describe('açık liste: hangi çiftler girer', () => {
  it('fikstürde liste kurulabilir (en az iki 2.5 ÜST önerisi, saatleri var)', () => {
    expect(first?.time).toMatch(/^\d{2}:\d{2}$/)
    expect(second?.time).toMatch(/^\d{2}:\d{2}$/)
  })

  it('yalnızca maç BAŞLAMADAN paylaşılanlar girer', () => {
    expect(lateShare[0].afterKickoff).toBe(true)
    const { list, skipped } = build([...before, ...lateShare])
    expect(list.items.map((i) => i.home)).toEqual([first.home])
    expect(skipped.afterKickoff).toBe(1)
  })

  it('kayıt "maç öncesi" görünse de saat sonradan öne alındıysa (paylaşım başlamadan sonra kalıyorsa) girmez', () => {
    const record = share('over25', first, -10)
    const moved = matches.map((m) => (m.id === first.id ? { ...m, time: shiftTime(first.time!, -60) } : m))
    expect(record[0].afterKickoff).toBe(false)
    expect(build(record, DAY, moved).list.items).toEqual([])
  })

  it('başlama saati bilinmeyen maç girmez (paylaşımın maçtan önce olduğu doğrulanamaz)', () => {
    const noTime = matches.map((m) => (m.id === first.id ? { ...m, time: undefined } : m))
    const { list, skipped } = build(before, DAY, noTime)
    expect(list.items).toEqual([])
    expect(skipped.noTime).toBe(1)
  })

  it('yalnızca yayın günü: başka günün paylaşılanları girmez', () => {
    const otherDay: SharedPick[] = before.map((r) => ({ ...r, date: PREVIOUS_DAY, id: `${r.id}-x` }))
    expect(build(otherDay).list.items).toEqual([])
    expect(build(before, PREVIOUS_DAY, dayMatches(PREVIOUS_DAY)).list).toEqual({ acikVersion: ACIK_VERSION, day: PREVIOUS_DAY, items: [] })
  })

  it('paylaşılandan çıkarılan, seçilmeyen kategori ve listede olmayan çift girmez', () => {
    const removed: SharedPick[] = before.map((r) => ({ ...r, removedAt: around(first, -5) }))
    expect(build(removed).list.items).toEqual([])
    // Aynı maç başka bir kategoride paylaşılmadıysa yalnızca paylaşılan kategori yazılır.
    const items = build(before).list.items
    expect(items.map((i) => i.category)).toEqual([getCategory('over25').label])
    // Listede olmayan (eşiği geçmeyen) çift: yüzdesi bilinmediği için girmez.
    const pair = (Object.keys(analysis) as CategoryId[])
      .map((categoryId) => ({ categoryId, match: matches.find((m) => m.time && !listed(categoryId).some((x) => x.id === m.id)) }))
      .find((x) => x.match)!
    const { list, skipped } = build(share(pair.categoryId, pair.match!, -30))
    expect(list.items).toEqual([])
    expect(skipped.notListed).toBe(1)
  })

  it('yüzde ve yıldız görseldekiyle aynıdır (aynı analiz çağrısı); sıra başlama saatine göredir', () => {
    const p = analysis.over25.predictions.find((x) => x.match.id === first.id)!
    const [item] = build(before).list.items
    expect(item).toEqual({ league: first.league ?? null, home: first.home, away: first.away, time: first.time, category: '2.5 ÜST', percent: p.percent, stars: p.stars })
    const both = build([...share('over25', second, -60), ...before]).list.items
    expect(both.map((i) => i.time)).toEqual([...both.map((i) => i.time)].sort())
  })

  it('fikstürün paylaşılan kayıtları da aynı kurallarla süzülür', () => {
    // SHARED yayın anında (06:30 UTC) kaydedildi: maçlar akşam olduğu için maç öncesidir.
    expect(SHARED.every((r) => !r.afterKickoff)).toBe(true)
    expect(build(SHARED).list.items.length).toBeGreaterThan(0)
  })
})

describe('açık liste: izin listesi ve sızıntı', () => {
  const text = openListText(build([...before, ...share('over25', second, -60), ...share('btts', listed('btts')[0] ?? first, -60)]).list)
  const data = JSON.parse(text) as Record<string, unknown> & { items: Record<string, unknown>[] }

  it('üst düzeyde ve her satırda yalnızca izinli alanlar vardır', () => {
    expect(Object.keys(data).sort()).toEqual([...OPEN_LIST_KEYS].sort())
    expect(data.items.length).toBeGreaterThan(0)
    for (const item of data.items) expect(Object.keys(item).sort()).toEqual([...OPEN_ITEM_KEYS].sort())
    expect(OPEN_ITEM_KEYS).toEqual(['away', 'category', 'home', 'league', 'percent', 'stars', 'time'])
  })

  it('oran, ham istatistik, not, sonuç, kimlik ve zaman damgası yoktur', () => {
    for (const canary of RAW_CANARIES) expect(text).not.toContain(canary)
    for (const key of RAW_STAT_KEYS) expect(text).not.toContain(`"${key}"`)
    expect(text).not.toMatch(/odds|score|outcome|status|note|matchId|"id"|sharedAt|afterKickoff|reliability|sample|model|conflict|mkt|ai|member|kek|slot|cipher/i)
    // Maç kimliği de girmez.
    for (const m of matches) expect(text).not.toContain(m.id)
  })

  it('kurucuya fazladan alan verilse de dosyaya giremez (serileştirme reddeder)', () => {
    const list = build(before).list
    const tampered = { ...list, items: list.items.map((i) => ({ ...i, odds: 1.85 })) } as unknown as OpenList
    expect(() => serializeOpenList(tampered)).toThrow()
    expect(() => serializeOpenList({ ...list, extra: 1 } as unknown as OpenList)).toThrow()
  })
})

describe('üye sitesi: açık dosyanın okunması (hiçbir durumda çökmez)', () => {
  const valid = openListText(build(before).list)
  const respond = (status: number, body: string): OpenFetch => async () => ({ ok: status >= 200 && status < 300, status, text: async () => body })

  it('bugünün geçerli listesi gösterilir; istek önbelleksiz ve kimliksiz yapılır', async () => {
    const fetchImpl = vi.fn(respond(200, valid))
    const state = await loadOpenList(fetchImpl, '/gollazim-yayin/acik.json', DAY, 123)
    expect(state.kind).toBe('list')
    expect(fetchImpl).toHaveBeenCalledWith('/gollazim-yayin/acik.json?t=123', { cache: 'no-store', credentials: 'omit' })
  })

  it('dosya yok (404), ağ hatası, bozuk JSON, fazla alan, bilinmeyen sürüm ve çok büyük dosya: "gösterilecek liste yok"', async () => {
    const bad = JSON.parse(valid) as { items: Record<string, unknown>[] }
    const cases: OpenFetch[] = [
      respond(404, ''),
      respond(500, valid),
      async () => {
        throw new TypeError('ağ yok')
      },
      respond(200, '{bozuk'),
      respond(200, JSON.stringify({ ...bad, items: bad.items.map((i) => ({ ...i, odds: 2.1 })) })),
      respond(200, JSON.stringify({ ...bad, acikVersion: ACIK_VERSION + 1 })),
      respond(200, JSON.stringify({ ...bad, publishedAt: '2026-10-05T06:30:00.000Z' })),
      respond(200, ' '.repeat(70 * 1024)),
      respond(200, 'null'),
    ]
    for (const fetchImpl of cases) expect(await loadOpenList(fetchImpl, '/x/acik.json', DAY, 1)).toEqual({ kind: 'unavailable' })
  })

  it('başka bir güne ait ya da boş liste: "Bugün için paylaşılan liste yok"', async () => {
    expect(await loadOpenList(respond(200, valid), '/x/acik.json', PREVIOUS_DAY, 1)).toEqual({ kind: 'empty' })
    expect(await loadOpenList(respond(200, JSON.stringify({ acikVersion: 1, day: DAY, items: [] })), '/x/acik.json', DAY, 1)).toEqual({ kind: 'empty' })
  })

  it('okuyucu oturum deposuna, şifreli pakete ve anahtarlara dokunmaz', async () => {
    const touched: string[] = []
    const trap = new Proxy({}, { get: (_, key) => (touched.push(String(key)), undefined) })
    vi.stubGlobal('sessionStorage', trap)
    vi.stubGlobal('localStorage', trap)
    try {
      const urls: string[] = []
      await loadOpenList(async (url) => (urls.push(url), { ok: true, status: 200, text: async () => valid }), '/gollazim-yayin/acik.json', DAY, 1)
      expect(urls.every((u) => u.includes('acik.json') && !u.includes('paket.json'))).toBe(true)
      expect(touched).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('satır sınırı aşılırsa dosya reddedilir', () => {
    const item = (JSON.parse(valid) as OpenList).items[0]
    expect(parseOpenList({ acikVersion: 1, day: DAY, items: Array.from({ length: MAX_OPEN_ITEMS + 1 }, () => item) })).toBeNull()
  })
})

describe('giriş ekranı bölümleri', () => {
  const list = build(before).list
  const html = (state: Parameters<typeof MemberOpenList>[0]['state']) => renderToStaticMarkup(createElement(MemberOpenList, { state }))

  it('liste, yüzde notu (görselle aynı) ve saat bilgisi; boş ve erişilemeyen durum metinleri', () => {
    const shown = html({ kind: 'list', list })
    expect(shown).toContain(OPEN_TEXTS.percentNote)
    expect(OPEN_TEXTS.percentNote).toBe('Yüzde = geçmiş verilere dayanır; olasılık ya da kesinlik göstermez')
    expect(shown).toContain(list.items[0].home)
    expect(shown).toContain(`%${list.items[0].percent}`)
    expect(html({ kind: 'empty' })).toContain('Bugün için paylaşılan liste yok.')
    expect(html({ kind: 'unavailable' })).toContain('Şu an gösterilecek liste yok')
  })

  it('"Nasıl çalışır" mevcut yasal uyarı metnini ve 18+ uyarısını kullanır; üyelik/fiyat/satın alma dili ve bağlantı yoktur', () => {
    const how = renderToStaticMarkup(createElement(MemberHowItWorks))
    expect(how).toContain('bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+')
    const all = (how + html({ kind: 'list', list }) + html({ kind: 'empty' }) + html({ kind: 'unavailable' })).toLocaleLowerCase('tr')
    expect(all).not.toMatch(/<a\b|href=|<img\b|üyelik|üye ol|satın|fiyat|ücret|ödeme|abone|\bdm\b|telegram|instagram|whatsapp|garantili|kazandır|tavsiye ediyoruz/)
  })
})

describe('yayın komutu: açık dosya denetimi uygulamanın denetimiyle aynı kararı verir', () => {
  let checkOpenText: (text: string) => { ok: boolean; problems: string[] }
  let checkPackageText: (text: string) => { ok: boolean }
  beforeAll(async () => {
    checkOpenText = ((await import(/* @vite-ignore */ resolve('scripts/lib/acik-denetim.mjs'))) as { checkOpenText: typeof checkOpenText }).checkOpenText
    checkPackageText = ((await import(/* @vite-ignore */ resolve('scripts/lib/paket-denetim.mjs'))) as { checkPackageText: typeof checkPackageText }).checkPackageText
  })

  it('geçerli dosya iki tarafta da geçer; bozuk örneklerin hepsi iki tarafta da reddedilir', () => {
    const valid = openListText(build(before).list)
    const base = JSON.parse(valid) as { items: Record<string, unknown>[] }
    expect(checkOpenText(valid).ok).toBe(true)
    expect(parseOpenList(JSON.parse(valid))).not.toBeNull()
    const broken = [
      { ...base, items: base.items.map((i) => ({ ...i, odds: 1.9 })) },
      { ...base, items: base.items.map((i) => ({ ...i, note: 'x' })) },
      { ...base, items: base.items.map((i) => ({ ...i, percent: 120 })) },
      { ...base, items: base.items.map((i) => ({ ...i, stars: 0 })) },
      { ...base, items: base.items.map((i) => ({ ...i, time: '25:00' })) },
      { ...base, acikVersion: 2 },
      { ...base, day: '5 Ekim' },
      { ...base, members: [] },
      { acikVersion: 1, day: DAY },
    ]
    for (const value of broken) {
      expect(checkOpenText(JSON.stringify(value)).ok, JSON.stringify(value).slice(0, 80)).toBe(false)
      expect(parseOpenList(value)).toBeNull()
    }
  })

  it('açık dosya şifreli paket yerine yayınlanamaz', () => {
    expect(checkPackageText(openListText(build(before).list)).ok).toBe(false)
  })
})

function shiftTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const total = (h * 60 + m + minutes + 24 * 60) % (24 * 60)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
