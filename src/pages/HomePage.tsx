import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { EmptyAnalysis } from '../components/AnalysisNotice'
import BackupReminder from '../components/BackupReminder'
import DailyChecklist from '../components/DailyChecklist'
import DayToolbar from '../components/DayToolbar'
import EmptyState from '../components/EmptyState'
import MemberKeyReminder from '../components/member/MemberKeyReminder'
import NoData from '../components/NoData'
import PageTitle from '../components/PageTitle'
import PredictionRow from '../components/PredictionRow'
import StatLinesPanel from '../components/StatLinesPanel'
import AdminRealizedLine from '../components/AdminRealizedLine'
import { categoriesInGroup, GROUPS, HOME_PREVIEW_COUNT, standaloneCategories } from '../config/categories'
import { comparePredictions } from '../services/analysis/engine'
import { useApp } from '../state/AppContext'
import { useDailyStatus } from '../state/useDailyStatus'
import { useRealizedRates } from '../state/useRealizedRates'

function Section({ title, to, below, children }: { title: string; to: string; below?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-navy-700 p-4">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="font-extrabold tracking-wide">{title}</h2>
        <Link to={to} className="shrink-0 text-xs font-bold text-brand hover:underline">
          TÜMÜNÜ GÖR
        </Link>
      </div>
      {below}
      {children}
    </section>
  )
}

export default function HomePage() {
  const { analysis, matches, dates, sortMode, loading } = useApp()
  const daily = useDailyStatus()
  const realized = useRealizedRates()

  return (
    <>
      <PageTitle title="GÜNÜN ANALİZLERİ" />
      {!loading && (
        <>
          <DailyChecklist status={daily} />
          <BackupReminder status={daily} />
          <MemberKeyReminder />
        </>
      )}
      {loading ? null : dates.length === 0 ? (
        <NoData />
      ) : (
        <>
          <DayToolbar />
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            {standaloneCategories().map((c) => {
              const a = analysis[c.id]
              return (
                <Section key={c.id} title={c.label} to={`/kategori/${c.slug}`} below={<AdminRealizedLine rates={realized} categoryId={c.id} className="mb-1 text-xs" />}>
                  {a.predictions.length === 0 ? (
                    <div className="mt-2">
                      <EmptyAnalysis analysis={a} total={matches.length} />
                    </div>
                  ) : (
                    <ul className="divide-y divide-line">
                      {a.predictions.slice(0, HOME_PREVIEW_COUNT).map((p) => (
                        <PredictionRow key={p.match.id} prediction={p} sortMode={sortMode} />
                      ))}
                    </ul>
                  )}
                </Section>
              )
            })}
            {GROUPS.map((g) => {
              // Grubun alt kategorilerindeki önerilerin en güçlüleri, tek listede.
              const top = categoriesInGroup(g.id)
                .flatMap((c) => analysis[c.id].predictions)
                .sort(comparePredictions(sortMode))
                .slice(0, HOME_PREVIEW_COUNT)
              return (
                <Section key={g.id} title={g.label} to={`/${g.slug}`}>
                  {top.length === 0 ? (
                    <div className="mt-2">
                      <EmptyState>
                        {matches.length === 0 ? 'Bu tarih için maç verisi yok.' : 'Eşiği geçen maç yok.'}
                      </EmptyState>
                    </div>
                  ) : (
                    <ul className="divide-y divide-line">
                      {top.map((p) => (
                        <PredictionRow
                          key={`${p.categoryId}:${p.match.id}`}
                          prediction={p}
                          sortMode={sortMode}
                          showCategory
                        />
                      ))}
                    </ul>
                  )}
                </Section>
              )
            })}
          </div>
          <StatLinesPanel />
        </>
      )}
    </>
  )
}
