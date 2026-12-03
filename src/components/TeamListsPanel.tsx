import { useEffect, useMemo, useState } from 'react'
import { matchesRepo, teamListsRepo } from '../services/data'
import { tableAgeText } from '../services/league/standing'
import { listFor, rowMatches, sameSpelling, TEAM_LIST_LEAGUES, teamListAliasId, UNMATCHED_REASONS, UNMATCHED_TEXT, type RowMatch } from '../services/teamLists/matching'
import { TEAM_LIST_LABELS } from '../services/teamLists/notes'
import { parseTeamList, type ParsedTeamList } from '../services/teamLists/parser'
import { isRateType, TEAM_LIST_STALE_DAYS, TEAM_LIST_TYPES, teamListId, type RateRow, type ShotsRow, type SkippedLine, type TeamList, type TeamListType } from '../services/teamLists/types'
import { useApp } from '../state/AppContext'
import type { TeamAlias } from '../types'

// Takım listeleri yapıştırma (yalnızca admin). Liste kartta yalnızca bilgi notu olarak görünür; analize,
// istatistiğe, yıldıza, AI prompt'una, görsellere ve üye paketine girmez. Yeni yapıştırma eskisini silmez.

const BUTTON = 'rounded-xl px-4 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50'
const FIELD = 'min-w-0 rounded-lg border border-navy-500 bg-navy-800 px-2.5 py-2 text-sm text-white outline-none focus:border-brand'
const DAY_MS = 86_400_000
const DEFAULT_SOURCE = 'FootyStats'

const TYPE_TEXT: Record<TeamListType, string> = {
  cleanSheet: `${TEAM_LIST_LABELS.cleanSheet} (gol yememe)`,
  over25: TEAM_LIST_LABELS.over25,
  shots: `${TEAM_LIST_LABELS.shots} (Takımlar sekmesi)`,
}

const rowSummary = (row: RateRow | ShotsRow): string =>
  'hits' in row ? `${row.hits}/${row.played} · %${row.percent}` : `${row.shots} şut / ${row.played} maç · maç başı ${(Math.round((row.shots / row.played) * 10) / 10).toLocaleString('tr-TR', { minimumFractionDigits: 1 })}`

function SkippedList({ skipped, testId }: { skipped: readonly SkippedLine[]; testId: string }) {
  if (skipped.length === 0) return null
  return (
    <ul className="mt-2 space-y-1.5 rounded-xl border border-loss-line bg-loss-soft p-3 text-xs" data-testid={testId}>
      {skipped.map((s) => (
        <li key={s.line} className="break-words text-loss-text">
          <span className="font-bold">Satır {s.line}:</span> {s.message}. Bu satır kaydedilmez.
          <span className="mt-0.5 block font-mono break-all text-muted">{s.text}</span>
        </li>
      ))}
    </ul>
  )
}

function MatchSummary({ matches, testId, onPick, csvOptions }: { matches: RowMatch[]; testId: string; onPick?: (team: string, csvTeam: string) => void; csvOptions?: string[] }) {
  const matched = matches.filter((m) => m.csvTeam !== null)
  const groups = UNMATCHED_REASONS.map((reason) => [reason, matches.filter((m) => m.reason === reason)] as const)
  return (
    <div className="mt-3 text-xs" data-testid={testId}>
      <p className="text-sm" data-testid={`${testId}-summary`}>
        {matches.length} satırdan <span className="font-bold">{matched.length}</span> tanesi verideki takımla eşleşti, <span className="font-bold">{matches.length - matched.length}</span> tanesi eşleşmedi.
      </p>
      {matched.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-muted">Eşleşenler ({matched.length})</summary>
          <p className="mt-1 break-words text-muted" data-testid={`${testId}-matched`}>
            {matched.map((m) => (m.team === m.csvTeam ? m.team : `${m.team} → ${m.csvTeam}`)).join(' · ')}
          </p>
        </details>
      )}
      {groups.map(
        ([reason, rows]) =>
          rows.length > 0 && (
            <div key={reason} className="mt-2" data-testid={`${testId}-${reason}`}>
              <p className="font-bold text-warn">
                ! Eşleşmedi, {UNMATCHED_TEXT[reason]} ({rows.length})
              </p>
              <ul className="mt-1 divide-y divide-line">
                {rows.map((m) => (
                  <li key={m.team} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 break-words font-semibold">{m.team}</span>
                    {onPick && csvOptions && (
                      <label className="flex min-w-0 max-w-full items-center gap-1.5 text-muted">
                        <span>Bu takım hangisi?</span>
                        <select className={`${FIELD} max-w-[12rem] py-1 text-xs`} defaultValue="" onChange={(e) => e.target.value && onPick(m.team, e.target.value)} aria-label={`${m.team} hangi takım`} data-testid="teamlists-alias">
                          <option value="">Seçin</option>
                          {csvOptions.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
    </div>
  )
}

export default function TeamListsPanel() {
  const { teamLists, teamListAliases, dataVersion, refresh } = useApp()
  const [teamsByLeague, setTeamsByLeague] = useState<Record<string, string[]>>({})
  const [type, setType] = useState<TeamListType>('cleanSheet')
  const [league, setLeague] = useState<string>(TEAM_LIST_LEAGUES[0])
  const [source, setSource] = useState(DEFAULT_SOURCE)
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<ParsedTeamList | null>(null)
  /** Kaydedilmemiş takma ad seçimleri: listedeki ad -> CSV takımı */
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    void matchesRepo.listTeamsByLeague().then(setTeamsByLeague)
  }, [dataVersion])

  const csvTeams = useMemo(() => teamsByLeague[league] ?? [], [teamsByLeague, league])
  const stored = listFor(teamLists, type, league)
  const history = teamLists.filter((l) => l.type === type && l.league === league).length
  const aliases: TeamAlias[] = useMemo(() => {
    // Takma ad: kaynaktaki yazım -> CSV takımı. Taslaktaki seçim, aynı yazımın kayıtlı takma adının yerini alır.
    const drafted = Object.entries(draft).map(([tableTeam, csvTeam]) => ({ id: teamListAliasId(league, tableTeam), league, csvTeam, tableTeam }))
    return [...teamListAliases.filter((a) => a.league === league && !drafted.some((d) => sameSpelling(d.tableTeam, a.tableTeam))), ...drafted]
  }, [teamListAliases, league, draft])

  const previewMatches = useMemo(() => (preview ? rowMatches({ league, rows: preview.rows }, csvTeams, aliases) : []), [preview, league, csvTeams, aliases])
  const storedMatches = useMemo(() => (stored ? rowMatches(stored, csvTeams, aliases) : []), [stored, csvTeams, aliases])
  const freeCsv = (matches: RowMatch[]) => csvTeams.filter((t) => !matches.some((m) => m.csvTeam === t))

  const reset = () => {
    setPreview(null)
    setDraft({})
    setMessage(null)
  }

  const onSave = async () => {
    if (preview && preview.rows.length > 0) {
      const pastedAt = new Date().toISOString()
      const base = { id: teamListId(type, league, pastedAt), league, source: source.trim() || DEFAULT_SOURCE, pastedAt, skipped: preview.skipped }
      const list: TeamList = isRateType(type) ? { ...base, type, rows: preview.rows as RateRow[] } : { ...base, type: 'shots', rows: preview.rows as ShotsRow[] }
      await teamListsRepo.save(list)
    }
    const drafted = aliases.filter((a) => draft[a.tableTeam] === a.csvTeam)
    if (drafted.length > 0) await teamListsRepo.saveAliases(drafted)
    await refresh()
    setMessage(preview ? `${preview.rows.length} satırlık liste kaydedildi; önceki yapıştırmalar geçmişte duruyor.` : 'Eşleştirmeler kaydedildi.')
    setPreview(null)
    setDraft({})
    setText('')
  }

  const storedAge = stored ? Math.max(0, Math.floor((Date.now() - Date.parse(stored.pastedAt)) / DAY_MS)) : null

  return (
    <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4" data-testid="teamlists-panel">
      <h2 className="font-extrabold tracking-wide">TAKIM LİSTELERİ YAPIŞTIR</h2>
      <p className="mt-1 text-sm text-muted">
        Beş büyük lig için takım tablosunu (ligin tamamı) yapıştırın. Yalnızca admin kartında “Takım notları” olarak, bilgi notu biçiminde
        görünür; analizi, yüzdeyi, yıldızı, sıralamayı, AI prompt’unu, görselleri ve üye sayfasını etkilemez.
      </p>

      <div className="mt-3 grid gap-2 text-sm font-semibold sm:grid-cols-3">
        <label className="flex min-w-0 flex-col gap-1">
          <span>Tür</span>
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as TeamListType)
              reset()
            }}
            className={FIELD}
            data-testid="teamlists-type"
          >
            {TEAM_LIST_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_TEXT[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span>Lig</span>
          <select
            value={league}
            onChange={(e) => {
              setLeague(e.target.value)
              reset()
            }}
            className={FIELD}
            data-testid="teamlists-league"
          >
            {TEAM_LIST_LEAGUES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span>Kaynak adı</span>
          <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={60} className={FIELD} data-testid="teamlists-source" />
        </label>
      </div>

      <p className="mt-2 text-xs text-muted" data-testid="teamlists-stored">
        {stored
          ? `Kayıtlı son liste: ${stored.rows.length} takım, ${tableAgeText(storedAge!)}${storedAge! > TEAM_LIST_STALE_DAYS ? ' (güncel olmayabilir)' : ''} · kaynak: ${stored.source}. Bu tür ve lig için geçmişte ${history} yapıştırma.`
          : 'Bu tür ve lig için kayıtlı liste yok.'}
        {csvTeams.length === 0 && ' Bu ligde henüz maç verisi yok; eşleşme denetlenemez.'}
      </p>

      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setPreview(null)
          setMessage(null)
        }}
        rows={6}
        placeholder="Tabloyu buraya yapıştırın (başlık satırı olabilir)"
        aria-label="Takım listesi metni"
        data-testid="teamlists-text"
        className={`${FIELD} mt-3 block w-full font-mono text-xs leading-relaxed`}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setPreview(parseTeamList(text, type))
            setMessage(null)
          }}
          disabled={text.trim() === ''}
          data-testid="teamlists-preview"
          className={`${BUTTON} border border-brand text-brand hover:bg-navy-600`}
        >
          Önizle
        </button>
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={preview ? preview.rows.length === 0 : Object.keys(draft).length === 0}
          data-testid="teamlists-save"
          className={`${BUTTON} bg-brand text-navy-950 hover:bg-brand-dark`}
        >
          {preview || !stored ? 'Kaydet' : 'Eşleştirmeleri kaydet'}
        </button>
      </div>
      {message && (
        <p className="mt-2 text-sm text-win" role="status" data-testid="teamlists-message">
          {message}
        </p>
      )}

      {preview && (
        <div className="mt-4" data-testid="teamlists-preview-result">
          <p className="text-sm">
            <span className="font-bold">Önizleme (kaydedilmedi):</span>{' '}
            <span data-testid="teamlists-preview-summary">
              {preview.rows.length} satır okundu · {preview.skipped.length} satır atlandı{preview.headerLine !== null && ` · başlık satırı (${preview.headerLine}) geçildi`}
            </span>
          </p>
          <SkippedList skipped={preview.skipped} testId="teamlists-skipped" />
          {preview.rows.length > 0 && (
            <ol className="mt-2 grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2" data-testid="teamlists-rows">
              {(preview.rows as (RateRow | ShotsRow)[]).map((r) => (
                <li key={r.team} className="flex min-w-0 justify-between gap-2 border-b border-line py-1">
                  <span className="min-w-0 truncate font-semibold">{r.team}</span>
                  <span className="shrink-0 tabular-nums text-muted">{rowSummary(r)}</span>
                </li>
              ))}
            </ol>
          )}
          {preview.rows.length > 0 && csvTeams.length > 0 && (
            <MatchSummary matches={previewMatches} testId="teamlists-match" csvOptions={freeCsv(previewMatches)} onPick={(team, csvTeam) => setDraft({ ...draft, [team]: csvTeam })} />
          )}
        </div>
      )}

      {!preview && stored && (
        <div className="mt-4" data-testid="teamlists-saved">
          <h3 className="text-sm font-extrabold tracking-wide">KAYITLI LİSTE</h3>
          <SkippedList skipped={stored.skipped} testId="teamlists-saved-skipped" />
          {csvTeams.length > 0 && (
            <MatchSummary matches={storedMatches} testId="teamlists-saved-match" csvOptions={freeCsv(storedMatches)} onPick={(team, csvTeam) => setDraft({ ...draft, [team]: csvTeam })} />
          )}
        </div>
      )}
    </section>
  )
}
