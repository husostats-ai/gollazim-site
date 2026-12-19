import { useEffect, useMemo, useState } from 'react'
import { matchesRepo, resultsRepo } from '../../services/data'
import {
  ALERT_PERIOD_LABELS,
  ALERT_STAT_CATEGORIES,
  ALERT_STATS_FOOTNOTE,
  buildAlertStats,
  LEAGUE_MIN_N,
  oldRuleText,
  type AlertBucket,
  type AlertPeriod,
} from '../../services/widgetAlert/stats'
import type { Match, MatchResult } from '../../types'
import { formatRate } from '../../utils/format'

// Yalnızca admin İstatistik sayfası: telefon widget'ı uyarılarının gerçek sonuçları (Match.uyariAtFreeze).
// Sınıflar TodayLeaguesCard ve StatsPage'dekilerle birebir aynıdır (üye derlemesinin CSS'i değişmesin).

const PERIODS: AlertPeriod[] = ['7', '30', 'all']

const extra = (b: AlertBucket): string =>
  [b.pending > 0 ? `${b.pending} bekliyor` : '', b.excluded > 0 ? `${b.excluded} değerlendirilemedi` : ''].filter(Boolean).join(' · ')

function BucketRow({ label, bucket, testId }: { label: string; bucket: AlertBucket; testId: string }) {
  return (
    <tr className="border-b border-line align-top last:border-0" data-testid={testId}>
      <td className="py-1.5 pr-3">
        <span className="font-semibold">{label}</span>
        {extra(bucket) && <span className="block text-[11px] text-muted">{extra(bucket)}</span>}
      </td>
      <td className="py-1.5 pr-3 text-right text-xs last:pr-0">{bucket.n}</td>
      <td className="py-1.5 pr-3 text-right text-xs last:pr-0">{bucket.won}</td>
      <td className={`py-1.5 pr-3 text-right text-xs last:pr-0 ${bucket.n === 0 ? 'text-muted' : ''}`}>{formatRate(bucket.rate)}</td>
    </tr>
  )
}

const HEAD = (
  <thead className="text-xs text-muted">
    <tr className="border-b border-line">
      <th className="pb-1.5 pr-3 text-left font-semibold">Uyarı</th>
      <th className="pb-1.5 pr-3 text-right font-semibold last:pr-0">n</th>
      <th className="pb-1.5 pr-3 text-right font-semibold last:pr-0">Gerçekleşti</th>
      <th className="pb-1.5 pr-3 text-right font-semibold last:pr-0">%</th>
    </tr>
  </thead>
)

export default function AlertStatsCard({ today }: { today: string }) {
  const [data, setData] = useState<{ matches: Match[]; results: MatchResult[] } | null>(null)
  const [period, setPeriod] = useState<AlertPeriod>('30')

  useEffect(() => {
    let alive = true
    void (async () => {
      const matches = await matchesRepo.listUyariFrozen()
      const results = await resultsRepo.listByMatchIds(matches.map((m) => m.id))
      if (alive) setData({ matches, results })
    })()
    return () => {
      alive = false
    }
  }, [])

  const stats = useMemo(() => (data ? buildAlertStats(data.matches, data.results, period, today) : null), [data, period, today])

  return (
    <section className="mb-4 rounded-2xl border border-line bg-navy-700 p-4" data-testid="alert-stats">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-extrabold tracking-wide">UYARI İSTATİSTİKLERİ</h2>
        <div className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-0.5" role="group" aria-label="Dönem">
          {PERIODS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={period === id}
              onClick={() => setPeriod(id)}
              data-testid={`alert-stats-period-${id}`}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors ${
                period === id ? 'bg-brand text-navy-950' : 'text-muted hover:text-white'
              }`}
            >
              {ALERT_PERIOD_LABELS[id]}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-[11px] text-muted">
        Telefon widget&apos;ı uyarısı verilen maçların gerçek sonucu (uyarı dosyası indirildiği anda dondurulan bilgi). Sonucu girilmemiş maçlar
        &quot;bekliyor&quot; olarak ayrı yazılır; ertelenen / iptal edilen ve değerlendirilemeyen maçlar sayılmaz.
      </p>

      {stats === null ? null : stats.matches === 0 ? (
        <p className="mt-3 text-sm text-muted" data-testid="alert-stats-empty">
          Bu dönemde uyarı kaydı yok.
        </p>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm" data-testid="alert-stats-table">
              {HEAD}
              <tbody className="tabular-nums">
                <BucketRow label="İY listesi (İY 0.5 ÜST)" bucket={stats.iy} testId="alert-stats-iy" />
                {ALERT_STAT_CATEGORIES.map((c) => (
                  <BucketRow key={c.id} label={`Lig oranı · ${c.label}`} bucket={stats.byCategory[c.id]} testId={`alert-stats-${c.id}`} />
                ))}
              </tbody>
            </table>
          </div>
          {oldRuleText(stats.oldRule) && (
            <p className="mt-1 text-[11px] text-muted" data-testid="alert-stats-old-rule">
              {oldRuleText(stats.oldRule)}
            </p>
          )}

          <p className="mt-3 text-sm" data-testid="alert-stats-compare">
            <span className="font-semibold">Kıyas (lig oranı uyarıları): </span>
            {stats.compare.n === 0
              ? 'henüz sonuçlanmış uyarı yok'
              : `uyarı anında ${formatRate(stats.compare.atAlert)} → gerçekleşen ${formatRate(stats.compare.realized)} (n=${stats.compare.n})`}
          </p>

          <div className="mt-6 rounded-xl border border-navy-500 bg-navy-800 p-3" data-testid="alert-stats-leagues">
            <p className="text-xs font-extrabold tracking-wide text-muted">LİG BAZINDA (lig oranı uyarıları, n ≥ {LEAGUE_MIN_N})</p>
            {stats.leagues.length === 0 ? (
              <p className="mt-0.5 text-[11px] text-muted">Henüz {LEAGUE_MIN_N} ve üzeri sonuçlanmış uyarısı olan lig yok.</p>
            ) : (
              <ul className="mt-0.5 space-y-0.5 text-xs tabular-nums">
                {stats.leagues.map((l) => (
                  <li key={l.name} className="flex flex-wrap justify-between gap-x-3" data-testid="alert-stats-league">
                    <span className="text-muted">{l.name}</span>
                    <span>
                      n={l.n} · Gerçekleşti {l.won} · {formatRate(l.rate)} (uyarı anında {formatRate(l.atAlert)})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      <p className="mt-1 text-[11px] text-muted" data-testid="alert-stats-footnote">
        {ALERT_STATS_FOOTNOTE}
      </p>
    </section>
  )
}
