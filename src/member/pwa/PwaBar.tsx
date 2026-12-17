import { useEffect, useState } from 'react'
import { INSTALL_DISMISS_KEY, isIosSafari, isStandalone, registerServiceWorker, type InstallPromptEvent, pageScriptOf } from './pwaClient'

// Ayrı üye sitesinin üst bandı: "Yeni sürüm var" bildirimi ve yükleme önerisi (Android düğmesi,
// iPhone Safari yönergesi). Uygulama olarak açıkken yükleme önerisi görünmez. Yalnızca projede
// zaten kullanılan stil sınıfları kullanılır (üye ve admin CSS'i değişmesin).

const dismissed = (): boolean => {
  try {
    return sessionStorage.getItem(INSTALL_DISMISS_KEY) !== null
  } catch {
    return false
  }
}

const card = 'mt-3 flex items-center gap-3 rounded-xl border border-line bg-navy-800 px-3 py-2 text-xs'
const close = 'shrink-0 rounded-lg border border-navy-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-600'
const action = 'shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-navy-950 hover:bg-brand-dark'

export interface PwaBarInput {
  update: boolean
  installAvailable: boolean
  closed: boolean
  standalone: boolean
  ios: boolean
  /** Android uygulaması içinde mi (../appMode.ts) */
  appMode: boolean
}

/**
 * Hangi kartlar görünür (saf). Uygulama modunda (Android uygulaması) bant HİÇ görünmez: yükleme önerisi
 * de, yeni sürüm bildirimi de. Service worker kaydı yine yapılır (önbellek ve sürüm davranışı aynı).
 * Web ve PWA'da davranış değişmez.
 */
export function pwaBarView({ update, installAvailable, closed, standalone, ios, appMode }: PwaBarInput): { update: boolean; install: boolean; iosHint: boolean } {
  if (appMode) return { update: false, install: false, iosHint: false }
  return {
    update,
    install: !standalone && !closed && installAvailable,
    iosHint: !standalone && !closed && !installAvailable && ios,
  }
}

export default function PwaBar({ appMode = false }: { appMode?: boolean }) {
  const [update, setUpdate] = useState(false)
  const [install, setInstall] = useState<InstallPromptEvent | null>(null)
  const [closed, setClosed] = useState(dismissed)
  const [standalone] = useState(() => isStandalone(window))
  const [ios] = useState(() => isIosSafari(navigator.userAgent, navigator.platform, navigator.maxTouchPoints))

  useEffect(() => {
    registerServiceWorker(pageScriptOf(import.meta.url), () => setUpdate(true))
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstall(event as InstallPromptEvent)
    }
    const onInstalled = () => setInstall(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const hide = () => {
    setClosed(true)
    try {
      sessionStorage.setItem(INSTALL_DISMISS_KEY, '1')
    } catch {
      // Depo kapalıysa öneri yalnızca bu açılışta gizlenir.
    }
  }

  const view = pwaBarView({ update, installAvailable: install !== null, closed, standalone, ios, appMode })
  const showInstall = view.install && install !== null
  const showIosHint = view.iosHint
  if (!view.update && !showInstall && !showIosHint) return null

  return (
    <div className="mx-auto max-w-6xl px-4" data-testid="member-pwa">
      {view.update && (
        <div className={card} role="status" data-testid="member-pwa-update">
          <span className="flex-1 font-semibold">Yeni sürüm var.</span>
          <button type="button" className={action} onClick={() => window.location.reload()}>
            Yenile
          </button>
        </div>
      )}
      {showInstall && (
        <div className={card} data-testid="member-pwa-install">
          <span className="flex-1 font-semibold">GOL LAZIM'ı telefonuna uygulama olarak ekleyebilirsin.</span>
          <button
            type="button"
            className={action}
            onClick={() => {
              void install.prompt().catch(() => undefined)
              setInstall(null)
            }}
          >
            Uygulamayı yükle
          </button>
          <button type="button" className={close} onClick={hide} aria-label="Kapat">
            ✕
          </button>
        </div>
      )}
      {showIosHint && (
        <div className={card} data-testid="member-pwa-ios">
          <span className="flex-1 font-semibold">Ana ekrana eklemek için: Paylaş → Ana Ekrana Ekle</span>
          <button type="button" className={close} onClick={hide} aria-label="Kapat">
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
