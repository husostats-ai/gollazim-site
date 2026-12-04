import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import TeamForm, { csText, FORM_TITLE, formLetters, formSpoken, GOALS_TITLE, goalsText, type TeamFormValue } from './TeamForm'

const FULL: TeamFormValue = { last: 'WWDDL', gf: 6, ga: 4, cs: 60 }
const render = (props: Parameters<typeof TeamForm>[0]): string => renderToStaticMarkup(createElement(TeamForm, props))
const visible = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('form harfleri', () => {
  it('W/D/L -> G/B/M; sıra korunur (en sağdaki en yeni)', () => {
    expect(formLetters('WWDDL').map((l) => l.letter)).toEqual(['G', 'G', 'B', 'B', 'M'])
    expect(formLetters('LDW').map((l) => l.letter)).toEqual(['M', 'B', 'G'])
    expect(formLetters('W').map((l) => l.label)).toEqual(['Galibiyet'])
    expect(formSpoken('WDL')).toBe('Galibiyet, Beraberlik, Mağlubiyet')
  })

  it('her sonucun kendi rengi vardır; harf her zaman yazar', () => {
    const [g, b, m] = formLetters('WDL')
    expect(g.tone).toContain('text-win')
    expect(b.tone).toContain('text-warn')
    expect(m.tone).toContain('text-loss-text')
    expect(new Set([g.tone, b.tone, m.tone]).size).toBe(3)
  })

  it('eksik, boş ya da bozuk form: kutucuk yok (uydurulmaz)', () => {
    for (const bad of [null, '', 'WWXDL', 'wwdl', 'WWWWWW', 'G']) expect(formLetters(bad), String(bad)).toEqual([])
  })
})

describe('form satırları', () => {
  it('iki taraf: başlık, harfler; sezon golü ve gol yemediği maç ayrı satırda', () => {
    const html = render({ home: FULL, away: { last: 'LDW', gf: 4, ga: 5, cs: 20 } })
    const text = visible(html)
    // Başlık yalnızca formu anlatır; gol son 5 maçın değil sezonun toplamıdır, kendi etiketiyle yazar.
    expect(text.startsWith(`${FORM_TITLE} Ev `)).toBe(true)
    expect(FORM_TITLE).toBe('Son 5 maç (sağdaki en yeni)')
    expect(text).not.toMatch(/Gol: \d|attığı–yediği ·|· Sezon golü/)
    expect(text).toContain('Ev Galibiyet, Galibiyet, Beraberlik, Beraberlik, Mağlubiyet G G B B M Sezon golü (attığı–yediği): 6–4 Gol yemediği maç: %60')
    expect(text).toContain('Dep Mağlubiyet, Beraberlik, Galibiyet M B G Sezon golü (attığı–yediği): 4–5 Gol yemediği maç: %20')
    expect(goalsText(6, 4)).toBe('Sezon golü (attığı–yediği): 6–4')
    // Sezon satırı kutucuk satırından ayrı bir paragraftır.
    expect(html.match(/<p class="pl-9[^"]*" data-testid="team-form-season">/g)).toHaveLength(2)
    // Gol, kutucukların satırında (aynı <div>) değildir.
    expect(html).not.toMatch(/data-testid="team-form-letters"(?:(?!<\/div>).)*team-form-goals/)
    expect(csText(25)).toBe('Gol yemediği maç: %25')
    // Renk tek başına anlam taşımaz: kutucuklar süs sayılır, ekran okuyucu tam adları okur.
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(8)
    expect(html).toContain('class="sr-only"')
    // İpucu (title) yoktur: üye sayfasında yasaktır; "Gol"ün anlamı başlıkta yazar.
    expect(html).not.toMatch(/\stitle="/)
    expect(GOALS_TITLE).toBe('Sezon golü (attığı–yediği)')
  })

  it('eksik alan yazılmaz: form yoksa kutucuk ve "Son 5 maç" başlığı, CS yoksa değeri yok', () => {
    const html = render({ home: { last: null, gf: 0, ga: 0, cs: null }, away: null })
    expect(visible(html)).toBe('Ev Sezon golü (attığı–yediği): 0–0')
    expect(html).not.toContain('team-form-letters')
    expect(html).not.toContain('team-form-cs')
    expect(html).not.toContain('data-side="Dep"')
  })

  it('iki taraf da yoksa hiçbir şey çizilmez', () => {
    expect(render({ home: null, away: null })).toBe('')
  })

  it('not ve alt satır yalnızca verilirse çizilir (admin)', () => {
    const plain = render({ home: FULL, away: null })
    expect(plain).not.toContain('team-form-note')
    const admin = visible(render({ home: FULL, away: null, notes: { home: 'CSV turu tabloyla uyuşmuyor · üyeye gitmez' }, footer: 'CSV turu 6 · tablo MP 4 / 5' }))
    expect(admin).toContain('Sezon golü (attığı–yediği): 6–4 Gol yemediği maç: %60 CSV turu tabloyla uyuşmuyor · üyeye gitmez')
    expect(admin.endsWith('CSV turu 6 · tablo MP 4 / 5')).toBe(true)
  })

  it('üye sayfasında yasak kelime yok: metinler ve çizilen satırlar', () => {
    const FORBIDDEN = /oran|piyasa|xg|csv|kaynak|footystats|bağlantı|https?:|www\.|odds|ortalama|bahis|kupon|iddaa|banko|clean sheet|\bkg\b/
    const member = visible(render({ home: FULL, away: FULL })).toLocaleLowerCase('tr')
    expect(FORBIDDEN.exec(member)?.[0] ?? null).toBeNull()
    for (const text of [FORM_TITLE, GOALS_TITLE, csText(25), formSpoken('WDL')]) expect(FORBIDDEN.exec(text.toLocaleLowerCase('tr'))?.[0] ?? null, text).toBeNull()
  })
})
