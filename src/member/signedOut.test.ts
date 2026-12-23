import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CATEGORIES, GROUPS } from '../config/categories'
import { LOGIN_TEXTS } from '../config/openTexts'
import { DAY, memberInput } from '../services/member/__fixtures__/rawData'
import { buildMemberPayload } from '../services/member/payload'
import MemberAnalysis from './MemberAnalysis'
import MemberLogin, { loginDialogReducer, type LoginDialogState } from './MemberLogin'

// GİRİŞ YAPILMAMIŞ ANA EKRAN: açık bölüm, Nasıl çalışır ve "Üye girişi"; kilitli kategori kartı yoktur.

const noop = () => undefined
const html = (props: Partial<Parameters<typeof MemberLogin>[0]> = {}) =>
  renderToStaticMarkup(createElement(MemberLogin, { busy: false, error: null, notice: null, onLogin: noop, initialAccepted: true, ...props }))
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const payload = buildMemberPayload(memberInput())
const closed: LoginDialogState = { open: false }

describe('akış: "Üye girişi"ne basınca giriş penceresi', () => {
  it('"Üye girişi" pencereyi açar; vazgeçince kapanır, ana ekran kalır; giriş sürerken vazgeçilemez', () => {
    const open: LoginDialogState = { open: true }
    expect(loginDialogReducer(closed, { type: 'open' })).toEqual(open)
    expect(loginDialogReducer(open, { type: 'cancel', busy: false })).toEqual(closed)
    expect(loginDialogReducer(open, { type: 'cancel', busy: true })).toBe(open)
    const markup = html()
    expect(markup).toContain('data-testid="member-home"')
    expect(markup).not.toContain('member-login-dialog')
    expect(markup).not.toContain('member-username')
  })

  it('açılışta ana ekran: üstte Günün paylaşılanları, altta Nasıl çalışır, sonra "Üye girişi"; giriş formu kapalı', () => {
    const markup = html({ intro: createElement('section', { 'data-testid': 'ust' }), outro: createElement('section', { 'data-testid': 'alt' }) })
    const at = (id: string) => markup.indexOf(`data-testid="${id}"`)
    expect(at('ust')).toBeGreaterThan(-1)
    expect(at('ust')).toBeLessThan(at('alt'))
    expect(at('alt')).toBeLessThan(at('member-open-login'))
    expect(markup).not.toContain('<form')
  })

  it('yasal uyarı kabul edilmeden açık bölüm çizilmez (acik.json isteği de gitmez); Nasıl çalışır etkisiz görünür', () => {
    const before = html({ initialAccepted: false, intro: createElement('section', { 'data-testid': 'ust' }), outro: createElement('section', { 'data-testid': 'alt' }) })
    expect(before).not.toContain('data-testid="ust"')
    expect(before).toContain('data-testid="alt"')
    expect(before).toContain('data-testid="member-legal"')
    expect(html({ intro: createElement('section', { 'data-testid': 'ust' }) })).toContain('data-testid="ust"')
  })

  it('pencere: başlık, nötr açıklama, Vazgeç ve form; arkadaki ana ekran etkisiz', () => {
    const markup = html({ initialLoginOpen: true })
    const dialog = /<div[^>]*role="dialog"[^>]*>/.exec(markup)![0]
    expect(dialog).toContain('aria-modal="true"')
    expect(textOf(markup)).toContain(LOGIN_TEXTS.loginLead)
    expect(LOGIN_TEXTS.loginLead).toBe('Üyelik bilgilerinizle giriş yapın.')
    expect(markup).toContain('data-testid="member-login-cancel"')
    expect(markup).toContain('data-testid="member-username"')
    expect(/<div[^>]*data-testid="member-home"[^>]*>/.exec(markup)![0]).toMatch(/inert=""/)
  })

  it('başarısız girişte pencere hata metniyle açık kalır; uyarıyla dönülünce pencere açık başlar', () => {
    expect(html({ initialLoginOpen: true, error: 'credentials' })).toContain('data-testid="member-error"')
    expect(html({ notice: 'expired' })).toContain('member-login-dialog')
    expect(html({ error: 'network', onRetry: noop })).toContain('member-retry')
  })

  it('başarıdan sonra ilk dolu liste açılır ve bütün dolu kategoriler seçilebilir', () => {
    const filled = payload.days[0].lists.filter((l) => l.items.length > 0).map((l) => l.categoryId)
    expect(filled.length).toBeGreaterThan(1)
    const markup = renderToStaticMarkup(createElement(MemberAnalysis, { payload, today: DAY }))
    expect(/aria-selected="true"[^>]*data-testid="member-category-([a-zA-Z0-9]+)"/.exec(markup)?.[1]).toBe(filled[0])
    for (const id of filled) expect(markup).toContain(`data-testid="member-category-${id}"`)
  })
})

describe('kilitli kategori kartı yoktur', () => {
  it('giriş yapılmamış hiçbir durumda (ilk açılış, yasal uyarı, uyarı, hata, Yeniden dene) kart, kategori ya da grup adı çizilmez', () => {
    const screens = [
      html(),
      html({ appMode: true }),
      html({ initialAccepted: false }),
      html({ initialLoginOpen: true }),
      html({ busy: true, initialLoginOpen: true }),
      html({ notice: 'expired' }),
      html({ notice: 'revoked' }),
      ...(['credentials', 'network', 'missing', 'corrupt'] as const).map((error) => html({ error, onRetry: noop })),
    ]
    for (const markup of screens) {
      expect(markup).not.toContain('member-locked')
      const text = textOf(markup)
      expect(text).not.toMatch(/KATEGORİLER|Listeleri görmek için/)
      for (const { label } of [...CATEGORIES, ...GROUPS]) expect(text).not.toContain(label)
    }
  })
})
