import DatePicker from '../components/DatePicker'
import NoData from '../components/NoData'
import PageTitle from '../components/PageTitle'
import StatLinesPanel from '../components/StatLinesPanel'
import { STAT_LINES_NAV } from '../config/navigation'
import { useApp } from '../state/AppContext'

/** ÖNE ÇIKAN VERİLER sekmesi. Sıralama anahtarı yoktur: satırlar her zaman maç saatine göredir. */
export default function StatLinesPage() {
  const { dates, loading } = useApp()
  return (
    <>
      <PageTitle title={STAT_LINES_NAV.label} />
      {loading ? null : dates.length === 0 ? (
        <NoData />
      ) : (
        <>
          <div className="mb-5">
            <DatePicker />
          </div>
          <StatLinesPanel />
        </>
      )}
    </>
  )
}
