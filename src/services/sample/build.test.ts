import { describe, expect, it } from 'vitest'
import { CATEGORIES, MAX_MATCHES_PER_CATEGORY } from '../../config/categories'
import { SAMPLE_LIMIT } from '../../config/samplePage'
import { parseSampleData } from '../../sample/data'
import { makeMatch } from '../analysis/testUtils'
import { DAY, memberInput, PREVIOUS_DAY } from '../member/__fixtures__/rawData'
import { buildMemberPayload } from '../member/payload'
import { buildSampleData } from './build'

// Örnek sayfa verisi = üye paketindeki günün listelerinin ilk 5'i; başka hiçbir şey.
const payload = buildMemberPayload(memberInput())
const day = payload.days.find((d) => d.date === DAY)!
const sample = buildSampleData(payload, DAY)

describe('örnek sayfa verisi: üyelerin listesinin ilk 5\'i', () => {
  it('her kategoride en fazla 5 maç; sıra ve yüzde üye listesindekiyle aynı', () => {
    expect(SAMPLE_LIMIT).toBe(5)
    for (const list of sample.lists) {
      const member = day.lists.find((l) => l.categoryId === list.categoryId)!
      expect(list.items.length).toBe(Math.min(SAMPLE_LIMIT, member.items.length))
      expect(list.items).toEqual(
        member.items.slice(0, SAMPLE_LIMIT).map((item) => {
          const m = day.matches[item.match]
          return { home: m.home, away: m.away, league: m.league, time: m.time, percent: item.percent }
        }),
      )
    }
  })

  it('kategoriler üye paketindeki (boş olmayan) listelerle ve kayıt defteri sırasıyla aynı', () => {
    const order = CATEGORIES.map((c) => c.id)
    expect(sample.lists.map((l) => l.categoryId)).toEqual(day.lists.filter((l) => l.items.length > 0).map((l) => l.categoryId))
    expect(sample.lists.map((l) => order.indexOf(l.categoryId as (typeof order)[number]))).toEqual([...sample.lists.map((l) => order.indexOf(l.categoryId as (typeof order)[number]))].sort((a, b) => a - b))
  })

  it('20 maçlık listede yalnızca ilk 5 (15\'lik listenin 6.-15. sırası girmez)', () => {
    const many = Array.from({ length: 20 }, (_, i) => makeMatch({ over25Pct: 80 + i }, { id: `cok-${i}`, date: DAY, home: `Ev ${i}`, away: `Dep ${i}` }))
    const p = buildMemberPayload(memberInput({ days: [{ date: DAY, matches: many, results: [] }], picks: [], shared: [], leagueTables: [] }))
    const over25 = buildSampleData(p, DAY).lists.find((l) => l.categoryId === 'over25')!
    expect(p.days[0].lists.find((l) => l.categoryId === 'over25')!.items).toHaveLength(MAX_MATCHES_PER_CATEGORY)
    expect(over25.items.map((i) => i.percent)).toEqual([99, 98, 97, 96, 95])
    const text = JSON.stringify(buildSampleData(p, DAY))
    for (let i = 0; i < 15; i++) expect(text.includes(`"Ev ${i}"`)).toBe(false) // 85–99 arası ilk 5: Ev 19..15
    expect(['Ev 19', 'Ev 18', 'Ev 17', 'Ev 16', 'Ev 15'].every((h) => text.includes(`"${h}"`))).toBe(true)
  })

  it('5\'ten az maç varsa olan kadarı; boş kategori hiç yazılmaz', () => {
    const few = Array.from({ length: 2 }, (_, i) => makeMatch({ over25Pct: 90 + i }, { id: `az-${i}`, date: DAY, home: `Az ${i}`, away: `Dep ${i}` }))
    const p = buildMemberPayload(memberInput({ days: [{ date: DAY, matches: few, results: [] }], picks: [], shared: [], leagueTables: [] }))
    const s = buildSampleData(p, DAY)
    expect(s.lists.find((l) => l.categoryId === 'over25')!.items).toHaveLength(2)
    expect(s.lists.every((l) => l.items.length > 0)).toBe(true)
  })

  it('pencere ve biçim: sayfanın ayrıştırıcısı dosyayı aynen kabul eder', () => {
    expect(sample.opensAt).toBe('2026-10-05T07:00:00.000Z')
    expect(sample.closesAt).toBe('2026-10-06T05:00:00.000Z')
    expect(parseSampleData(JSON.parse(JSON.stringify(sample)))).toEqual(sample)
  })
})

describe('örnek sayfa verisinde sızıntı yok', () => {
  const text = JSON.stringify(sample)

  it('yalnızca beş alan: model, yıldız, geçmiş veri, piyasa, AI, not, form, sıra, sonuç ve skor yok', () => {
    for (const list of sample.lists) for (const item of list.items) expect(Object.keys(item).sort()).toEqual(['away', 'home', 'league', 'percent', 'time'])
    for (const key of ['model', 'stars', 'reliability', 'sample', 'mkt', 'ai', 'note', 'Form', 'Standing', 'outcome', 'detail', 'score', 'status', 'others', 'statistics', 'streak', 'highlights', 'publishedAt'])
      expect(text.includes(`"${key}`)).toBe(false)
  })

  it('diğer günlerin verisi yok', () => {
    const previous = payload.days.find((d) => d.date === PREVIOUS_DAY)
    expect(previous).toBeDefined()
    const todayTeams = new Set(day.matches.flatMap((m) => [m.home, m.away]))
    const onlyPrevious = previous!.matches.flatMap((m) => [m.home, m.away]).filter((t) => !todayTeams.has(t))
    expect(onlyPrevious.length).toBeGreaterThan(0)
    for (const team of onlyPrevious) expect(text.includes(JSON.stringify(team))).toBe(false)
    expect(text.includes(PREVIOUS_DAY)).toBe(false)
  })

  it('tam liste girmez: 15 maçlık listeden yalnızca 5 maç ve yalnızca o maçlar', () => {
    const many = Array.from({ length: 20 }, (_, i) => makeMatch({ over25Pct: 80 + i }, { id: `cok-${i}`, date: DAY, home: `Ev ${i}`, away: `Dep ${i}` }))
    const p = buildMemberPayload(memberInput({ days: [{ date: DAY, matches: many, results: [] }], picks: [], shared: [], leagueTables: [] }))
    const s = buildSampleData(p, DAY)
    const items = s.lists.reduce((n, l) => n + l.items.length, 0)
    const memberItems = p.days[0].lists.reduce((n, l) => n + l.items.length, 0)
    expect(items).toBeLessThanOrEqual(s.lists.length * SAMPLE_LIMIT)
    expect(memberItems).toBeGreaterThan(items)
    expect(new Set(s.lists.flatMap((l) => l.items.map((i) => i.home))).size).toBeLessThan(p.days[0].matches.length)
  })
})
