import { Fragment, useMemo, useState } from 'react'
import { MODEL_SCORE_TEXT, SCORE_RULE_NOTE } from '../../services/stats/scoreStats'
import {
  buildScoreComparison,
  DEFAULT_SCORE_PERIOD,
  matchesInScorePeriod,
  SCORE_MIN_SAMPLE,
  SCORE_PERIODS,
  type ScoreCompareRow,
  type ScoreMeasure,
  type ScorePeriod,
} from '../../services/stats/scoreReferences'
import { inScope, scopeBounds, scopeLabelOf, type SummaryScope } from '../../services/stats/statsSummary'
import { useApp } from '../../state/AppContext'
import type { AiVerdict, Match, MatchResult, Upload } from '../../types'
import { formatNumber, formatRate } from '../../utils/format'

/** Oran ve Wilson %95 aralığı; n < SCORE_MIN_SAMPLE ise "az veri" */
function MeasureCell({ measure }: { measure: ScoreMeasure | null }) {
  if (!measure || measure.n === 0) return <td className="py-2 pr-3 text-right">—</td>
  if (measure.lowData) return <td className="py-2 pr-3 text-right text-muted">az veri</td>
  return (
    <td className="py-2 pr-3 text-right">
      {formatRate(measure.rate)}
      {measure.interval && (
        <span className="block text-[11px] whitespace-nowrap text-muted">
          {formatRate(measure.interval.low)} – {formatRate(measure.interval.high)}
        </span>
      )}
    </td>
  )
}

function Row({ row, sub = false }: { row: ScoreCompareRow; sub?: boolean }) {
  return (
    <tr className={`border-b border-line last:border-0 ${sub ? 'text-muted' : ''}`} data-row={sub ? `${row.id}-same` : row.id}>
      <th scope="row" className={`py-2 pr-3 ${sub ? 'pl-4 font-normal' : 'font-semibold'}`}>
        {sub ? `↳ ${row.label}` : row.label}
      </th>
      <MeasureCell measure={row.exact} />
      <MeasureCell measure={row.outcome} />
      <td className="py-2 pr-3 text-right">{row.totalGoalsError === null ? '—' : formatNumber(row.totalGoalsError)}</td>
      <td className="py-2">
        <span className="whitespace-nowrap">{row.n} maç</span>
        {row.noOdds !== undefined && <span className="block text-[11px] whitespace-nowrap text-muted">oranı olmayan: {row.noOdds}</span>}
        {row.oddsNotPreMatch ? (
          <span className="block text-[11px] whitespace-nowrap text-muted">oranı maç öncesine ait değil/doğrulanamayan: {row.oddsNotPreMatch}</span>
        ) : null}
      </td>
    </tr>
  )
}

/**
 * Skor tahminleri deneyi: yalnızca rakamlar; yorum içermez.
 * month: sayfanın ay seçicisi; verilirse kart o ayı kapsar ve kendi dönem düğmeleri gizlenir.
 */
export default function ScoreStatsCard({
  matches,
  results,
  verdicts,
  uploads,
  month = null,
}: {
  matches: Match[]
  results: MatchResult[]
  verdicts: AiVerdict[]
  uploads: Upload[]
  month?: string | null
}) {
  const { today } = useApp()
  const [period, setPeriod] = useState<ScorePeriod>(DEFAULT_SCORE_PERIOD)
  const monthScope: SummaryScope | null = month !== null ? { kind: 'month', month } : null
  const stats = useMemo(() => {
    const scoped =
      month !== null ? matches.filter((m) => inScope(m.date, scopeBounds({ kind: 'month', month }, today))) : matchesInScorePeriod(matches, period, today)
    return buildScoreComparison({ matches: scoped, results, verdicts, uploads })
  }, [month, period, today, matches, results, verdicts, uploads])

  return (
    <div className="min-w-0" data-testid="score-stats">
      {monthScope ? (
        <p className="mb-3 text-xs font-semibold text-muted" data-testid="score-month-scope">
          Kapsam: {scopeLabelOf(monthScope)}
        </p>
      ) : (
        <div className="mb-3 inline-flex max-w-full flex-wrap rounded-xl border border-navy-600 bg-navy-800 p-0.5" role="group" aria-label="Dönem">
          {SCORE_PERIODS.map((option) => (
            <button
              key={option.kind}
              type="button"
              aria-pressed={period === option.kind}
              onClick={() => setPeriod(option.kind)}
              data-testid={`score-scope-${option.kind}`}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors ${
                period === option.kind ? 'bg-brand text-navy-950' : 'text-muted hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm" data-testid="score-stats-table">
          <thead className="text-xs text-muted">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-semibold">Kaynak</th>
              <th className="py-2 pr-3 text-right font-semibold">Tam skor</th>
              <th className="py-2 pr-3 text-right font-semibold">Sonuç (1/X/2)</th>
              <th className="py-2 pr-3 text-right font-semibold">Toplam gol ort. hata</th>
              <th className="py-2 font-semibold">n</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {stats.sources.map(({ source, same }) => (
              <Fragment key={source.id}>
                <Row row={source} />
                <Row row={same.ref21} sub />
                <Row row={same.ref11} sub />
                <Row row={same.market} sub />
              </Fragment>
            ))}
            {stats.references.map((row) => (
              <Row key={row.id} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted" data-testid="score-stats-note">
        Kapsamda skoru girilmiş {stats.scored} maç. Yalnızca skoru girilmiş ve o kaynağın tahmini olan maçlar sayılır. Model:{' '}
        {MODEL_SCORE_TEXT}. "Aynı maçlarda" satırları referansı yalnızca üstteki kaynağın ölçüldüğü maçlarda gösterir; alttaki genel
        referanslar skoru girilmiş tüm maçlarda ölçülür. Piyasa favorisi: maç kaydındaki 1X2 oranlarından marjı arındırılmış en olası sonuç
        (eşitlikte ev &gt; beraberlik &gt; deplasman); yalnızca sonuç ölçülür. Oranı olmayan maçlar ve oranı maç başladıktan sonra yüklenen ya
        da yükleme zamanı doğrulanamayan maçlar dışarıda kalır. Yüzdenin altındaki aralık Wilson %95; {SCORE_MIN_SAMPLE} maçtan az ise "az veri".
        {stats.late > 0 && ` ${stats.late} yapay zekâ tahmini maç başladıktan sonra kaydedildiği için sayılmadı.`}
      </p>
      <p className="mt-1 text-[11px] text-muted" data-testid="score-rule-note">
        {SCORE_RULE_NOTE}
      </p>
    </div>
  )
}
