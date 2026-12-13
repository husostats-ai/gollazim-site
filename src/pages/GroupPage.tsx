import CategoryList from '../components/CategoryList'
import DayToolbar from '../components/DayToolbar'
import NoData from '../components/NoData'
import PageTitle from '../components/PageTitle'
import AdminRealizedLine from '../components/AdminRealizedLine'
import { categoriesInGroup, type GroupDef } from '../config/categories'
import { useApp } from '../state/AppContext'
import { useRealizedRates } from '../state/useRealizedRates'

export default function GroupPage({ group }: { group: GroupDef }) {
  const { analysis, dates, loading } = useApp()
  const realized = useRealizedRates()
  return (
    <>
      <PageTitle title={group.label} />
      {loading ? null : dates.length === 0 ? (
        <NoData />
      ) : (
        <>
          <DayToolbar />
          <div className="space-y-8">
            {categoriesInGroup(group.id).map((c) => (
              <section key={c.id}>
                <h2 className="text-lg font-extrabold tracking-wide text-brand">{c.label} TARAMASI</h2>
                <div className="mb-2">
                  <AdminRealizedLine rates={realized} categoryId={c.id} className="text-sm" />
                </div>
                <CategoryList analysis={analysis[c.id]} />
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}
