import { useEffect, useMemo, useState } from 'react'
import { CATEGORIES } from '../config/categories'
import { settingsRepo } from '../services/data'
import { createMixedStoryPng, mixedStoryFileName, mixedStoryPages } from '../services/image/mixedStory'
import { STORY } from '../services/image/storyLayout'
import { MIXED_PAGE_SIZE, mixedCandidates, mixedIntro, recordMixedShare, resolveMixed, toggleCategory, togglePair, type MixedCandidate } from '../services/story/mixed'
import { findActiveShared } from '../services/story/shared'
import { useApp } from '../state/AppContext'
import { todayInAppZone } from '../utils/date'
import { formatLongDate } from '../utils/format'
import MixedResultPanel from './MixedResultPanel'
import { PREVIEW_NOTE } from './StoryButton'

interface Preview {
  pages: { url: string; fileName: string }[]
  /** Önizlenen görsellerdeki çiftler; indirme anında tam olarak bunlar kaydedilir */
  selected: MixedCandidate[]
}

type MixedMode = 'share' | 'result'
const MODES: { id: MixedMode; label: string }[] = [
  { id: 'share', label: 'Karma görsel' },
  { id: 'result', label: 'Sonuç görseli' },
]

/** Admin "Karma görsel": iki sekme. Karma görsel (paylaşım) ve paylaşılan çiftlerin sonuç görseli. */
export default function MixedStoryPanel() {
  const [mode, setMode] = useState<MixedMode>('share')
  return (
    <div className="mt-4 border-t border-line pt-3" data-testid="mixed-story">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold tracking-wide">KARMA GÖRSEL</h3>
        <div className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-0.5" role="group" aria-label="Karma görsel türü">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              data-testid={`mixed-mode-${m.id}`}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors ${mode === m.id ? 'bg-brand text-navy-950' : 'text-muted hover:text-white'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      {/* İkisi de bağlı kalır: sekme değişince karma görseldeki seçim kaybolmaz. */}
      <div hidden={mode !== 'share'}>
        <MixedSharePanel />
      </div>
      {mode === 'result' && <MixedResultPanel />}
    </div>
  )
}

/** Karma görsel: kategoriden bağımsız (maç + kategori) seçimi, önizleme ve indirme (indirince paylaşıldı kaydı). */
function MixedSharePanel() {
  const { analysis, listedCategories, selectedDate, sharedPicks, recordShared } = useApp()
  const [keys, setKeys] = useState<string[]>([])
  const [preview, setPreview] = useState<Preview | null>(null)
  const [saved, setSaved] = useState<{ added: number; late: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Seçim güne aittir ve kalıcı değildir: gün değişince boşalır.
  useEffect(() => setKeys([]), [selectedDate])
  useEffect(() => () => preview?.pages.forEach((p) => URL.revokeObjectURL(p.url)), [preview])

  const candidates = useMemo(() => mixedCandidates(analysis), [analysis])
  const { selected, missing } = resolveMixed(candidates, keys)
  const pageCount = Math.ceil(selected.length / MIXED_PAGE_SIZE)

  const onCreate = async () => {
    if (!selectedDate || selected.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const texts = await settingsRepo.getStoryTexts()
      // Önizleme hiçbir kayıt oluşturmaz; paylaşıldı kaydı yalnızca indirme anında açılır.
      const pages = await Promise.all(
        // Başlıktaki N ve X günün listelerinden (sitedeki liste kuralı) hesaplanır; seçimden değil.
        mixedStoryPages(selected, formatLongDate(selectedDate), mixedIntro(listedCategories, selectedDate, todayInAppZone())).map(async (data) => ({
          url: URL.createObjectURL(await createMixedStoryPng(data, texts)),
          fileName: mixedStoryFileName(data, selectedDate),
        })),
      )
      setSaved(null)
      setPreview({ pages, selected })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Görsel oluşturulamadı.')
    } finally {
      setBusy(false)
    }
  }

  const onDownload = async () => {
    if (!preview) return
    for (const page of preview.pages) {
      const link = document.createElement('a')
      link.href = page.url
      link.download = page.fileName
      link.click()
    }
    try {
      // Kategori görseliyle aynı kayıt yolu: her kategori için o kategoride görselde yer alan maçlar.
      setSaved(await recordMixedShare(preview.selected, recordShared))
    } catch {
      setError('Görsel indirildi ama paylaşıldı kaydı yazılamadı.')
    }
  }

  return (
    <div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted">
            Farklı kategorilerden maç seçip tek görsel üretin. Görsel başına en fazla {MIXED_PAGE_SIZE} satır; fazlası ayrı görsellere bölünür.
          </p>
        </div>
        <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {missing > 0 && <span className="text-[11px] text-warn">{missing} seçili maç artık listede değil</span>}
          {error && <span className="text-[11px] text-loss-text">{error}</span>}
          <span className="text-[11px] font-bold whitespace-nowrap" data-testid="mixed-count">
            {selected.length} seçili{pageCount > 1 ? ` · ${pageCount} görsel` : ''}
          </span>
          {keys.length > 0 && (
            <button type="button" onClick={() => setKeys([])} className="text-[11px] font-semibold text-muted underline hover:text-white">
              Seçimi temizle
            </button>
          )}
          <button
            type="button"
            onClick={onCreate}
            disabled={busy || selected.length === 0}
            data-testid="mixed-preview"
            className="rounded-lg border border-brand px-3 py-1.5 text-xs font-bold whitespace-nowrap text-brand hover:bg-navy-600 disabled:cursor-not-allowed disabled:border-navy-500 disabled:text-muted disabled:hover:bg-transparent"
          >
            {busy ? 'Hazırlanıyor…' : 'Karma görseli önizle'}
          </button>
        </span>
      </div>

      {candidates.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Seçili günde eşiği geçen öneri yok.</p>
      ) : (
        <div className="mt-2 grid gap-3">
          {CATEGORIES.filter((c) => candidates.some((x) => x.categoryId === c.id)).map((c) => {
            const own = candidates.filter((x) => x.categoryId === c.id)
            return (
              <div key={c.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wide text-brand">{c.label}</span>
                  <button type="button" onClick={() => setKeys((k) => toggleCategory(k, candidates, c.id))} className="text-[11px] font-semibold text-muted underline hover:text-white">
                    {own.every((x) => keys.includes(x.key)) ? 'Hiçbirini seçme' : 'Tümünü seç'}
                  </button>
                </div>
                <ul className="mt-1 divide-y divide-line rounded-xl border border-line">
                  {own.map((x) => {
                    const { match, percent } = x.prediction
                    const shared = selectedDate ? findActiveShared(sharedPicks, selectedDate, c.id, match.id) : undefined
                    return (
                      <li key={x.key}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-navy-600">
                          <input
                            type="checkbox"
                            checked={keys.includes(x.key)}
                            onChange={() => setKeys((k) => togglePair(k, x.key))}
                            data-testid="mixed-select"
                            className="h-5 w-5 shrink-0 accent-brand"
                          />
                          <span className="w-11 shrink-0 text-xs text-muted">{match.time ?? '—'}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">
                              {match.home} <span className="text-muted">–</span> {match.away}
                            </span>
                            <span className="block truncate text-[11px] text-muted">{match.league}</span>
                          </span>
                          {shared && <span className="shrink-0 rounded-full border border-brand px-2 py-0.5 text-[10px] font-bold text-brand">Paylaşıldı</span>}
                          <span className="shrink-0 font-black text-brand">%{percent}</span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      )}

      {preview && (
        <div role="dialog" aria-modal="true" aria-label="Karma story görseli" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-navy-950 p-4">
          <div className="flex max-w-full gap-3 overflow-x-auto">
            {preview.pages.map((p, i) => (
              <img
                key={p.url}
                src={p.url}
                alt={`Karma görsel ${i + 1}/${preview.pages.length}`}
                width={STORY.width}
                height={STORY.height}
                className="max-h-[68vh] w-auto shrink-0 rounded-xl border border-navy-600"
              />
            ))}
          </div>
          <p className="text-center text-xs text-muted">
            ÖNİZLEME · {preview.pages.length} görsel · {STORY.width} × {STORY.height} piksel · Instagram Story
          </p>
          {saved ? (
            <p className="text-center text-xs text-win" data-testid="mixed-saved">
              İndirildi; görsellerdeki {preview.selected.length} maç-kategori çifti paylaşıldı olarak kayıtlı
              {saved.added > 0 ? ` (${saved.added} yeni kayıt).` : ' (yeni kayıt yok, hepsi zaten kayıtlıydı).'}
              {saved.late > 0 && <span className="block text-warn">{saved.late} çift maç başladıktan sonra paylaşıldı olarak işaretlendi</span>}
            </p>
          ) : (
            <p className="text-center text-xs text-muted">{PREVIEW_NOTE}</p>
          )}
          {error && <p className="text-center text-xs text-loss-text">{error}</p>}
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => void onDownload()} data-testid="mixed-download" className="rounded-xl bg-brand px-5 py-2.5 text-center text-sm font-bold text-navy-950 hover:bg-brand-dark">
              {preview.pages.length > 1 ? `${preview.pages.length} görseli indir ve paylaşıldı olarak kaydet` : 'İndir ve paylaşıldı olarak kaydet'}
            </button>
            <button type="button" onClick={() => setPreview(null)} className="rounded-xl border border-navy-500 px-5 py-2.5 text-sm font-bold">
              Kapat
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
