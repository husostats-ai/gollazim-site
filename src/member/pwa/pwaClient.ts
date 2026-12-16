// ÜYE SİTESİ: service worker kaydı, yeni sürüm bildirimi ve yükleme önerisi (sayfa tarafı).
// Yalnızca ayrı üye sitesinin girişi (src/member/main.tsx) içe aktarır; admin sitesindeki üye
// rotası (MemberApp) bunu kullanmaz. swCore.ts'yi içe AKTARMAZ (ortak parça oluşmasın diye):
// mesaj adları orada da tanımlıdır, eşitlikleri testle denetlenir.

export const SW_VERSION_MESSAGE = 'gollazim-uye-sw-surum'
export const SW_VERSION_QUERY = 'gollazim-uye-sw-surum-sor'
/** Yükleme önerisi kapatılınca bu sekme boyunca bir daha gösterilmez (yalnızca bir işaret; sır değil) */
export const INSTALL_DISMISS_KEY = 'gollazim.uye.yukle-kapali'

/** Sayfanın kendi uygulama dosyasının adı (import.meta.url'den); derleme dışında (geliştirme) null */
export function pageScriptOf(moduleUrl: string): string | null {
  const name = new URL(moduleUrl).pathname.split('/').pop() ?? ''
  return /^uye-[A-Za-z0-9_-]+\.js$/.test(name) ? name : null
}

/**
 * Yeni sürüm bildirimi: yalnızca YENİ bir service worker denetimi aldıktan sonra (controllerchange
 * ya da etkinleşme mesajı) ve onun uygulama dosyası bu sayfanınkinden farklıysa. Açılıştaki ilk
 * soru-cevapta fark bildirim sebebi değildir: sayfa ağdan daha yeni gelmiş olabilir, service worker
 * birazdan güncellenir.
 */
export const shouldOfferUpdate = (pageScript: string | null, swScript: unknown, afterTakeover: boolean): boolean =>
  afterTakeover && pageScript !== null && typeof swScript === 'string' && swScript !== pageScript

/** Uygulama olarak (ana ekrandan) açık mı */
export function isStandalone(win: Pick<Window, 'matchMedia' | 'navigator'>): boolean {
  // navigator.standalone yalnızca iOS Safari'de vardır (standart türlerde yok).
  if ((win.navigator as Navigator & { standalone?: boolean }).standalone === true) return true
  return typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches
}

/**
 * iPhone/iPad Safari mi (yükleme yönergesi yalnızca orada gösterilir). iPadOS masaüstü kimliğiyle
 * gelir (MacIntel + dokunmatik). Diğer iOS tarayıcıları (Chrome, Firefox, Edge) Safari sayılmaz.
 */
export function isIosSafari(ua: string, platform: string, maxTouchPoints: number): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)
  return ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)
}

/** Android/Chrome'un yükleme olayı (standart türlerde yok) */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Service worker'ı kaydeder (yalnızca derlenmiş sitede). onUpdate: yeni sürüm denetimi aldığında.
 * Sayfa görünür oldukça güncelleme denetlenir; zorla yenileme yapılmaz.
 */
export function registerServiceWorker(pageScript: string | null, onUpdate: () => void): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const workers = navigator.serviceWorker
  const base = import.meta.env.BASE_URL
  let takenOver = false
  workers.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: unknown; script?: unknown } | null
    if (data?.type === SW_VERSION_MESSAGE && shouldOfferUpdate(pageScript, data.script, takenOver)) onUpdate()
  })
  // İlk kurulumda da denetim el değiştirir; o durumda sürüm aynıdır ve bildirim çıkmaz.
  workers.addEventListener('controllerchange', () => {
    takenOver = true
    workers.controller?.postMessage({ type: SW_VERSION_QUERY })
  })
  workers
    .register(`${base}sw.js`, { scope: base, updateViaCache: 'none' })
    .then((registration) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update().catch(() => undefined)
      })
    })
    .catch(() => undefined)
}
