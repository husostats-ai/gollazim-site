import { useEffect, useMemo, useState } from 'react'
import { MIXED_RESULT_LABELS } from '../config/mixedStoryTexts'
import { getCategory } from '../config/categories'
import { matchesRepo, picksRepo, resultsRepo, settingsRepo, sharedRepo } from '../services/data'
import { createMixedResultStoryPng, mixedResultFileName, mixedResultStoryPages } from '../services/image/mixedResultStory'
import { STORY } from '../services/image/storyLayout'
import { MIXED_PAGE_SIZE, togglePair } from '../services/story/mixed'
import {
  defaultResultDate,
  defaultResultSelection,
  isDecided,
  loadMixedResultCandidates,
  loadMixedResultSource,
  mixedResultCounts,
  mixedResultIntro,
  resolveResultSelection,
  resultDateOptions,
  type MixedResultCandidate,
  type MixedResultReader,
} from '../services/story/mixedResult'
import { useApp } from '../state/AppContext'
import type { Pick, SharedPick } from '../types'
import { formatDateChip, formatPlainDate, shiftDate } from '../utils/format'

// Yalnızca okuma metotları verilir: bu panel paylaşım kaydı açamaz ve değiştiremez.
const reader: MixedResultReader = { shared: sharedRepo, picks: picksRepo, matches: matchesRepo, results: resultsRepo }

const STATUS_TONE: Record<MixedResultCandidate['status'], string> = {
  won: 'border-win-line text-win',
  lost: 'border-loss-line text-loss-text',
  void: 'border-navy-500 text-muted',
  pending: 'border-warn-line text-warn',
}

/**
 * Admin "Karma görsel → Sonuç görseli": seçilen günün paylaşılan (maç + kategori) çiftlerinin sonuçları.
 * Önizleme ve indirme paylaşım kaydı OLUŞTURMAZ ve mevcut kayıtları DEĞİŞTİRMEZ.
 */
export default function MixedResultPanel() {
  const { today, dataVersion } = useApp()
  const [source, setSource] = useState<{ shared: SharedPick[]; picks: Pick[] } | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<MixedResultCandidate[] | null>(null)
  const [keys, setKeys] = useState<string[]>([])
  const [preview, setPreview] = useState<{ url: string; fileName: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadMixedResultSource(reader).then((next) => {
      if (cancelled) return
      setSource(next)
      setDate((current) => current ?? defaultResultDate(next.shared, next.picks, today))
    })
    return () => {
      cancelled = true
    }
  }, [dataVersion, today])

  useEffect(() => {
    if (!source || !date) return
    let cancelled = false
    setCandidates(null)
    void loadMixedResultCandidates(date, source, reader).then((next) => {
      if (cancelled) return
      setCandidates(next)
      // Sonuçlanmış çiftler seçili gelir; bekleyen ve değerlendirilemeyenler seçilmez.
      setKeys(defaultResultSelection(next))
    })
    return () => {
      cancelled = true
    }
  }, [source, date])

  useEffect(() => () => preview?.forEach((p) => URL.revokeObjectURL(p.url)), [preview])

  const options = useMemo(() => (source ? resultDateOptions(source.shared, today) : [today]), [source, today])
  const selected = candidates ? resolveResultSelection(candidates, keys) : []
  const counts = mixedResultCounts(selected)
  const pageCount = Math.ceil(selected.length / MIXED_PAGE_SIZE)

  const onCreate = async () => {
    if (!date || selected.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const texts = await settingsRepo.getStoryTexts()
      const pages = await Promise.all(
        mixedResultStoryPages(selected, date, formatPlainDate(date), mixedResultIntro(selected, date)).map(async (data) => ({
          url: URL.createObjectURL(await createMixedResultStoryPng(data, texts)),
          fileName: mixedResultFileName(data, date),
        })),
      )
      setPreview(pages)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Görsel oluşturulamadı.')
    } finally {
      setBusy(false)
    }
  }

  // Yalnızca dosya indirilir; hiçbir kayıt yazılmaz.
  const onDownload = () => {
    for (const page of preview ?? []) {
      const link = document.createElement('a')
      link.href = page.url
      link.download = page.fileName
      link.click()
    }
  }

  return (
    <div data-testid="mixed-result">
      <p className="mt-1 text-xs text-muted">
        Seçilen günün paylaşılan maç-kategori çiftlerinin sonuçları. Sonucu girilmiş olanlar seçili gelir. Bu görsel paylaşım kaydı oluşturmaz ve
        mevcut kayıtları değiştirmez. Görsel başına en fazla {MIXED_PAGE_SIZE} satır.
      </p>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-semibold">
          Gün
          <select
            value={date ?? ''}
            onChange={(e) => setDate(e.target.value)}
            data-testid="mixed-result-date"
            className="rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm font-bold text-white"
          >
            {options.map((d) => (
              <option key={d} value={d}>
                {formatDateChip(d, today)}{d === today || d === shiftDate(today, -1) ? ` · ${formatPlainDate(d)}` : ''}
              </option>
            ))}
          </select>
        </label>
        <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {error && <span className="text-[11px] text-loss-text">{error}</span>}
          <span className="text-[11px] font-bold whitespace-nowrap" data-testid="mixed-result-count">
            {selected.length} seçili · {counts.decided} sonuçlandı · {counts.realized} gerçekleşti{pageCount > 1 ? ` · ${pageCount} görsel` : ''}
          </span>
          <button
            type="button"
            onClick={onCreate}
            disabled={busy || selected.length === 0}
            data-testid="mixed-result-preview"
            className="rounded-lg border border-brand px-3 py-1.5 text-xs font-bold whitespace-nowrap text-brand hover:bg-navy-600 disabled:cursor-not-allowed disabled:border-navy-500 disabled:text-muted disabled:hover:bg-transparent"
          >
            {busy ? 'Hazırlanıyor…' : 'Sonuç görselini önizle'}
          </button>
        </span>
      </div>

      {candidates === null ? (
        <p className="mt-2 text-sm text-muted">Yükleniyor…</p>
      ) : candidates.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Bu günde paylaşılan maç-kategori çifti yok.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
          {candidates.map((c) => (
            <li key={c.key}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-navy-600">
                <input
                  type="checkbox"
                  checked={keys.includes(c.key)}
                  onChange={() => setKeys((k) => togglePair(k, c.key))}
                  data-testid="mixed-result-select"
                  className="h-5 w-5 shrink-0 accent-brand"
                />
                <span className="w-11 shrink-0 text-xs text-muted">{c.time ?? '—'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {c.home} <span className="text-muted">–</span> {c.away}
                  </span>
                  <span className="block truncate text-[11px] text-brand">{getCategory(c.categoryId).label}</span>
                </span>
                {c.score && <span className="shrink-0 font-black">{c.score}</span>}
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_TONE[c.status]}`}>
                  {isDecided(c.status) || c.status === 'void' ? MIXED_RESULT_LABELS[c.status] : 'bekliyor'}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {preview && (
        <div role="dialog" aria-modal="true" aria-label="Karma sonuç görseli" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-navy-950 p-4">
          <div className="flex max-w-full gap-3 overflow-x-auto">
            {preview.map((p, i) => (
              <img
                key={p.url}
                src={p.url}
                alt={`Karma sonuç görseli ${i + 1}/${preview.length}`}
                width={STORY.width}
                height={STORY.height}
                className="max-h-[68vh] w-auto shrink-0 rounded-xl border border-navy-600"
              />
            ))}
          </div>
          <p className="text-center text-xs text-muted">
            ÖNİZLEME · {preview.length} görsel · {STORY.width} × {STORY.height} piksel · Instagram Story
          </p>
          <p className="text-center text-xs text-muted">Sonuç görseli paylaşım kaydı değildir: indirmek kayıt açmaz ve kayıtları değiştirmez.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={onDownload} data-testid="mixed-result-download" className="rounded-xl bg-brand px-5 py-2.5 text-center text-sm font-bold text-navy-950 hover:bg-brand-dark">
              {preview.length > 1 ? `${preview.length} görseli indir` : 'PNG indir'}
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
