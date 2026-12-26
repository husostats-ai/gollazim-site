import { useEffect, useMemo, useState } from 'react'
import { settingsRepo } from '../services/data'
import { statLineInputsOf } from '../services/statLines/inputs'
import { parseLeagueSummary, type LeagueSummary } from '../services/statLines/leagueSummary'
import {
  dayStatLines,
  lineCopyText,
  matchCopyText,
  MAX_LINES_PER_DAY,
  MAX_LINES_PER_MATCH,
  STAT_LINES_DISCLAIMER,
  STAT_LINES_EMPTY,
  statLinesAllNote,
  statLinesLimitNote,
  type StatLine,
  type StatLineInput,
} from '../services/statLines/statLines'
import { createStatStoryImages, STAT_STORY_MAX_LINES, STAT_STORY_MAX_MATCHES, statStoryTitle, type StatStoryImage, type StatStoryMatch } from '../services/image/statLinesStory'
import { STORY } from '../services/image/storyLayout'
import { useApp } from '../state/AppContext'
import { readTeamLogos } from '../state/teamLogos'
import { copyText } from '../utils/clipboard'
import { formatPlainDate } from '../utils/format'

// ÖNE ÇIKAN VERİLER sekmesinin içeriği (yalnızca admin; pages/StatLinesPage). Seçili günün maçlarında takım verisinden yalnızca betimleyici satırlar.
// Hesaplara, eşiklere, yıldıza, sıralamaya, elemelere ve üye paketine GİRMEZ. Satırı olmayan maç gösterilmez.

const COPY_BUTTON = 'shrink-0 rounded-lg border border-brand px-2.5 py-1.5 text-xs font-bold text-brand hover:bg-navy-600'
const IMAGE_BUTTON =
  'shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-bold text-navy-950 hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50'

type DayMatch = { match: StatLineInput['match']; lines: StatLine[] }
/** Seçim anahtarı: maç kimliği + satırın maç içindeki sırası */
const lineKey = (matchId: string, i: number): string => `${matchId}#${i}`

/** Görsel verisi: satır metinleri bölümden aynen; logo adresi yalnızca logo ayarı açıksa */
function storyMatches(day: readonly DayMatch[], pick: (matchId: string, i: number) => boolean): StatStoryMatch[] {
  const logos = readTeamLogos()
  return day
    .map(({ match, lines }) => ({
      id: match.id,
      time: match.time,
      league: match.league,
      home: match.home,
      away: match.away,
      homeLogo: logos ? match.teamExtras?.home?.logo : undefined,
      awayLogo: logos ? match.teamExtras?.away?.logo : undefined,
      lines: lines.flatMap((line, i) => (pick(match.id, i) ? [line.text] : [])),
    }))
    .filter((m) => m.lines.length > 0)
}

/** Önizleme: her görsel ayrı ayrı indirilir (gollazim-one-cikan-YYYY-MM-DD-N.png) */
function ImagePreview({ title, images, onClose }: { title: string; images: (StatStoryImage & { url: string })[]; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={`${title} görseli`} className="fixed inset-0 z-50 overflow-y-auto bg-navy-950 p-4" data-testid="stat-story-preview">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3">
        <p className="text-center text-xs text-muted">
          ÖNİZLEME · {STORY.width} × {STORY.height} piksel · Instagram Story{images.length > 1 ? ` · ${images.length} görsel` : ''}
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          {images.map((image) => (
            <figure key={image.url} className="flex flex-col items-center gap-2" data-testid="stat-story-page">
              <img
                src={image.url}
                alt={`${title}${image.pages > 1 ? ` ${image.page}/${image.pages}` : ''}`}
                width={STORY.width}
                height={STORY.height}
                className="max-h-[68vh] w-auto rounded-xl border border-navy-600"
              />
              {image.pages > 1 && (
                <figcaption className="text-xs font-bold text-muted">
                  Sayfa {image.page}/{image.pages}
                </figcaption>
              )}
              <a href={image.url} download={image.fileName} className="rounded-xl bg-brand px-5 py-2.5 text-center text-sm font-bold text-navy-950 hover:bg-brand-dark" data-testid="stat-story-download">
                İndir (PNG)
              </a>
            </figure>
          ))}
        </div>
        <button type="button" onClick={onClose} className="rounded-xl border border-navy-500 px-5 py-2.5 text-sm font-bold" data-testid="stat-story-close">
          Kapat
        </button>
      </div>
    </div>
  )
}

function CopyButton({ text, label, testId }: { text: string; label: string; testId: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <button type="button" onClick={async () => setCopied(await copyText(text))} className={COPY_BUTTON} data-testid={testId}>
      {copied === true ? 'Kopyalandı' : copied === false ? 'Kopyalanamadı' : label}
    </button>
  )
}

/** Lig özeti dosyası: yüklüyse hesap tarihi ve lig sayısı; dosya seçici */
function SummaryLoader({ summary, onLoaded }: { summary: LeagueSummary | null; onLoaded: (s: LeagueSummary) => void }) {
  const [error, setError] = useState<string | null>(null)
  const load = async (file: File | undefined) => {
    if (!file) return
    try {
      const parsed = parseLeagueSummary(JSON.parse(await file.text()))
      await settingsRepo.setLeagueSummary(parsed)
      setError(null)
      onLoaded(parsed)
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Lig özeti okunamadı (JSON değil).' : e instanceof Error ? e.message : 'Lig özeti okunamadı.')
    }
  }
  return (
    <div className="mt-3 rounded-xl border border-line bg-navy-800 p-3 text-xs" data-testid="stat-lines-summary">
      <p className="text-muted" data-testid="stat-lines-summary-state">
        {summary
          ? `Lig özeti: ${Object.keys(summary.leagues).length} lig, hesap ${formatPlainDate(summary.computedOn)} (son 3 tamamlanmış sezon). Özeti olmayan yarışmalarda (kupalar) yalnızca son 5 maç ve H2H satırları çıkabilir; kupalarda oyuncu listesi alınmadığından golcü satırı çıkmaz.`
          : 'Lig özeti yüklenmedi: lig ortalamasıyla karşılaştırılan satırlar çıkmaz; yalnızca golcü, son 5 maç ve H2H satırları.'}
      </p>
      <label className="mt-2 block font-semibold">
        Lig özeti dosyası (JSON)
        <input type="file" accept="application/json,.json" onChange={(e) => void load(e.target.files?.[0])} className="mt-1 block w-full text-xs" data-testid="stat-lines-summary-input" />
      </label>
      {error && (
        <p className="mt-1 font-semibold text-loss-text" data-testid="stat-lines-summary-error">
          {error}
        </p>
      )}
    </div>
  )
}

function MatchBlock({
  match,
  lines,
  selected,
  onToggle,
  onImage,
  busy,
}: DayMatch & { selected: (i: number) => boolean; onToggle: (i: number) => void; onImage: () => void; busy: boolean }) {
  return (
    <li className="min-w-0 rounded-xl border border-line bg-navy-800 p-3" data-testid="stat-lines-match" data-match={match.id}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <p className="text-sm leading-snug font-bold break-words">
            {match.time && <span className="mr-1.5 text-muted">{match.time}</span>}
            {match.home} <span className="text-muted">–</span> {match.away}
          </p>
          {match.league && <p className="mt-0.5 text-[11px] break-words text-muted">{match.league}</p>}
        </div>
        <span className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onImage} disabled={busy} className={IMAGE_BUTTON} data-testid="stat-story-match">
            Bu maçtan görsel oluştur
          </button>
          <CopyButton text={matchCopyText(match, lines)} label="Maçın satırlarını kopyala" testId="stat-lines-copy-match" />
        </span>
      </div>
      <ul className="mt-2 grid grid-cols-1 gap-2">
        {lines.map((line, i) => (
          <li key={`${line.kind}-${i}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5" data-testid="stat-lines-line" data-kind={line.kind}>
            <label className="flex min-w-0 flex-1 items-start gap-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand" checked={selected(i)} onChange={() => onToggle(i)} data-testid="stat-lines-select" />
              <span className="min-w-0 text-sm leading-snug break-words">{line.text}</span>
            </label>
            <CopyButton text={lineCopyText(match, line)} label="Kopyala" testId="stat-lines-copy-line" />
          </li>
        ))}
      </ul>
    </li>
  )
}

/** Günlük sınır uyarısı ve yanındaki düğme: "Tümünü göster (190)" / "İlk 12'ye dön" */
export function LimitNotice({ shown, total, showAll, onToggle }: { shown: number; total: number; showAll: boolean; onToggle: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <p className="min-w-0 text-xs font-semibold text-warn" data-testid="stat-lines-limit">
        {showAll ? statLinesAllNote(total) : statLinesLimitNote(shown, total)}
      </p>
      <button type="button" onClick={onToggle} className={COPY_BUTTON} data-testid="stat-lines-show-all">
        {showAll ? `İlk ${MAX_LINES_PER_DAY}'ye dön` : `Tümünü göster (${total})`}
      </button>
    </div>
  )
}

export default function StatLinesPanel() {
  const { matches, selectedDate, leagueSnapshots, teamAliases, teamLists, teamListAliases } = useApp()
  const [summary, setSummary] = useState<LeagueSummary | null>(null)

  useEffect(() => {
    let alive = true
    void settingsRepo.getLeagueSummary().then((s) => alive && setSummary(s))
    return () => {
      alive = false
    }
  }, [])

  // Varsayılan görünüm günlük sınırla; üye paketine listelenen maçların bütün satırları gider. "Tümünü göster" yalnızca bu ekranı değiştirir, gün değişince kapanır.
  const [showAll, setShowAll] = useState(false)
  useEffect(() => setShowAll(false), [selectedDate])
  const { limited, full } = useMemo(() => {
    // Üye paketiyle aynı girdi (services/statLines/inputs)
    const inputs = statLineInputsOf(matches.filter((m) => m.date === selectedDate), leagueSnapshots, teamAliases, summary, teamLists, teamListAliases)
    return { limited: dayStatLines(inputs), full: dayStatLines(inputs, Infinity) }
  }, [matches, selectedDate, leagueSnapshots, teamAliases, summary, teamLists, teamListAliases])
  const day = showAll ? full : limited
  const shown = day.matches.reduce((n, m) => n + m.lines.length, 0)

  // Görsel seçimi: varsayılan boş; gün değişince sıfırlanır. Satır metinleri bölümden aynen görsele geçer.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [images, setImages] = useState<(StatStoryImage & { url: string })[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  useEffect(() => setPicked(new Set()), [selectedDate])
  useEffect(() => () => images?.forEach((image) => URL.revokeObjectURL(image.url)), [images])
  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  // Seçim günün bütün satırları üzerindendir: ilk 12'ye dönünce listede görünmeyen seçimler korunur ve görsele girer.
  const countPicked = (list: readonly DayMatch[]) => list.reduce((n, m) => n + m.lines.filter((_, i) => picked.has(lineKey(m.match.id, i))).length, 0)
  const pickedCount = countPicked(full.matches)
  const pickedElsewhere = pickedCount - countPicked(day.matches)

  const createImages = async (source: StatStoryMatch[]) => {
    if (!selectedDate || source.length === 0) return
    setBusy(true)
    setImageError(null)
    try {
      const made = await createStatStoryImages(source, selectedDate)
      setImages(made.map((image) => ({ ...image, url: URL.createObjectURL(image.blob) })))
    } catch (e) {
      setImageError(e instanceof Error ? e.message : 'Görsel oluşturulamadı.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4" data-testid="stat-lines-panel">
      <span className="inline-flex items-center rounded-full border border-navy-500 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-muted" data-testid="stat-lines-badge">
        {shown} satır · {day.matches.length} maç
      </span>
      <p className="mt-1 text-sm font-semibold text-warn" data-testid="stat-lines-disclaimer">
        {STAT_LINES_DISCLAIMER}
      </p>
      <p className="mt-1 text-xs text-muted">
        {selectedDate ? formatPlainDate(selectedDate) : 'Gün seçili değil'} · Takım verisinden (ev sahibi evinde, deplasman dışarıda) kısa betimleyici satırlar. Maçlar başlama saatine göre, satırlar sabit sırayla; maç başına en çok {MAX_LINES_PER_MATCH} (önce kartta yazmayanlar), varsayılan görünümde en çok {MAX_LINES_PER_DAY} satır.
      </p>

      <SummaryLoader summary={summary} onLoaded={setSummary} />

      {day.matches.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="stat-story-bar">
          <button
            type="button"
            onClick={() => void createImages(storyMatches(full.matches, (id, i) => picked.has(lineKey(id, i))))}
            disabled={busy || pickedCount === 0}
            className={IMAGE_BUTTON}
            data-testid="stat-story-selected"
          >
            {busy ? 'Hazırlanıyor…' : 'Seçilenlerden görsel oluştur'}
          </button>
          <span className="text-xs text-muted" data-testid="stat-story-count">
            {pickedCount > 0 ? `${pickedCount} satır seçili${pickedElsewhere > 0 ? ` (${pickedElsewhere} tanesi bu görünümde yok)` : ''}` : 'Görsel için satır seç'} · görsel başına en çok {STAT_STORY_MAX_MATCHES} maç, {STAT_STORY_MAX_LINES} satır; fazlası ayrı görsele bölünür
          </span>
          {imageError && (
            <span className="text-xs font-semibold text-loss-text" data-testid="stat-story-error">
              {imageError}
            </span>
          )}
        </div>
      )}

      {limited.truncatedFrom !== null && <LimitNotice shown={shown} total={limited.truncatedFrom} showAll={showAll} onToggle={() => setShowAll((on) => !on)} />}

      {day.matches.length === 0 ? (
        <p className="mt-3 text-sm text-muted" data-testid="stat-lines-empty">
          {STAT_LINES_EMPTY}
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3" data-testid="stat-lines-list">
          {day.matches.map((m) => (
            <MatchBlock
              key={m.match.id}
              match={m.match}
              lines={m.lines}
              selected={(i) => picked.has(lineKey(m.match.id, i))}
              onToggle={(i) => toggle(lineKey(m.match.id, i))}
              onImage={() => void createImages(storyMatches([m], () => true))}
              busy={busy}
            />
          ))}
        </ul>
      )}

      {images && selectedDate && <ImagePreview title={statStoryTitle(selectedDate)} images={images} onClose={() => setImages(null)} />}
    </section>
  )
}
