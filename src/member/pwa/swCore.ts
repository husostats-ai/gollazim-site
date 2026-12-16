// ÜYE SİTESİNİN SERVICE WORKER'I: saf karar mantığı (birim testli). Çalışma zamanı sw.ts'dedir.
// Bu dosyayı YALNIZCA sw.ts içe aktarır; üye uygulaması içe aktarırsa ortak parça oluşur ve üye
// çıktısındaki "tek JS dosyası" kuralı bozulur (sayfa tarafının sabitleri pwaClient.ts'dedir).
//
// Strateji:
// - Önce ağ, ağ yoksa (ya da yanıt başarısızsa) önbellek: sayfa (index.html), JS, CSS, yazı tipleri,
//   simgeler ve manifest. Önbellek YALNIZCA kurulumda, bu derlemenin dosya listesiyle doldurulur;
//   çalışırken ağdan gelen yanıt önbelleğe yazılmaz. Böylece önbellekte her zaman tek bir derlemenin
//   tutarlı takımı durur (eski sayfa + yeni JS ya da tersi oluşmaz).
// - Şifreli yayın paketi, surum.json, sw.js ve kapsam dışındaki her istek service worker'a hiç
//   girmez (tarayıcı doğrudan ağa gider): paket önbelleğe alınmaz, anahtar ve çözülmüş veri hiçbir
//   zaman Cache Storage'a yazılmaz.

export const SW_CACHE_PREFIX = 'gollazim-uye-'
/** Service worker → sayfa: "çalışan sürüm şu" (etkinleşince ve soru gelince) */
export const SW_VERSION_MESSAGE = 'gollazim-uye-sw-surum'
/** Sayfa → service worker: "sürümün ne?" */
export const SW_VERSION_QUERY = 'gollazim-uye-sw-surum-sor'

/** Derlemede sw.js'e gömülen bilgi (vite.uye.config.ts) */
export interface SwConfig {
  /** Derlemenin kimliği: dosya içeriklerinin özeti */
  build: string
  /** Üye uygulamasının JS dosyasının adı (ör. uye-AbCd1234.js) */
  script: string
  /** Önbelleğe alınacak dosyalar, kapsama göre göreli yol (ör. index.html, assets/uye-AbCd1234.js) */
  files: string[]
}

export const cacheNameOf = (build: string): string => `${SW_CACHE_PREFIX}${build}`

/** Etkinleşmede silinecek önbellekler: bu siteye ait olup güncel derlemeye ait olmayanlar */
export const staleCaches = (names: readonly string[], build: string): string[] =>
  names.filter((name) => name.startsWith(SW_CACHE_PREFIX) && name !== cacheNameOf(build))

/** Service worker'ın hiç karışmadığı, kapsam içindeki dosyalar */
export const NETWORK_ONLY = ['sw.js', 'surum.json'] as const

export type SwRoute = { kind: 'navigate' } | { kind: 'shell'; path: string } | { kind: 'bypass' }

/**
 * İsteğin yolu. navigate: sayfa açılışı (önbellekteki karşılığı index.html). shell: bu derlemenin
 * dosyası. bypass: service worker karışmaz (GET dışı, başka alan adı, kapsam dışı: şifreli paket
 * /gollazim-yayin/ altında olduğu için her zaman buraya düşer; surum.json, sw.js, listede olmayanlar).
 */
export function routeRequest(request: { method: string; url: string; mode: string }, scope: string, files: readonly string[]): SwRoute {
  if (request.method !== 'GET') return { kind: 'bypass' }
  const url = new URL(request.url)
  const base = new URL(scope)
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return { kind: 'bypass' }
  const path = url.pathname.slice(base.pathname.length)
  if ((NETWORK_ONLY as readonly string[]).includes(path)) return { kind: 'bypass' }
  if (request.mode === 'navigate') return { kind: 'navigate' }
  return files.includes(path) ? { kind: 'shell', path } : { kind: 'bypass' }
}

/** Önbellekte sayfanın anahtarı: gezinme isteği bu derlemenin index.html'iyle karşılanır */
export const cacheKeyOf = (route: SwRoute): string | null => (route.kind === 'navigate' ? 'index.html' : route.kind === 'shell' ? route.path : null)

/**
 * Kurulumda indirilen index.html bu derlemenin uygulama dosyasını mı yüklüyor? Yayın sırasında ağ
 * eski ya da yeni sayfayı karışık verirse kurulum durur; önbelleğe karışık takım yazılmaz.
 */
export const indexMatchesBuild = (html: string, script: string): boolean => html.includes(`/assets/${script}"`)

/**
 * Önce ağ: başarılı (ok) ağ yanıtı aynen döner. Ağ hatasında ya da başarısız yanıtta (ör. yeni
 * yayında silinmiş eski dosya için 404) bu derlemenin önbellekteki kopyası döner; o da yoksa ağ
 * yanıtı (varsa) ya da hata.
 */
export async function networkFirst(deps: { network: () => Promise<Response>; cached: () => Promise<Response | undefined> }): Promise<Response> {
  let response: Response | null = null
  try {
    response = await deps.network()
    if (response.ok) return response
  } catch {
    response = null
  }
  const cached = await deps.cached()
  if (cached) return cached
  return response ?? Response.error()
}
