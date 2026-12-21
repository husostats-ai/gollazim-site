import { useEffect, useMemo, useState } from 'react'
import { settingsRepo } from '../services/data'
import { verifiedTableRows } from '../services/league/standing'
import { parseLeagueSummary, type LeagueSummary } from '../services/statLines/leagueSummary'
import {
  dayStatLines,
  lineCopyText,
  matchCopyText,
  STAT_LINES_DISCLAIMER,
  STAT_LINES_EMPTY,
  statLinesLimitNote,
  type StatLine,
  type StatLineInput,
} from '../services/statLines/statLines'
import { useApp } from '../state/AppContext'
import { copyText } from '../utils/clipboard'
import { formatPlainDate } from '../utils/format'
import DatePicker from './DatePicker'

// ÖNE ÇIKAN VERİLER sekmesi (yalnızca admin). Seçili günün maçlarında takım verisinden yalnızca betimleyici satırlar.
// Hesaplara, eşiklere, yıldıza, sıralamaya, elemelere ve üye paketine GİRMEZ. Satırı olmayan maç gösterilmez.

const COPY_BUTTON = 'shrink-0 rounded-lg border border-brand px-2.5 py-1.5 text-xs font-bold text-brand hover:bg-navy-600'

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
          ? `Lig özeti: ${Object.keys(summary.leagues).length} lig, hesap ${formatPlainDate(summary.computedOn)} (son 3 tamamlanmış sezon). Özeti olmayan ligde yalnızca golcü, son 5 maç ve H2H satırları çıkar.`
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

function MatchBlock({ match, lines }: { match: StatLineInput['match']; lines: StatLine[] }) {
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
        <CopyButton text={matchCopyText(match, lines)} label="Maçın satırlarını kopyala" testId="stat-lines-copy-match" />
      </div>
      <ul className="mt-2 grid grid-cols-1 gap-2">
        {lines.map((line, i) => (
          <li key={`${line.kind}-${i}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5" data-testid="stat-lines-line" data-kind={line.kind}>
            <p className="min-w-0 text-sm leading-snug break-words">{line.text}</p>
            <CopyButton text={lineCopyText(match, line)} label="Kopyala" testId="stat-lines-copy-line" />
          </li>
        ))}
      </ul>
    </li>
  )
}

export default function StatLinesPanel() {
  const { matches, selectedDate, leagueSnapshots, teamAliases } = useApp()
  const [summary, setSummary] = useState<LeagueSummary | null>(null)

  useEffect(() => {
    let alive = true
    void settingsRepo.getLeagueSummary().then((s) => alive && setSummary(s))
    return () => {
      alive = false
    }
  }, [])

  const day = useMemo(() => {
    const dayMatches = matches.filter((m) => m.date === selectedDate)
    const inputs: StatLineInput[] = dayMatches.map((match) => {
      // Son 5 maç: maçtan önceki doğrulanmış lig tablosu satırı (engelliyse kullanılmaz)
      const rows = verifiedTableRows(match, dayMatches, leagueSnapshots, teamAliases)
      const last5 = (r: typeof rows.home) => (r && r.blocked === null ? (r.row.last5 ?? null) : null)
      return { match, last5: { home: last5(rows.home), away: last5(rows.away) }, summary: (match.league && summary?.leagues[match.league]) || null }
    })
    return dayStatLines(inputs)
  }, [matches, selectedDate, leagueSnapshots, teamAliases, summary])
  const shown = day.matches.reduce((n, m) => n + m.lines.length, 0)

  return (
    <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4" data-testid="stat-lines-panel">
      <h2 className="font-extrabold tracking-wide">GÜNÜN ÖNE ÇIKAN VERİLERİ</h2>
      <p className="mt-1 text-sm font-semibold text-warn" data-testid="stat-lines-disclaimer">
        {STAT_LINES_DISCLAIMER}
      </p>
      <p className="mt-1 text-xs text-muted">
        {selectedDate ? formatPlainDate(selectedDate) : 'Gün seçili değil'} · Takım verisinden (ev sahibi evinde, deplasman dışarıda) kısa betimleyici satırlar. Maçlar başlama saatine göre, satırlar sabit sırayla; maç başına en çok 3, günde en çok 12 satır.
      </p>

      <div className="mt-3">
        <DatePicker />
      </div>

      <SummaryLoader summary={summary} onLoaded={setSummary} />

      {day.truncatedFrom !== null && (
        <p className="mt-3 text-xs font-semibold text-warn" data-testid="stat-lines-limit">
          {statLinesLimitNote(shown, day.truncatedFrom)}
        </p>
      )}

      {day.matches.length === 0 ? (
        <p className="mt-3 text-sm text-muted" data-testid="stat-lines-empty">
          {STAT_LINES_EMPTY}
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3" data-testid="stat-lines-list">
          {day.matches.map((m) => (
            <MatchBlock key={m.match.id} match={m.match} lines={m.lines} />
          ))}
        </ul>
      )}
    </section>
  )
}
