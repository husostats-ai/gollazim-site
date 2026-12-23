import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_MEMBER_TEXTS } from '../config/memberTexts'
import { APP_MODE_TEXTS, LOGIN_TEXTS } from '../config/openTexts'
import { MEMBER_ERROR_TEXTS, MEMBER_NOTICE_TEXTS } from '../services/member/labels'
import type { OpenList } from '../services/member/openSchema'
import { APP_MODE_FLAG, detectAppMode, readAppMode } from './appMode'
import MemberLogin from './MemberLogin'
import { pwaBarView } from './pwa/PwaBar'
import { MemberHowItWorks, MemberOpenList } from './MemberOpenSection'

// UYGULAMA MODU (Android TWA): tespit ve "uygulama içinde satın alma yönlendirmesi yok" denetimi.

/**
 * Uygulama modunda giriş yapmadan görülen sayfada GEÇMEMESİ gereken ifadeler (küçük harfle; sözcük
 * sınırıyla aranır). Google Play kuralı: uygulama içinde üyelik satın alma, fiyat, mesajla üyelik,
 * "üye ol", dış satın alma sayfası ve sosyal medya yönlendirmesi yoktur. Liste buradan genişletilir.
 */
export const APP_FORBIDDEN_WORDS = [
  'satın',
  'satin al',
  'fiyat',
  'ücret',
  'ödeme',
  'abone',
  'abonelik',
  'üyelik',
  'üye ol',
  'kayıt ol',
  'dm',
  'mesaj at',
  'yaz bize',
  'iletişim',
  'telegram',
  'instagram',
  't.me',
  'whatsapp',
  'x.com',
  'twitter',
  '@gollazim',
  '@footveri',
  '₺',
  'tl',
  'indirim',
  'paket satın',
  'premium',
  'vip',
]

/** Web'de (uygulama dışı) izin verilen tek ifade: giriş penceresindeki "Üyelik bilgilerinizle giriş yapın." */
export const WEB_ALLOWED_WORDS = ['üyelik']

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const W = 'a-zçğıöşü0-9'
/** Sayfa metninde geçen yasak ifadeler */
const forbiddenIn = (html: string, words: readonly string[] = APP_FORBIDDEN_WORDS): string[] => {
  const text = html.replace(/<[^>]+>/g, ' ').toLocaleLowerCase('tr')
  return words.filter((word) => new RegExp(`(^|[^${W}])${escape(word)}([^${W}]|$)`).test(text))
}

const store = () => {
  const data = new Map<string, string>()
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

describe('uygulama modu tespiti', () => {
  it('kapalı: normal web adresi, arama motoru ya da başka site referrer’ı, boş giriş', () => {
    for (const input of [
      { search: '', referrer: '', remembered: false },
      { search: '?x=1', referrer: 'https://www.google.com/', remembered: false },
      { search: '?utm=instagram', referrer: 'https://l.instagram.com/', remembered: false },
      { search: '?t=android-test', referrer: '', remembered: false },
    ])
      expect(detectAppMode(input), JSON.stringify(input)).toBe(false)
  })

  it('açık: başlatma adresindeki ?kaynak=android (değer "android"), android-app:// referrer’ı ya da sekmede hatırlanan mod', () => {
    expect(detectAppMode({ search: '?kaynak=android', referrer: '', remembered: false })).toBe(true)
    expect(detectAppMode({ search: '?uygulama=Android&x=1', referrer: '', remembered: false })).toBe(true)
    expect(detectAppMode({ search: '', referrer: 'android-app://com.gollazim.uye/', remembered: false })).toBe(true)
    expect(detectAppMode({ search: '', referrer: '', remembered: true })).toBe(true)
  })

  it('tespit edilen mod sekme deposunda hatırlanır (yenileme ve sayfa içi gezinme); web’de hiçbir şey yazılmaz', () => {
    const web = store()
    expect(readAppMode({ search: '', referrer: '', store: web })).toBe(false)
    expect(web.data.size).toBe(0)
    const app = store()
    expect(readAppMode({ search: '?kaynak=android', referrer: '', store: app })).toBe(true)
    expect(app.data.get(APP_MODE_FLAG)).toBe('1')
    // Yenilemede adres parametresiz olsa da mod sürer.
    expect(readAppMode({ search: '', referrer: '', store: app })).toBe(true)
  })

  it('sekme deposu erişilemezse çökmez; yalnızca adrese bakar', () => {
    const broken = {
      getItem: () => {
        throw new Error('engelli')
      },
      setItem: () => {
        throw new Error('engelli')
      },
    }
    expect(readAppMode({ search: '?kaynak=android', referrer: '', store: broken })).toBe(true)
    expect(readAppMode({ search: '', referrer: '', store: broken })).toBe(false)
    expect(readAppMode({ search: '', referrer: '', store: null })).toBe(false)
  })
})

describe('uygulama modunda giriş ekranı', () => {
  const list: OpenList = { acikVersion: 1, day: '2026-12-17', items: [{ league: 'England · Premier League', home: 'Ev', away: 'Dep', time: '20:00', category: '2.5 ÜST', percent: 81, stars: 4 }] }
  /** Giriş yapılmamış ekranın tamamı: ana ekran (açık bölüm, Nasıl çalışır) ve istenirse giriş penceresi */
  const page = (appMode: boolean, notice: 'revoked' | 'expired' | null = null, error: keyof typeof MEMBER_ERROR_TEXTS | null = null, loginOpen?: boolean) =>
    renderToStaticMarkup(
      createElement(MemberLogin, {
        busy: false,
        error,
        notice,
        onLogin: () => undefined,
        onRetry: error ? () => undefined : undefined,
        initialAccepted: true,
        appMode,
        initialLoginOpen: loginOpen,
        intro: createElement(MemberOpenList, { state: { kind: 'list', list } }),
        outro: createElement(MemberHowItWorks),
      }),
    )
  /** Bütün hâller: açılış (pencere kapalı), "Üye girişi"ne basılmış (pencere açık), uyarılar ve her hata türü */
  const allScreens = (appMode: boolean) => [
    page(appMode),
    page(appMode, null, null, true),
    page(appMode, 'revoked'),
    page(appMode, 'expired'),
    ...(Object.keys(MEMBER_ERROR_TEXTS) as (keyof typeof MEMBER_ERROR_TEXTS)[]).map((e) => page(appMode, null, e)),
  ]

  it('yalnızca "Bu uygulama GOL LAZIM üyelerine yöneliktir." yazar; yasaklı satın alma / DM / fiyat / üyelik / sosyal medya ifadesi ve dış bağlantı yoktur', () => {
    const screens = allScreens(true)
    // Kapsam: ana ekran ve açık giriş penceresi (form) denetlenen sayfalardadır; kilitli kategori kartı yoktur.
    expect(screens[0]).toContain('data-testid="member-home"')
    for (const html of screens) expect(html).not.toContain('member-locked')
    expect(screens[0]).not.toContain('member-login-dialog')
    expect(screens[1]).toContain('member-login-dialog')
    expect(screens[1]).toContain(LOGIN_TEXTS.loginLeadApp)
    for (const html of screens) {
      expect(html).toContain(APP_MODE_TEXTS.loginNote)
      expect(html).not.toContain(DEFAULT_MEMBER_TEXTS.account)
      expect(forbiddenIn(html)).toEqual([])
      expect(html).not.toMatch(/<a\b|href="http/)
    }
    expect(page(true, 'revoked')).toContain(APP_MODE_TEXTS.revoked)
    expect(page(true, 'revoked')).not.toContain(MEMBER_NOTICE_TEXTS.revoked)
  })

  it('yasaklı kelime denetimi gerçekten yakalar (denetim boş değil)', () => {
    expect(forbiddenIn('<p>Üyelik için DM atın, fiyat 100 ₺</p>')).toEqual(['fiyat', 'üyelik', 'dm', '₺'])
    expect(forbiddenIn('<p>admin ekranı</p>')).toEqual([])
  })

  it('web’de de satın alma / fiyat / DM / abonelik / sosyal medya ifadesi ve dış bağlantı yoktur ("Üyelik bilgilerinizle giriş yapın." dışında)', () => {
    const webWords = APP_FORBIDDEN_WORDS.filter((w) => !WEB_ALLOWED_WORDS.includes(w))
    for (const html of allScreens(false)) {
      expect(forbiddenIn(html, webWords)).toEqual([])
      expect(html).not.toMatch(/<a\b|href="http/)
    }
    expect(page(false, null, null, true)).toContain(LOGIN_TEXTS.loginLead)
  })

  it('web sitesi ve PWA’da mevcut metinler aynen kalır', () => {
    const web = page(false, 'revoked')
    expect(web).toContain(DEFAULT_MEMBER_TEXTS.account)
    expect(web).toContain(MEMBER_NOTICE_TEXTS.revoked)
    expect(web).not.toContain(APP_MODE_TEXTS.loginNote)
  })
})

describe('uygulama modunda üst bant (PwaBar: yükleme önerisi, yeni sürüm bildirimi) yok', () => {
  const base = { update: true, installAvailable: true, closed: false, standalone: false, ios: false }

  it('uygulama modunda hiçbir kart görünmez (yükleme, iPhone yönergesi, yeni sürüm)', () => {
    expect(pwaBarView({ ...base, appMode: true })).toEqual({ update: false, install: false, iosHint: false })
    expect(pwaBarView({ ...base, installAvailable: false, ios: true, appMode: true })).toEqual({ update: false, install: false, iosHint: false })
  })

  it('web ve PWA’da davranış aynı: yükleme önerisi, iPhone yönergesi ve yeni sürüm bildirimi görünür', () => {
    expect(pwaBarView({ ...base, appMode: false })).toEqual({ update: true, install: true, iosHint: false })
    expect(pwaBarView({ ...base, installAvailable: false, ios: true, appMode: false })).toEqual({ update: true, install: false, iosHint: true })
    // Yüklü uygulama (PWA) olarak açıkken ya da kapatılmışken öneri yok; sürüm bildirimi sürer.
    expect(pwaBarView({ ...base, standalone: true, appMode: false })).toEqual({ update: true, install: false, iosHint: false })
    expect(pwaBarView({ ...base, closed: true, appMode: false })).toEqual({ update: true, install: false, iosHint: false })
  })

  it('üye sitesi girişi bandı uygulama modu kararıyla çizer (aynı karar MemberApp’te de kullanılır)', () => {
    const main = readFileSync('src/member/main.tsx', 'utf8')
    expect(main).toMatch(/<PwaBar appMode=\{browserAppMode\(\)\} \/>/)
  })
})
