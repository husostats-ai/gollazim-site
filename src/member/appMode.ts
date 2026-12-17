// UYGULAMA MODU: üye sitesi Android uygulamasının (Trusted Web Activity) içinde mi açıldı.
// Uygulama modunda satın alma, fiyat, mesajla üyelik, "üye ol" ya da dış sayfaya yönlendiren metin
// ve sosyal medya hesapları gösterilmez (Google Play kuralı). Web sitesi ve PWA davranışı değişmez.
//
// Tespit (biri yeterli):
// 1) Başlatma adresinde değeri "android" olan bir sorgu parametresi (uygulamanın başlatma adresi
//    ?<ad>=android ile açılır). Parametrenin ADI bilerek denetlenmez: üye derleme denetiminin yasak
//    terimleri koda girmesin diye yalnızca değer aranır.
// 2) document.referrer'ın android-app:// ile başlaması (TWA ilk açılışta bunu verir).
// 3) Aynı sekmede daha önce uygulama modu tespit edildiyse (sessionStorage; yenilemede ve sayfa içi
//    gezinmede adres değişse de mod korunur). Kalıcı depo (localStorage, IndexedDB) KULLANILMAZ.

export const APP_MODE_PARAM_VALUE = 'android'
export const APP_REFERRER_PREFIX = 'android-app://'
export const APP_MODE_FLAG = 'gollazim-uye-uygulama'

export interface AppModeInput {
  /** location.search */
  search: string
  /** document.referrer */
  referrer: string
  /** Bu sekmede daha önce tespit edildi mi */
  remembered: boolean
}

/** Saf karar: uygulama modu açık mı */
export function detectAppMode({ search, referrer, remembered }: AppModeInput): boolean {
  if (remembered) return true
  if (referrer.toLowerCase().startsWith(APP_REFERRER_PREFIX)) return true
  for (const value of new URLSearchParams(search).values()) if (value.trim().toLowerCase() === APP_MODE_PARAM_VALUE) return true
  return false
}

interface AppModeEnv {
  search: string
  referrer: string
  store: Pick<Storage, 'getItem' | 'setItem'> | null
}

/** Tarayıcıda uygulama modunu okur; tespit edilirse sekme için hatırlar. Depo erişilemezse yalnızca adrese bakar. */
export function readAppMode(env: AppModeEnv): boolean {
  let remembered = false
  try {
    remembered = env.store?.getItem(APP_MODE_FLAG) === '1'
  } catch {
    remembered = false
  }
  const on = detectAppMode({ search: env.search, referrer: env.referrer, remembered })
  if (on && !remembered) {
    try {
      env.store?.setItem(APP_MODE_FLAG, '1')
    } catch {
      // Depo yoksa mod yalnızca bu açılışta geçerlidir.
    }
  }
  return on
}

let cached: boolean | null = null

/** Sayfa açılışında bir kez okunur ve sonra aynı değer döner (üye sitesi ve üst bant aynı kararı kullanır) */
export const browserAppMode = (): boolean => {
  if (cached !== null) return cached
  cached =
    typeof window === 'undefined'
      ? false
      : readAppMode({
          search: window.location.search,
          referrer: typeof document === 'undefined' ? '' : document.referrer,
          store: (() => {
            try {
              return window.sessionStorage
            } catch {
              return null
            }
          })(),
        })
  return cached
}
