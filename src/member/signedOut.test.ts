import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../config/categories'
import { LOCKED_TEXTS } from '../config/openTexts'
import { DAY, memberInput } from '../services/member/__fixtures__/rawData'
import { buildMemberPayload } from '../services/member/payload'
import MemberAnalysis from './MemberAnalysis'
import { targetDayIndex } from './view'
import MemberLogin, { loginDialogReducer, MemberLockedCategories, type LoginDialogState } from './MemberLogin'

// GİRİŞ YAPILMAMIŞ ANA EKRAN: önce açık ekran, kategoriye basınca giriş penceresi.

const noop = () => undefined
const html = (props: Partial<Parameters<typeof MemberLogin>[0]> = {}) =>
  renderToStaticMarkup(createElement(MemberLogin, { busy: false, error: null, notice: null, onLogin: noop, initialAccepted: true, ...props }))
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const payload = buildMemberPayload(memberInput())
const closed: LoginDialogState = { open: false, target: null }

describe('akış: kategoriye basınca giriş penceresi', () => {
  it('kategoriye basınca pencere o kategori hedefiyle açılır; "Üye girişi" hedefsiz açar', () => {
    expect(loginDialogReducer(closed, { type: 'open', target: 'btts' })).toEqual({ open: true, target: 'btts' })
    expect(loginDialogReducer(closed, { type: 'open', target: null })).toEqual({ open: true, target: null })
    // Başka bir kategoriye basılırsa hedef değişir.
    expect(loginDialogReducer({ open: true, target: 'btts' }, { type: 'open', target: 'over25' }).target).toBe('over25')
  })

  it('vazgeçince pencere kapanır, hedef bırakılır, ana ekran kalır; giriş sürerken vazgeçilemez', () => {
    const open: LoginDialogState = { open: true, target: 'btts' }
    expect(loginDialogReducer(open, { type: 'cancel', busy: false })).toEqual(closed)
    expect(loginDialogReducer(open, { type: 'cancel', busy: true })).toBe(open)
    const markup = html()
    expect(markup).toContain('data-testid="member-home"')
    expect(markup).not.toContain('member-login-dialog')
    expect(markup).not.toContain('member-username')
  })

  it('açılışta ana ekran: üstte Günün paylaşılanları, ortada kilitli kategoriler, altta Nasıl çalışır; giriş formu kapalı', () => {
    const markup = html({ intro: createElement('section', { 'data-testid': 'ust' }), outro: createElement('section', { 'data-testid': 'alt' }) })
    const at = (id: string) => markup.indexOf(`data-testid="${id}"`)
    expect(at('ust')).toBeGreaterThan(-1)
    expect(at('ust')).toBeLessThan(at('member-locked'))
    expect(at('member-locked')).toBeLessThan(at('alt'))
    expect(at('alt')).toBeLessThan(at('member-open-login'))
    expect(markup).not.toContain('<form')
  })

  it('yasal uyarı kabul edilmeden açık bölüm çizilmez (acik.json isteği de gitmez); kilitli liste ve Nasıl çalışır etkisiz görünür', () => {
    const before = html({ initialAccepted: false, intro: createElement('section', { 'data-testid': 'ust' }), outro: createElement('section', { 'data-testid': 'alt' }) })
    expect(before).not.toContain('data-testid="ust"')
    expect(before).toContain('data-testid="alt"')
    expect(before).toContain('data-testid="member-legal"')
    expect(html({ intro: createElement('section', { 'data-testid': 'ust' }) })).toContain('data-testid="ust"')
  })

  it('pencere: başlık, nötr açıklama, hedef kategori adı, Vazgeç ve form; arkadaki ana ekran etkisiz', () => {
    const markup = html({ initialLoginOpen: true, initialTarget: 'btts' })
    const dialog = /<div[^>]*role="dialog"[^>]*>/.exec(markup)![0]
    expect(dialog).toContain('aria-modal="true"')
    expect(dialog).toContain('data-target="btts"')
    expect(textOf(markup)).toContain(LOCKED_TEXTS.loginLead)
    expect(LOCKED_TEXTS.loginLead).toBe('Üyelik bilgilerinizle giriş yapın.')
    expect(textOf(/data-testid="member-login-target"[\s\S]*?<\/p>/.exec(markup)![0])).toContain(CATEGORIES.find((c) => c.id === 'btts')!.label)
    expect(markup).toContain('data-testid="member-login-cancel"')
    expect(markup).toContain('data-testid="member-username"')
    expect(/<div[^>]*data-testid="member-home"[^>]*>/.exec(markup)![0]).toMatch(/inert=""/)
  })

  it('başarısız girişte pencere hata metniyle açık kalır (hedef korunur); uyarıyla dönülünce pencere açık başlar', () => {
    const failed = html({ initialLoginOpen: true, initialTarget: 'over25', error: 'credentials' })
    expect(failed).toContain('data-testid="member-error"')
    expect(failed).toContain('data-target="over25"')
    expect(html({ notice: 'expired' })).toContain('member-login-dialog')
    expect(html({ error: 'network', onRetry: noop })).toContain('member-retry')
  })

  it('başarıdan sonra hedef kategori açılır (MemberApp hedefi MemberAnalysis’e verir)', () => {
    const filled = payload.days[0].lists.filter((l) => l.items.length > 0).map((l) => l.categoryId)
    expect(filled.length).toBeGreaterThan(1)
    const target = filled[filled.length - 1]
    const markup = renderToStaticMarkup(createElement(MemberAnalysis, { payload, today: DAY, initialCategory: target }))
    expect(/aria-selected="true"[^>]*data-testid="member-category-([a-zA-Z0-9]+)"/.exec(markup)?.[1]).toBe(target)
    // Hedefsiz girişte (Üye girişi) ilk dolu liste açılır.
    const plain = renderToStaticMarkup(createElement(MemberAnalysis, { payload, today: DAY }))
    expect(/aria-selected="true"[^>]*data-testid="member-category-([a-zA-Z0-9]+)"/.exec(plain)?.[1]).toBe(filled[0])
  })
})

describe('girişten sonra açılacak gün', () => {
  const day = (ids: string[], empty: string[] = []) => ({ lists: [...ids.map((categoryId) => ({ categoryId, items: [{}] })), ...empty.map((categoryId) => ({ categoryId, items: [] }))] }) as never
  const days = [day(['over25'], ['btts']), day(['btts']), day(['btts', 'cards35'])]

  it('hedef bugün doluysa bugün; değilse dolu olduğu en yakın gün; hiç yoksa ya da hedef yoksa ilk gün', () => {
    expect(targetDayIndex(days, 'over25')).toBe(0)
    expect(targetDayIndex(days, 'btts')).toBe(1)
    expect(targetDayIndex(days, 'cards35')).toBe(2)
    expect(targetDayIndex(days, 'corners85')).toBe(0)
    expect(targetDayIndex(days, null)).toBe(0)
    expect(targetDayIndex([], 'btts')).toBe(0)
  })
})

describe('kilitli kategori listesi: yalnızca sabit adlar', () => {
  const markup = renderToStaticMarkup(createElement(MemberLockedCategories, { onPick: noop }))
  const buttons = [...markup.matchAll(/<button[^>]*data-testid="member-locked-([a-zA-Z0-9]+)"[^>]*>([\s\S]*?)<\/button>/g)]

  it('kayıt defterindeki her kategori bir kez, sırayla; düğme metni yalnızca kategori adı', () => {
    expect(buttons.map((b) => b[1]).sort()).toEqual(CATEGORIES.map((c) => c.id).sort())
    for (const [, id, inner] of buttons) expect(textOf(inner)).toBe(CATEGORIES.find((c) => c.id === id)!.label)
  })

  it('sayı, yüzde, yıldız, oran ya da veri yoktur; pakete ve oturuma bağlı değildir (yalnızca sabit metin)', () => {
    const labels = CATEGORIES.map((c) => c.label)
    let rest = textOf(markup)
    for (const label of [...labels].sort((a, b) => b.length - a.length)) rest = rest.replace(label, '')
    for (const fixed of [LOCKED_TEXTS.title, LOCKED_TEXTS.intro]) rest = rest.replace(fixed, '')
    // Grup başlıkları dışında hiçbir şey kalmaz; kalan metinde rakam, yüzde ya da yıldız yoktur.
    expect(rest).not.toMatch(/[0-9%★☆]/)
    expect(markup).not.toMatch(/analiz|maç|yüzde|oran|tuttu/i)
    // Bileşen yalnızca onPick alır: veri girdisi yoktur.
    expect(MemberLockedCategories.length).toBe(1)
  })

  it('her düğmenin erişilebilir adı "giriş gerekli" der; logo ya da görsel yok', () => {
    for (const [whole] of buttons) expect(whole).toMatch(/aria-label="[^"]+: giriş gerekli"/)
    expect(markup).not.toMatch(/<img\b|<a\b/)
  })
})
