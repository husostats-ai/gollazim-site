import { useRef, useState } from 'react'
import { restoreBackup } from '../services/data/backupFile'
import { LOAD_ERROR_TEXT, type LoadErrorInfo } from '../services/data/loadError'

// Admin açılışında veri okunamadığında (ya da sayfa çizilirken hata olduğunda) boş ekran yerine
// gösterilir: neden, ne yapılmalı ve uygunsa yedekten geri yükleme. Yalnızca admin sitesindedir.

type Status = { kind: 'ok' | 'info' | 'error'; text: string } | null

const STATUS_TONE = { ok: 'text-win', info: 'text-muted', error: 'text-loss' } as const
const BUTTON = 'rounded-xl px-4 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50'

export default function LoadErrorScreen({ error }: { error: LoadErrorInfo }) {
  const text = LOAD_ERROR_TEXT[error.kind]
  const fileInput = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)

  const onFile = async (file: File) => {
    setBusy(true)
    setStatus(null)
    try {
      const outcome = await restoreBackup(file)
      if (outcome.kind === 'cancelled') setStatus({ kind: 'info', text: outcome.reason })
      else setStatus({ kind: 'ok', text: `Yedek yüklendi: ${outcome.backup.matches.length} maç, ${outcome.backup.results.length} skor. Sayfayı yenileyin.` })
    } catch (e) {
      setStatus({ kind: 'error', text: `Yedek yüklenemedi: ${e instanceof Error ? e.message : String(e)} Tarayıcıdaki veri değişmedi.` })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh">
      <main className="mx-auto max-w-6xl px-4 py-6">
        <section className="min-w-0 rounded-2xl border border-loss-line bg-navy-700 p-4" role="alert" data-testid="load-error" data-kind={error.kind}>
          <h1 className="text-lg font-extrabold tracking-wide text-loss">{text.title}</h1>
          <p className="mt-2 text-sm">{text.reason}</p>
          {/* Numara metinde yazılır: yalnızca var olan stil sınıfları kullanılır (üye CSS'i değişmesin). */}
          <ol className="mt-3 space-y-1 text-sm">
            {text.steps.map((step, i) => (
              <li key={step}>
                {i + 1}. {step}
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => window.location.reload()} className={`${BUTTON} bg-brand text-navy-950 hover:bg-brand-dark`} data-testid="load-error-reload">
              Sayfayı yenile
            </button>
            {text.offerRestore && (
              <>
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={busy}
                  className={`${BUTTON} border border-brand text-brand hover:bg-navy-600`}
                  data-testid="load-error-restore"
                >
                  Yedeği geri yükle (JSON)
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void onFile(file)
                  }}
                />
              </>
            )}
          </div>
          {text.offerRestore && (
            <p className="mt-2 text-xs text-muted">
              Geri yükleme, Admin → VERİ YEDEĞİ ile aynı akıştır: önce mevcut verinin güvenlik yedeği istenir; mevcut veri okunamıyorsa geri yükleme yapılmaz ve veri değişmez.
            </p>
          )}
          {status && (
            <p className={`mt-2 text-sm ${STATUS_TONE[status.kind]}`} role="status" data-testid="load-error-status">
              {status.text}
            </p>
          )}
          <p className="mt-4 text-xs break-words text-muted" data-testid="load-error-detail">
            Teknik ayrıntı: {error.detail}
          </p>
        </section>
      </main>
    </div>
  )
}
