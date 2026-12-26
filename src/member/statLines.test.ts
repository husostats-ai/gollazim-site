import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { withoutStatLines } from '../services/member/__fixtures__/oldStats'
import { DAY, memberInput, PREVIOUS_DAY, PUBLISHED_AT } from '../services/member/__fixtures__/rawData'
import { MEMBER_STAT_LINES_TEXTS } from '../services/member/labels'
import { buildMemberPayload, type MemberPayload } from '../services/member/payload'
import MemberShell from './MemberShell'
import MemberStatLines, { statLineDays } from './MemberStatLines'

// Üye sitesi "Öne çıkan veriler" sekmesi (paket sürümü 19+): paketteki hazır satırları gösterir.

const payload = buildMemberPayload(memberInput())
const html = (element: ReactElement, path = '/uye/veriler'): string => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))
const textOf = (markup: string): string => markup.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim()
const tab = (p: MemberPayload = payload) => html(createElement(MemberStatLines, { days: p.days, today: DAY }))
const shell = (p: MemberPayload) => html(createElement(MemberShell, { payload: p, now: Date.parse(PUBLISHED_AT) + 3_600_000, today: DAY, refreshError: null, onLogout: () => undefined, children: createElement('div') }))
const copy = (p: MemberPayload): MemberPayload => JSON.parse(JSON.stringify(p)) as MemberPayload

describe('üye sitesi: öne çıkan veriler sekmesi', () => {
  it('sabit uyarı en üstte; maç saati (TSİ), lig, takımlar ve satırlar; "lig ort." ayrı, küçük ve soluk', () => {
    const markup = tab()
    const text = textOf(markup)
    expect(text).toContain(MEMBER_STAT_LINES_TEXTS.disclaimer)
    expect(markup.indexOf('data-testid="member-stat-disclaimer"')).toBeLessThan(markup.indexOf('data-testid="member-stat-list"'))
    expect(text).toContain('12:00 TSİ')
    expect(text).toContain('Testland · Deneme Ligi')
    expect(text).toContain('Kuzey Yıldızı')
    expect(text).toContain('Güney Spor')
    expect(text).toContain("Kuzey Yıldızı: attığı golün %41'i ilk 30 dk'da (13/32)")
    expect(markup.match(/data-testid="member-stat-line"/g)).toHaveLength(3)
    const cmp = [...markup.matchAll(/<span class="([^"]*)" data-testid="member-stat-cmp">([^<]*)<\/span>/g)]
    expect(cmp.map((m) => m[2])).toEqual(['lig ort. %26', 'lig ort. %26', 'lig ort. %26'])
    for (const m of cmp) expect(m[1]).toMatch(/text-xs.*text-muted/)
    // Satır metni karşılaştırma parçasını içermez.
    expect(markup).not.toContain('· lig ort.')
  })

  it('logo ayarı açıkken takım logoları; kapalıyken yalnızca adlar', () => {
    expect(tab()).toMatch(/<img [^>]*src="https:\/\/cdn\.[^"]*kuzey-yildizi\.png"/)
    const noLogo = buildMemberPayload(memberInput({ teamLogos: false }))
    expect(tab(noLogo)).not.toMatch(/src="https?:/)
    expect(textOf(tab(noLogo))).toContain('Kuzey Yıldızı')
  })

  it('kopyalama, görsel ya da paylaşım aracı yok; bağlantı yok', () => {
    const markup = tab()
    expect(markup).not.toMatch(/<a\s|href=|download|clipboard/i)
    expect(textOf(markup)).not.toMatch(/kopyala|görsel|indir|paylaş|png/i)
    // Tek düğmeler gün seçicidir.
    expect(markup.match(/<button/g)).toHaveLength(markup.match(/data-testid="member-stat-day-\d+"/g)!.length)
  })

  it('boş gün: bugünse "Bugün için kriteri sağlayan veri yok."; önceki günde gün metni', () => {
    const empty = copy(payload)
    for (const d of empty.days) d.statLines = []
    const markup = tab(empty)
    expect(markup).toContain('data-testid="member-stat-empty"')
    expect(textOf(markup)).toContain('Bugün için kriteri sağlayan veri yok.')
    expect(textOf(markup)).toContain(MEMBER_STAT_LINES_TEXTS.disclaimer)
    const past = copy(empty)
    past.days = past.days.filter((d) => d.date === PREVIOUS_DAY)
    expect(textOf(tab(past))).toContain(MEMBER_STAT_LINES_TEXTS.emptyDay)
  })

  it('kalabalık gün: 100 maçın 300 satırı aynı kart düzeninde, paketteki sırayla; hiçbiri kesilmez', () => {
    const p = copy(payload)
    const day = p.days[0]
    const { match, lines } = day.statLines![0]
    const base = day.matches[match]
    day.matches = Array.from({ length: 100 }, (_, i) => ({ ...base, home: `Ev ${i}` }))
    day.statLines = day.matches.map((_, i) => ({ match: i, lines }))
    const markup = tab(p)
    expect(markup.match(/data-testid="member-stat-match"/g)).toHaveLength(100)
    expect(markup.match(/data-testid="member-stat-line"/g)).toHaveLength(300)
    expect(markup.indexOf('Ev 98')).toBeLessThan(markup.indexOf('Ev 99'))
  })

  it('sekme: sürüm 19+ pakette görünür; anahtar kapalıyken ve eski (sürüm 18) pakette yok, hata da yok', () => {
    expect(shell(payload)).toContain('data-testid="member-tab-stat-lines"')
    expect(shell(payload)).toContain(`>${MEMBER_STAT_LINES_TEXTS.tab}</a>`)
    const off = buildMemberPayload(memberInput({ statLines: false }))
    expect(statLineDays(off.days)).toEqual([])
    expect(shell(off)).not.toContain('member-tab-stat-lines')
    expect(tab(off)).toBe('')
    const v18 = copy(payload)
    ;(v18 as { v: number }).v = 18
    withoutStatLines(v18)
    expect(shell(v18)).not.toContain('member-tab-stat-lines')
    expect(shell(v18)).toContain('/uye/seri')
  })
})
