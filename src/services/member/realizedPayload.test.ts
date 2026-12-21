import { withoutTeam } from './__fixtures__/oldStats'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import AdminRealizedLine from '../../components/AdminRealizedLine'
import { CATEGORIES } from '../../config/categories'
import { REALIZED_MIN_N, realizedText, realizedTitle } from '../../config/realized'
import MemberAnalysis from '../../member/MemberAnalysis'
import type { Pick } from '../../types'
import { toAppDateTime } from '../../utils/date'
import { shiftDate } from '../../utils/format'
import { adminRealizedTitle, categoryRealizedRates } from '../stats/categoryRealized'
import { DAY, memberInput, PICKS, PUBLISHED_AT } from './__fixtures__/rawData'
import { buildMemberPayload, MEMBER_PAYLOAD_VERSION, type MemberPayload } from './payload'
import { assertMemberPayload, MemberPayloadError } from './schema'

// Sürüm 16: kategori başlıklarındaki "gerçekleşen oran" satırı. Yayın anında hesaplanır ve pakete gömülür;
// üye sitesi hesap yapmaz. Eski paket (alan yok) yeni sitede satırsız açılır.

/** Fikstürün kayıtlarına, ht05'te eşiği geçecek kadar sonuçlanmış kayıt eklenir */
const extraPicks: Pick[] = Array.from({ length: REALIZED_MIN_N }, (_, i) => {
  const date = shiftDate(DAY, -(i % 50))
  const matchId = `${date}|ek-ev-${i}|ek-dep-${i}`
  return { id: `${matchId}|ht05`, matchId, categoryId: 'ht05', date, percent: 90, threshold: 80, outcome: i % 4 === 0 ? 'lost' : 'won', frozenAt: `${date}T21:00:00.000Z` }
})
const payload = buildMemberPayload(memberInput({ picks: [...PICKS, ...extraPicks] }))
const text = JSON.stringify(payload)
const copy = (): MemberPayload => JSON.parse(text) as MemberPayload
const rejects = (change: (p: MemberPayload) => void) => () => {
  const p = copy()
  change(p)
  assertMemberPayload(p)
}
const html = (p: MemberPayload, categoryId: (typeof CATEGORIES)[number]['id'] = 'ht05') =>
  renderToStaticMarkup(createElement(MemberAnalysis, { payload: p, today: DAY, initialCategory: categoryId }))

describe('üye paketi: gerçekleşen oran (sürüm 16)', () => {
  it('paket sürümü 17 (alan sürüm 16\'da geldi); değerler admin ekranıyla aynı fonksiyondan, yayın anının Türkiye günüyle', () => {
    expect(MEMBER_PAYLOAD_VERSION).toBe(18)
    expect(payload.v).toBe(18)
    const today = toAppDateTime(new Date(PUBLISHED_AT)).date
    expect(payload.realized).toEqual(categoryRealizedRates([...PICKS, ...extraPicks], today))
    expect(payload.realized!.asOf).toBe(today)
    const ht05 = payload.realized!.categories.find((c) => c.categoryId === 'ht05')!
    expect(ht05.n).toBeGreaterThanOrEqual(REALIZED_MIN_N)
    expect(ht05.rate).not.toBeNull()
  })

  it('yalnızca gün aralığı ve kategori başına yüzde ile sayı: kayıt, maç ve kimlik girmez', () => {
    const r = payload.realized!
    expect(Object.keys(r).sort()).toEqual(['asOf', 'categories', 'end', 'start'])
    for (const c of r.categories) expect(Object.keys(c).sort()).toEqual(['categoryId', 'n', 'rate'])
    const json = JSON.stringify(r)
    for (const p of extraPicks.slice(0, 5)) expect(json).not.toContain(p.matchId)
    for (const word of ['matchId', 'percent', 'frozenAt', 'outcome', 'won', 'lost']) expect(json).not.toContain(`"${word}"`)
  })

  it('hiç sonuçlanmış kayıt yoksa alan null; şema kabul eder', () => {
    const empty = buildMemberPayload(memberInput({ picks: [], shared: [] }))
    expect(empty.realized).toBeNull()
    expect(() => assertMemberPayload(empty)).not.toThrow()
  })

  it('şema: biçimi ya da tutarlılığı bozuk değer reddedilir', () => {
    expect(() => assertMemberPayload(copy())).not.toThrow()
    expect(rejects((p) => void delete p.realized)).toThrow('eksik alan: realized')
    expect(rejects((p) => void ((p.realized as unknown as Record<string, unknown>).picks = []))).toThrow('izinli olmayan alan: picks')
    expect(rejects((p) => void ((p.realized!.categories[0] as unknown as Record<string, unknown>).won = 3))).toThrow('izinli olmayan alan: won')
    const idx = payload.realized!.categories.findIndex((c) => c.categoryId === 'ht05')
    const small = payload.realized!.categories.findIndex((c) => c.n < REALIZED_MIN_N)
    expect(rejects((p) => void (p.realized!.categories[small].rate = 50))).toThrow(`n < ${REALIZED_MIN_N} iken yüzde bulunamaz`)
    expect(rejects((p) => void (p.realized!.categories[idx].rate = null))).toThrow(MemberPayloadError)
    expect(rejects((p) => void (p.realized!.categories[idx].rate = 101))).toThrow(MemberPayloadError)
    expect(rejects((p) => void (p.realized!.categories[idx].rate = 63.5))).toThrow(MemberPayloadError)
    expect(rejects((p) => void (p.realized!.categories[idx].n = -1))).toThrow(MemberPayloadError)
    expect(rejects((p) => void p.realized!.categories.reverse())).toThrow('kayıt defterindeki sırayla olmalı')
    expect(rejects((p) => void p.realized!.categories.pop())).toThrow('her kategori bir kez bulunmalı')
    expect(rejects((p) => void (p.realized!.start = shiftDate(p.realized!.start, 1)))).toThrow('pencere 60 gün olmalı')
    expect(rejects((p) => void (p.realized!.end = shiftDate(p.realized!.asOf, 1)))).toThrow('hesap gününden sonra olamaz')
    expect(rejects((p) => void (p.realized!.asOf = '10.12.2026'))).toThrow(MemberPayloadError)
  })

  it('YENİ SİTE + ESKİ PAKET: sürüm 15 paket (alan yok) açılır; satır çizilmez, hata yok', () => {
    const v15 = copy()
    ;(v15 as { v: number }).v = 15
    delete v15.realized
    withoutTeam(v15)
    expect('realized' in v15).toBe(false)
    expect(() => assertMemberPayload(v15)).not.toThrow()
    const markup = html(v15)
    expect(markup).toContain('data-testid="member-cards"')
    expect(markup).not.toContain('data-testid="realized-')
    expect(markup).not.toContain('gerçekleşti')
    // Alan null olan sürüm 16 paket de satırsız çizilir.
    const none = copy()
    none.realized = null
    expect(html(none)).not.toContain('data-testid="realized-')
  })

  it('ESKİ SİTE + YENİ PAKET: sürüm 15 kuralları alanı reddeder; sürüm 18 desteklenmez', () => {
    // Sürüm 15 üye sitesi sürüm 16 paketi "desteklenmeyen paket sürümü" ile reddeder (admin yayından önce uyarır:
    // siteVersionStatus 'incompatible'). Aynı paket sürüm 15 kurallarıyla denetlense de yeni alan reddedilir.
    expect(rejects((p) => void ((p as { v: number }).v = 15))).toThrow('izinli olmayan alan: realized')
    expect(rejects((p) => void ((p as { v: number }).v = 19))).toThrow('desteklenmeyen paket sürümü')
  })

  it('üye sitesi: satır kategori başlığının altında; yüzde vurgulu, ipucu "oran" sözcüğü içermez', () => {
    const markup = html(payload, 'ht05')
    const ht05 = payload.realized!.categories.find((c) => c.categoryId === 'ht05')!
    expect(markup).toContain('data-testid="realized-ht05"')
    expect(markup).toContain(`<span class="font-bold text-brand">%${ht05.rate}</span>`)
    expect(markup).toContain(`title="${realizedTitle(payload.realized!)}"`)
    expect(markup.replace(/<[^>]+>/g, '')).toContain(realizedText(ht05))
    // Satır, liste başlığı satırından sonra ve kartlardan önce gelir.
    expect(markup.indexOf('data-testid="member-list-meta"')).toBeLessThan(markup.indexOf('data-testid="realized-ht05"'))
    expect(markup.indexOf('data-testid="realized-ht05"')).toBeLessThan(markup.indexOf('data-testid="member-cards"'))
    // Az kayıtlı kategoride yüzde yok.
    const small = payload.realized!.categories.find((c) => c.n < REALIZED_MIN_N && payload.days[0].lists.find((l) => l.categoryId === c.categoryId)?.items.length)
    if (small) expect(html(payload, small.categoryId).replace(/<[^>]+>/g, '')).toContain(`Yeterli veri yok (n=${small.n})`)
  })

  it('admin satırı: aynı değerler, istenen ipucu; hesap yoksa çizilmez', () => {
    const rates = payload.realized!
    const markup = renderToStaticMarkup(createElement(AdminRealizedLine, { rates, categoryId: 'ht05', className: 'text-lg' }))
    expect(markup).toContain('class="text-muted text-lg"')
    expect(markup).toContain(`title="${adminRealizedTitle(rates)}"`)
    expect(adminRealizedTitle(rates)).toContain('Listelenen kayıtların gerçekleşme oranı, tarih aralığı: ')
    expect(renderToStaticMarkup(createElement(AdminRealizedLine, { rates: null, categoryId: 'ht05' }))).toBe('')
  })
})
