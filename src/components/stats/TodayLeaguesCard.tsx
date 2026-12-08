import { useMemo, useState } from 'react'
import {
  buildTodayLeagues,
  cellText,
  MAIN_SECTION_TITLE,
  NO_OTHER_RECORD_TEXT,
  OTHER_SECTION_TITLE,
  TODAY_LEAGUE_CATEGORIES,
  todayLeaguesText,
} from '../../services/stats/todayLeagues'
import type { Match, Pick } from '../../types'
import { copyText } from '../../utils/clipboard'
import { formatPlainDate } from '../../utils/format'

/**
 * "Bugünün ligleri" (yalnızca admin İstatistik sayfası): bugün listelenen maçların ligleri ve her ligde
 * ana 3 kategorinin bütün zamanlardaki sonuçlanmış liste kayıtları. "Az veri" rozeti yoktur; yalnız sayı yazılır.
 */
export default function TodayLeaguesCard({
  today,
  listedToday,
  picks,
  matches,
}: {
  today: string
  /** Bugün listeye giren maçlar; okunana dek null */
  listedToday: Match[] | null
  picks: Pick[]
  /** Liste kayıtlarının maç kayıtları (lig adı buradan okunur) */
  matches: Match[]
}) {
  const rows = useMemo(() => (listedToday ? buildTodayLeagues(listedToday, picks, matches) : []), [listedToday, picks, matches])
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)

  const copy = async () => {
    const ok = await copyText(todayLeaguesText(rows))
    setCopied(ok ? 'ok' : 'fail')
    window.setTimeout(() => setCopied(null), 2000)
  }

  return (
    <section className="mb-4 rounded-2xl border border-line bg-navy-700 p-4" data-testid="today-leagues">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-extrabold tracking-wide">BUGÜNÜN LİGLERİ</h2>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={() => void copy()}
            data-testid="today-leagues-copy"
            className="rounded-lg border border-navy-500 bg-navy-800 px-3 py-1.5 text-xs font-bold text-brand hover:text-white"
          >
            {copied === 'ok' ? 'Kopyalandı' : copied === 'fail' ? 'Kopyalanamadı' : 'Telegram metnini kopyala'}
          </button>
        )}
      </div>
      <p className="mt-1 text-[11px] text-muted">
        {formatPlainDate(today)} listesindeki maçların ligleri · ana kategoriler ({TODAY_LEAGUE_CATEGORIES.map((c) => c.label).join(', ')}) ve diğer
        kategoriler (2Y 0.5 ÜST, KART, KORNER, BOL GOL, TARAF & GOL, 2.5 ÜST & KG VAR; her baraj ayrı satır) · bütün zamanların sonuçlanmış liste
        kayıtları (sonucu girilmemiş kayıtlar sayılmaz)
      </p>

      {listedToday === null ? null : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted" data-testid="today-leagues-empty">
          Bugün için listelenen maç yok.
        </p>
      ) : (
        <>
          <div className="mt-3" data-testid="today-leagues-main">
            <p className="mb-2 text-xs font-extrabold tracking-wide text-muted">{MAIN_SECTION_TITLE}</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm" data-testid="today-leagues-table">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="pb-1.5 pr-3 text-left font-semibold">Lig</th>
                    {TODAY_LEAGUE_CATEGORIES.map((c) => (
                      <th key={c.id} className="pb-1.5 pr-3 text-right font-semibold last:pr-0">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {rows.map((row) => (
                    <tr key={row.name} className="border-b border-line align-top last:border-0">
                      <td className="py-1.5 pr-3">
                        <span className="font-semibold">{row.name}</span>
                        <span className="block text-[11px] text-muted">bugün {row.todayMatches} maç</span>
                      </td>
                      {TODAY_LEAGUE_CATEGORIES.map((c) => {
                        const cell = row.cells[c.id]
                        return (
                          <td key={c.id} className={`py-1.5 pr-3 text-right text-xs last:pr-0 ${cell.decided === 0 ? 'text-muted' : ''}`}>
                            {cellText(cell)}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-navy-500 bg-navy-800 p-3" data-testid="today-leagues-other">
            <p className="text-xs font-extrabold tracking-wide text-muted">{OTHER_SECTION_TITLE}</p>
            <p className="mt-0.5 text-[11px] text-muted">Yalnız kaydı olan baraj / alt tür satırları yazılır.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {rows.map((row) => (
                <div key={row.name} className="min-w-0 border-l-2 border-navy-500 pl-2.5" data-testid="today-leagues-other-league">
                  <p className="text-sm font-semibold">{row.name}</p>
                  {row.others.length === 0 ? (
                    <p className="text-xs text-muted">{NO_OTHER_RECORD_TEXT}</p>
                  ) : (
                    <ul className="mt-0.5 space-y-0.5 text-xs tabular-nums">
                      {row.others.map((line) => (
                        <li key={line.id} className="flex flex-wrap justify-between gap-x-3">
                          <span className="text-muted">{line.label}</span>
                          <span>{cellText(line.cell)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
