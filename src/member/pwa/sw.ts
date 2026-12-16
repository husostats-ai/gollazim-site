// ÜYE SİTESİNİN SERVICE WORKER'I (çıktıda kökte sw.js). Derleme vite.uye.config.ts'de ayrı bir
// parça olarak yapılır; __UYE_SW__ yerine derlemenin kimliği, uygulama dosyası ve dosya listesi
// yazılır. Karar mantığı ve strateji açıklaması swCore.ts'dedir.
//
// Önbelleğe yalnızca bu derlemenin herkese açık dosyaları girer. Şifreli paket, üye anahtarı,
// oturum ve çözülmüş veri bu dosyanın hiçbir yerinde okunmaz ve yazılmaz.
import { cacheKeyOf, cacheNameOf, indexMatchesBuild, networkFirst, routeRequest, staleCaches, SW_VERSION_MESSAGE, SW_VERSION_QUERY, type SwConfig } from './swCore'

declare const __UYE_SW__: SwConfig

// Projenin tür ayarı DOM içindir; service worker'ın kullanılan kısmı burada tanımlanır.
interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void
}
interface SwFetchEvent extends ExtendableEvent {
  request: Request
  respondWith(response: Promise<Response>): void
}
interface SwMessageEvent extends ExtendableEvent {
  data: unknown
  source: { postMessage(message: unknown): void } | null
}
interface SwScope {
  registration: { scope: string }
  skipWaiting(): Promise<void>
  clients: { claim(): Promise<void>; matchAll(options: { type: 'window' }): Promise<{ postMessage(message: unknown): void }[]> }
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: SwFetchEvent) => void): void
  addEventListener(type: 'message', listener: (event: SwMessageEvent) => void): void
}

const sw = self as unknown as SwScope
const config = __UYE_SW__
const CACHE = cacheNameOf(config.build)
const scope = sw.registration.scope
const absolute = (path: string): string => new URL(path, scope).href
const versionMessage = { type: SW_VERSION_MESSAGE, script: config.script }

/** Bu derlemenin dosyalarını ağdan (HTTP önbelleğini atlayarak) indirir; hepsi tutarlıysa yazar */
async function precache(): Promise<void> {
  const downloaded = await Promise.all(
    config.files.map(async (path) => {
      const response = await fetch(absolute(path), { cache: 'reload', credentials: 'same-origin' })
      if (!response.ok) throw new Error(`indirilemedi: ${path}`)
      return [path, response] as const
    }),
  )
  const index = downloaded.find(([path]) => path === 'index.html')
  if (!index || !indexMatchesBuild(await index[1].clone().text(), config.script)) throw new Error('sayfa bu derlemeye ait değil')
  const cache = await caches.open(CACHE)
  await Promise.all(downloaded.map(([path, response]) => cache.put(absolute(path), response)))
}

sw.addEventListener('install', (event) => {
  event.waitUntil(
    precache().then(
      () => sw.skipWaiting(),
      async (error: unknown) => {
        // Yarım kalan önbellek bırakılmaz; çalışan sürüm (varsa) olduğu gibi kalır.
        await caches.delete(CACHE)
        throw error
      },
    ),
  )
})

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(staleCaches(await caches.keys(), config.build).map((name) => caches.delete(name)))
      await sw.clients.claim()
      for (const client of await sw.clients.matchAll({ type: 'window' })) client.postMessage(versionMessage)
    })(),
  )
})

sw.addEventListener('message', (event) => {
  const data = event.data as { type?: unknown } | null
  if (data && data.type === SW_VERSION_QUERY) event.source?.postMessage(versionMessage)
})

/** Gezinme yanıtı yönlendirme sonucuysa yeni bir yanıta kopyalanır (tarayıcılar yönlendirilmiş yanıtı gezinmede reddeder) */
const plain = async (response: Response): Promise<Response> =>
  response.redirected ? new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers }) : response

sw.addEventListener('fetch', (event) => {
  const route = routeRequest(event.request, scope, config.files)
  const key = cacheKeyOf(route)
  if (key === null) return
  event.respondWith(
    networkFirst({
      // Sayfa her açılışta sunucuya sorulur (no-cache: değişmediyse 304, hızlı); dosyalar adlarında
      // içerik özeti taşıdığı için olduğu gibi istenir.
      network: () => (route.kind === 'navigate' ? fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(plain) : fetch(event.request)),
      // caches.open değil: o, etkinleşmede silinmiş eski önbelleği boş olarak yeniden yaratır.
      cached: () => caches.match(absolute(key), { cacheName: CACHE }),
    }),
  )
})
