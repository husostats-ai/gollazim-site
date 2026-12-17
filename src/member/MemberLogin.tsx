import { useEffect, useReducer, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { CATEGORIES, GROUPS, type CategoryId } from '../config/categories'
import { DEFAULT_MEMBER_TEXTS } from '../config/memberTexts'
import { APP_MODE_TEXTS, LOCKED_TEXTS } from '../config/openTexts'
import type { MemberErrorKind, SignOutReason } from '../services/member/controller'
import { MEMBER_ERROR_TEXTS, MEMBER_NOTICE_TEXTS } from '../services/member/labels'
import MemberLegalNotice from './MemberLegalNotice'

interface FormProps {
  busy: boolean
  error: MemberErrorKind | null
  notice: SignOutReason | null
  onLogin: (username: string, password: string) => void
  onRetry?: () => void
  /** Form kullanılamaz (yasal uyarı henüz kabul edilmedi) */
  locked?: boolean
  appMode?: boolean
  /** Verilirse açılışta odak kullanıcı adına geçer */
  autoFocus?: boolean
}

const INPUT =
  'mt-1 w-full min-w-0 rounded-xl border border-navy-500 bg-navy-800 px-3 py-2.5 text-base text-white outline-none focus:border-brand disabled:opacity-60'

/**
 * Giriş formu. Şifre yalnızca bu bileşenin belleğinde durur; hiçbir yere kaydedilmez.
 * Giriş mantığı (anahtar türetme, oturum) denetleyicidedir; burası yalnızca alanları toplar.
 */
export function MemberLoginForm({ busy, error, notice, onLogin, onRetry, locked: notAccepted = false, appMode = false, autoFocus = false }: FormProps) {
  const usernameInput = useRef<HTMLInputElement>(null)
  const accepted = !notAccepted
  const locked = busy || notAccepted
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!locked) onLogin(username, password)
  }

  // Form kullanılabilir olunca (pencere açılınca ya da uyarı kabul edilince) odak ilk alana geçer.
  useEffect(() => {
    if (autoFocus && accepted) usernameInput.current?.focus()
  }, [autoFocus, accepted])

  return (
      <form onSubmit={submit} className="mt-4 rounded-2xl border border-line bg-navy-700 p-4" data-testid="member-login">
        <label className="block text-xs font-bold text-muted">
          Kullanıcı adı
          <input
            ref={usernameInput}
            name="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={locked}
            required
            data-testid="member-username"
            className={INPUT}
          />
        </label>
        <label className="mt-3 block text-xs font-bold text-muted">
          Şifre
          <span className="mt-1 flex gap-2">
            <input
              name="password"
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              disabled={locked}
              required
              data-testid="member-password"
              className={`${INPUT} mt-0 font-mono tracking-wide`}
            />
            <button
              type="button"
              onClick={() => setVisible(!visible)}
              disabled={!accepted}
              aria-pressed={visible}
              data-testid="member-password-toggle"
              className="shrink-0 rounded-xl border border-navy-500 px-3 text-xs font-bold text-white hover:bg-navy-600"
            >
              {visible ? 'Gizle' : 'Göster'}
            </button>
          </span>
        </label>
        <p className="mt-1.5 text-[11px] text-muted">Büyük/küçük harf ve tire fark etmez.</p>

        {notice && !error && (
          <p className="mt-3 text-sm text-warn" data-testid="member-notice">
            {appMode && notice === 'revoked' ? APP_MODE_TEXTS.revoked : MEMBER_NOTICE_TEXTS[notice]}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-loss-text" data-testid="member-error" data-error={error}>
            {MEMBER_ERROR_TEXTS[error]}
          </p>
        )}
        {error && onRetry && (
          <button type="button" onClick={onRetry} disabled={locked} data-testid="member-retry" className="mt-2 rounded-xl border border-navy-500 px-3.5 py-2 text-sm font-bold text-white hover:bg-navy-600 disabled:opacity-60">
            Yeniden dene
          </button>
        )}

        <button
          type="submit"
          disabled={locked}
          data-testid="member-submit"
          className="mt-4 w-full rounded-xl bg-brand px-4 py-3 text-sm font-extrabold text-navy-950 hover:bg-brand-dark disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? 'Giriş yapılıyor…' : 'GİRİŞ YAP'}
        </button>
        {busy && (
          <div className="mt-3" role="status" aria-live="polite" data-testid="member-progress">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy-800">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-brand" />
            </div>
            <p className="mt-1.5 text-xs text-muted">Yayın açılıyor; eski cihazlarda birkaç saniye sürebilir.</p>
          </div>
        )}
      </form>
  )
}

interface Props {
  busy: boolean
  error: MemberErrorKind | null
  notice: SignOutReason | null
  /** target: kullanıcının bastığı kategori (girişten sonra o liste açılır); "Üye girişi" ile açıldıysa null */
  onLogin: (username: string, password: string, target: CategoryId | null) => void
  /** Verilirse hata metninin altında "Yeniden dene" düğmesi çıkar (kayıtlı oturumu şifresiz sürdürür) */
  onRetry?: () => void
  /** Yalnızca testler için: yasal uyarı kabul edilmiş olarak başlar. Uygulama bunu vermez. */
  initialAccepted?: boolean
  /** Ana ekranın üstündeki açık bölüm (Günün paylaşılanları) */
  intro?: ReactNode
  /** Ana ekranın altındaki bölüm (Nasıl çalışır) */
  outro?: ReactNode
  /** Android uygulaması içinde mi (appMode.ts): üyelik notları nötr eşleriyle değişir */
  appMode?: boolean
  /**
   * Giriş penceresi açık mı başlar. Verilmezse: bir uyarı (oturum süresi doldu, erişim kalktı) ya da
   * hata (kayıtlı oturum açılamadı) varsa açık, yoksa kapalı başlar.
   */
  initialLoginOpen?: boolean
  /** Yalnızca testler için: pencere bu kategoriye basılarak açılmış gibi başlar */
  initialTarget?: CategoryId | null
}

/** Giriş penceresinin durumu: açık mı, hangi kategoriye basılarak açıldı */
export interface LoginDialogState {
  open: boolean
  target: CategoryId | null
}

export type LoginDialogAction = { type: 'open'; target: CategoryId | null } | { type: 'cancel'; busy: boolean }

/**
 * Pencere akışı (saf). Açılış hedefi kaydeder; vazgeçme pencereyi kapatır ve hedefi bırakır (ana ekran
 * olduğu gibi kalır). Giriş sürerken (busy) vazgeçilemez. Başarılı girişte bu ekran hiç kalmaz:
 * MemberApp hedef kategoriyi açar. Başarısız girişte pencere hata metniyle açık kalır.
 */
export function loginDialogReducer(state: LoginDialogState, action: LoginDialogAction): LoginDialogState {
  if (action.type === 'open') return { open: true, target: action.target }
  if (action.busy) return state
  return { open: false, target: null }
}

/** Kilit simgesi (logo ya da görsel dosyası değil; satır içi çizim) */
const Lock = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" className="shrink-0 fill-current">
    <path d="M5 7V5a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 13 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5v-5A1.5 1.5 0 0 1 4.5 7H5Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2Z" />
  </svg>
)

/** Kilitli kategori listesi: yalnızca sabit kategori adları (sayı, yüzde ya da veri yok) */
export function MemberLockedCategories({ onPick, disabled = false }: { onPick: (categoryId: CategoryId) => void; disabled?: boolean }) {
  const sections: { title: string | null; ids: CategoryId[] }[] = [
    { title: null, ids: CATEGORIES.filter((c) => !c.group).map((c) => c.id) },
    ...GROUPS.map((g) => ({ title: g.label, ids: CATEGORIES.filter((c) => c.group === g.id).map((c) => c.id) })),
  ].filter((s) => s.ids.length > 0)
  const labelOf = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!.label
  return (
    <section className="rounded-2xl border border-line bg-navy-700 p-4" data-testid="member-locked">
      <h2 className="text-lg font-black tracking-tight">{LOCKED_TEXTS.title}</h2>
      <p className="mt-1 text-xs text-muted">{LOCKED_TEXTS.intro}</p>
      {sections.map((section) => (
        <div key={section.title ?? 'tek'} className="mt-3">
          {section.title && <h3 className="mb-1.5 text-[11px] font-bold tracking-wide text-muted">{section.title}</h3>}
          <div className="flex flex-wrap gap-2">
            {section.ids.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onPick(id)}
                disabled={disabled}
                aria-label={`${labelOf(id)}: ${LOCKED_TEXTS.locked}`}
                data-testid={`member-locked-${id}`}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-navy-500 bg-navy-800 px-3 py-2 text-sm font-bold text-white hover:border-brand"
              >
                <span className="text-muted">
                  <Lock />
                </span>
                {labelOf(id)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * Giriş yapılmamış ekran. Açılışta önce yasal uyarı penceresi gösterilir; kabul edilene kadar
 * ekranın tamamı etkisizdir (onay yalnızca bu bileşenin belleğindedir). Ana ekran: Günün
 * paylaşılanları, kilitli kategoriler, Nasıl çalışır. Kategoriye ya da "Üye girişi"ne basınca giriş
 * penceresi açılır; vazgeçilince ana ekran olduğu gibi kalır.
 */
export default function MemberLogin({ busy, error, notice, onLogin, onRetry, initialAccepted = false, intro, outro, appMode = false, initialLoginOpen, initialTarget = null }: Props) {
  const [accepted, setAccepted] = useState(initialAccepted)
  const [dialog, dispatch] = useReducer(loginDialogReducer, null, (): LoginDialogState => ({ open: initialLoginOpen ?? Boolean(error || notice), target: initialTarget }))
  const opener = useRef<HTMLElement | null>(null)

  const open = (target: CategoryId | null) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dispatch({ type: 'open', target })
  }
  const close = () => {
    if (busy) return
    dispatch({ type: 'cancel', busy })
    // Odak, pencereyi açan düğmeye döner.
    window.setTimeout(() => opener.current?.focus(), 0)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    close()
  }
  const targetLabel = dialog.target ? CATEGORIES.find((c) => c.id === dialog.target)?.label : undefined

  return (
    <div className="mx-auto w-full max-w-sm" data-testid="member-signed-out">
      {!accepted && <MemberLegalNotice onAccept={() => setAccepted(true)} />}
      <div inert={!accepted} aria-hidden={!accepted || undefined} data-testid="member-login-content">
        {/* Pencere açıkken ana ekran etkisizdir (odak pencerede kalır). */}
        <div inert={dialog.open && accepted ? true : undefined} className="space-y-4" data-testid="member-home">
          {/* Açık bölüm (ve acik.json isteği) yalnızca yasal uyarı kabul edildikten sonra: kabulden önce hiçbir istek gitmez. */}
          {accepted && intro}
          <MemberLockedCategories onPick={open} disabled={!accepted} />
          {outro}
          <button
            type="button"
            onClick={() => open(null)}
            disabled={!accepted}
            data-testid="member-open-login"
            className="w-full rounded-xl bg-brand px-4 py-3 text-sm font-extrabold text-navy-950 hover:bg-brand-dark"
          >
            {LOCKED_TEXTS.loginButton}
          </button>
          <div className="space-y-1.5 text-xs text-muted" data-testid="member-fixed-notes">
            <p>{DEFAULT_MEMBER_TEXTS.disclaimer}</p>
            {/* Uygulama modunda üyelikle ilgili tek cümle budur; web'de hesap notu aynen kalır. */}
            <p data-testid="member-account-note">{appMode ? APP_MODE_TEXTS.loginNote : DEFAULT_MEMBER_TEXTS.account}</p>
          </div>
        </div>

        {dialog.open && (
          <div className="fixed inset-0 z-40 overflow-y-auto bg-navy-950/85 p-3" data-testid="member-login-backdrop">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="member-login-title"
              onKeyDown={onKeyDown}
              data-testid="member-login-dialog"
              data-target={dialog.target ?? undefined}
              className="mx-auto mt-[8vh] w-full max-w-sm rounded-2xl border border-line bg-navy-900 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <h1 id="member-login-title" className="text-2xl font-black tracking-tight">
                  {LOCKED_TEXTS.dialogTitle}
                </h1>
                <button type="button" onClick={close} disabled={busy || !accepted} data-testid="member-login-cancel" className="shrink-0 rounded-xl border border-navy-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-600 disabled:opacity-60">
                  {LOCKED_TEXTS.cancel}
                </button>
              </div>
              <p className="mt-1 text-sm text-muted" data-testid="member-login-lead">
                {appMode ? LOCKED_TEXTS.loginLeadApp : LOCKED_TEXTS.loginLead}
              </p>
              {targetLabel && (
                <p className="mt-1 text-xs text-muted" data-testid="member-login-target">
                  {LOCKED_TEXTS.target} <span className="font-bold text-brand">{targetLabel}</span>
                </p>
              )}
              <MemberLoginForm busy={busy} error={error} notice={notice} onLogin={(u, p) => onLogin(u, p, dialog.target)} onRetry={onRetry} locked={!accepted} appMode={appMode} autoFocus />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
