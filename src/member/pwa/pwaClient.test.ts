import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isIosSafari, isStandalone, pageScriptOf, shouldOfferUpdate } from './pwaClient'

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1'
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'

describe('yeni sürüm bildirimi', () => {
  it('sayfanın uygulama dosyası adresinden okunur; geliştirme sunucusunda yoktur', () => {
    expect(pageScriptOf('https://ornek.invalid/gollazim-uye/assets/uye-AbCd1234.js')).toBe('uye-AbCd1234.js')
    expect(pageScriptOf('http://localhost:5173/src/member/pwa/pwaClient.ts')).toBeNull()
  })

  it('yalnızca yeni service worker denetimi aldıktan sonra ve uygulama dosyası farklıysa önerilir (zorla yenileme yok)', () => {
    expect(shouldOfferUpdate('uye-Eski.js', 'uye-Yeni.js', true)).toBe(true)
    expect(shouldOfferUpdate('uye-Ayni.js', 'uye-Ayni.js', true)).toBe(false)
    // Açılıştaki ilk cevap: sayfa ağdan daha yeni gelmiş olabilir, bildirim çıkmaz.
    expect(shouldOfferUpdate('uye-Eski.js', 'uye-Yeni.js', false)).toBe(false)
    expect(shouldOfferUpdate(null, 'uye-Yeni.js', true)).toBe(false)
    expect(shouldOfferUpdate('uye-Eski.js', undefined, true)).toBe(false)
  })
})

describe('yükleme önerisi', () => {
  const win = (standalone: boolean | undefined, displayStandalone: boolean) =>
    ({ navigator: { standalone } as unknown as Navigator, matchMedia: (q: string) => ({ matches: displayStandalone && q.includes('standalone') }) as MediaQueryList }) as Pick<Window, 'matchMedia' | 'navigator'>

  it('uygulama olarak açıkken (Android display-mode ya da iOS navigator.standalone) öneri yoktur', () => {
    expect(isStandalone(win(undefined, true))).toBe(true)
    expect(isStandalone(win(true, false))).toBe(true)
    expect(isStandalone(win(false, false))).toBe(false)
  })

  it('iPhone yönergesi yalnızca iOS Safari’de (iPadOS masaüstü kimliği dahil); Chrome ve Android’de yok', () => {
    expect(isIosSafari(IPHONE_SAFARI, 'iPhone', 5)).toBe(true)
    expect(isIosSafari(IPAD_DESKTOP, 'MacIntel', 5)).toBe(true)
    expect(isIosSafari(IPAD_DESKTOP, 'MacIntel', 0)).toBe(false) // gerçek Mac
    expect(isIosSafari(IPHONE_CHROME, 'iPhone', 5)).toBe(false)
    expect(isIosSafari(ANDROID_CHROME, 'Linux armv8l', 5)).toBe(false)
  })
})

describe('manifest.webmanifest', () => {
  const manifest = JSON.parse(readFileSync('uye-statik/manifest.webmanifest', 'utf8')) as Record<string, unknown> & { icons: { src: string; sizes: string; type: string; purpose: string }[] }

  it('ad, görünüm, renkler ve dil', () => {
    expect(manifest).toMatchObject({ name: 'GOL LAZIM', short_name: 'GOL LAZIM', display: 'standalone', theme_color: '#061a30', background_color: '#061a30', lang: 'tr' })
  })

  it('başlangıç adresi ve kapsam göreli: GitHub Pages alt yolunda (/gollazim-uye/) sitenin kökü', () => {
    expect(manifest.start_url).toBe('./')
    expect(manifest.scope).toBe('./')
    const base = 'https://husostats-ai.github.io/gollazim-uye/manifest.webmanifest'
    expect(new URL(manifest.start_url as string, base).pathname).toBe('/gollazim-uye/')
  })

  it('simgeler: 192, 512 ve maskeli 512 PNG; dosyalar gerçekten o boyutta', () => {
    expect(manifest.icons.map((i) => [i.src, i.sizes, i.type, i.purpose])).toEqual([
      ['icon-192.png', '192x192', 'image/png', 'any'],
      ['icon-512.png', '512x512', 'image/png', 'any'],
      ['icon-maskable-512.png', '512x512', 'image/png', 'maskable'],
    ])
    for (const [file, size] of [...manifest.icons.map((i) => [i.src, Number(i.sizes.split('x')[0])] as const), ['apple-touch-icon.png', 180] as const]) {
      const png = readFileSync(`uye-statik/${file}`)
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG')
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([size, size])
    }
  })

  it('sayfa manifesti, tema rengini ve iOS ayarlarını bağlar; noindex ve başlık yerinde', () => {
    const page = readFileSync('uye.html', 'utf8')
    for (const tag of [
      '<link rel="manifest" href="./manifest.webmanifest" />',
      '<meta name="theme-color" content="#061a30" />',
      '<meta name="apple-mobile-web-app-capable" content="yes" />',
      '<meta name="apple-mobile-web-app-title" content="GOL LAZIM" />',
      '<link rel="apple-touch-icon" href="./apple-touch-icon.png" />',
      '<meta name="robots" content="noindex, nofollow, noarchive" />',
      '<title>GOLLAZIM</title>',
    ])
      expect(page).toContain(tag)
  })
})
