import { describe, expect, it, vi } from 'vitest'
import * as client from './pwaClient'
import { cacheKeyOf, cacheNameOf, indexMatchesBuild, networkFirst, routeRequest, staleCaches, SW_VERSION_MESSAGE, SW_VERSION_QUERY } from './swCore'

const SCOPE = 'https://ornek.invalid/gollazim-uye/'
const FILES = ['index.html', 'assets/uye-AbCd1234.js', 'assets/uye-AbCd1234.css', 'icon-192.png', 'manifest.webmanifest']
const get = (url: string, mode = 'cors') => ({ method: 'GET', url, mode })

describe('service worker: hangi istek nasıl karşılanır', () => {
  it('sayfa açılışı (gezinme) önce ağ, yedeği bu derlemenin index.html’i', () => {
    for (const url of [SCOPE, `${SCOPE}index.html`, `${SCOPE}?x=1`]) {
      const route = routeRequest(get(url, 'navigate'), SCOPE, FILES)
      expect(route).toEqual({ kind: 'navigate' })
      expect(cacheKeyOf(route)).toBe('index.html')
    }
  })

  it('bu derlemenin dosyaları önbellek yedekli; anahtar dosyanın kendi yolu', () => {
    const route = routeRequest(get(`${SCOPE}assets/uye-AbCd1234.js`), SCOPE, FILES)
    expect(route).toEqual({ kind: 'shell', path: 'assets/uye-AbCd1234.js' })
    expect(cacheKeyOf(route)).toBe('assets/uye-AbCd1234.js')
  })

  it('açık dosya (acik.json) service worker’a hiç girmez: önbelleğe alınmaz, her zaman ağdan okunur', () => {
    for (const url of ['https://ornek.invalid/gollazim-yayin/acik.json', 'https://ornek.invalid/gollazim-yayin/acik.json?t=123']) {
      expect(routeRequest(get(url), SCOPE, FILES)).toEqual({ kind: 'bypass' })
    }
  })

  it('şifreli paket service worker’a hiç girmez (kapsam dışı; önbelleğe alınmaz)', () => {
    for (const url of ['https://ornek.invalid/gollazim-yayin/paket.json', 'https://ornek.invalid/gollazim-yayin/paket.json?t=123']) {
      expect(routeRequest(get(url), SCOPE, FILES)).toEqual({ kind: 'bypass' })
    }
  })

  it('sürüm bilgisi, service worker dosyası, listede olmayan dosya, başka alan adı ve GET dışı istekler ağa bırakılır', () => {
    for (const request of [
      get(`${SCOPE}surum.json`),
      get(`${SCOPE}sw.js`),
      get(`${SCOPE}assets/uye-Eski0000.js`),
      get(`${SCOPE}robots.txt`),
      get('https://baska.invalid/gollazim-uye/index.html', 'navigate'),
      get('https://ornek.invalid/gollazim-site/', 'navigate'),
      { method: 'POST', url: `${SCOPE}index.html`, mode: 'navigate' },
    ]) {
      const route = routeRequest(request, SCOPE, FILES)
      expect(route, request.url).toEqual({ kind: 'bypass' })
      expect(cacheKeyOf(route)).toBeNull()
    }
  })
})

describe('service worker: önce ağ, sonra önbellek', () => {
  const ok = (body: string) => new Response(body, { status: 200 })

  it('ağ yanıtı başarılıysa o döner; önbelleğe bakılmaz', async () => {
    const cached = vi.fn(async () => ok('önbellek'))
    const response = await networkFirst({ network: async () => ok('ağ'), cached })
    expect(await response.text()).toBe('ağ')
    expect(cached).not.toHaveBeenCalled()
  })

  it('ağ yoksa bu derlemenin önbellekteki kopyası döner', async () => {
    const response = await networkFirst({ network: () => Promise.reject(new TypeError('çevrimdışı')), cached: async () => ok('önbellek') })
    expect(await response.text()).toBe('önbellek')
  })

  it('ağ başarısız yanıt verirse (ör. yeni yayında silinmiş eski dosya, 404) önbellekteki kopya döner', async () => {
    const response = await networkFirst({ network: async () => new Response('yok', { status: 404 }), cached: async () => ok('önbellek') })
    expect(await response.text()).toBe('önbellek')
  })

  it('önbellekte de yoksa ağın başarısız yanıtı ya da ağ hatası döner (uydurma yanıt yok)', async () => {
    const notFound = await networkFirst({ network: async () => new Response('yok', { status: 404 }), cached: async () => undefined })
    expect(notFound.status).toBe(404)
    const failed = await networkFirst({ network: () => Promise.reject(new TypeError('çevrimdışı')), cached: async () => undefined })
    expect(failed.type).toBe('error')
  })
})

describe('service worker: sürümlü önbellek', () => {
  it('önbellek adı derleme kimliğini taşır', () => {
    expect(cacheNameOf('0123456789abcdef')).toBe('gollazim-uye-0123456789abcdef')
  })

  it('etkinleşmede yalnızca bu sitenin eski derlemelerinin önbellekleri silinir', () => {
    const names = ['gollazim-uye-aaaa', 'gollazim-uye-bbbb', 'baska-site-v1', 'gollazim-uye-cccc']
    expect(staleCaches(names, 'bbbb')).toEqual(['gollazim-uye-aaaa', 'gollazim-uye-cccc'])
    expect(staleCaches(['gollazim-uye-bbbb'], 'bbbb')).toEqual([])
  })

  it('kurulumda indirilen sayfa başka bir derlemenin uygulama dosyasını yüklüyorsa önbellek yazılmaz', () => {
    const page = '<script type="module" crossorigin src="/gollazim-uye/assets/uye-AbCd1234.js"></script>'
    expect(indexMatchesBuild(page, 'uye-AbCd1234.js')).toBe(true)
    expect(indexMatchesBuild(page, 'uye-Yeni5678.js')).toBe(false)
    expect(indexMatchesBuild(page.replace('uye-AbCd1234.js', 'uye-AbCd1234.js.map'), 'uye-AbCd1234.js')).toBe(false)
  })

  it('sayfa ile service worker aynı mesaj adlarını kullanır (iki dosya birbirini içe aktarmaz)', () => {
    expect(client.SW_VERSION_MESSAGE).toBe(SW_VERSION_MESSAGE)
    expect(client.SW_VERSION_QUERY).toBe(SW_VERSION_QUERY)
  })
})
