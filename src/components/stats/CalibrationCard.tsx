import {
  CALIBRATION_COLUMNS,
  CALIBRATION_LEGEND,
  type CalibrationRow,
  type CalibrationStats,
  type CalibrationTable,
} from '../../services/stats/calibration'
import { formatDay, formatPoints, formatRate } from '../../utils/format'
import LowSampleBadge from './LowSampleBadge'

const th = 'py-2 pr-3 font-semibold'

function Row({ row, tableKey }: { row: CalibrationRow; tableKey: string }) {
  const total = row.key === 'total'
  // n < 20: satır silik, yanında "az veri"; güven aralığı yine yazılır
  const tone = row.lowSample ? 'text-muted' : ''
  return (
    <tr
      className={`border-b border-line align-top last:border-0 ${total ? 'font-bold' : ''} ${tone}`}
      data-testid={`calibration-${tableKey}-${row.key}`}
      data-low-sample={row.lowSample || undefined}
    >
      <th scope="row" className={th}>
        <span className="flex flex-wrap items-center gap-1.5">
          {row.label}
          {row.lowSample && <LowSampleBadge />}
        </span>
      </th>
      <td className="py-2 pr-3 text-right">{row.n}</td>
      <td className="py-2 pr-3 text-right">{row.won}</td>
      <td className="py-2 pr-3 text-right">{formatRate(row.rate)}</td>
      <td className="py-2 pr-3 text-right whitespace-nowrap">
        {formatRate(row.interval.low)} – {formatRate(row.interval.high)}
      </td>
      <td className="py-2 pr-3 text-right">{formatRate(row.meanReady)}</td>
      <td className="py-2 pr-3 text-right">{formatPoints(row.gap)}</td>
    </tr>
  )
}

function Table({ table }: { table: CalibrationTable }) {
  return (
    <div data-testid={`calibration-table-${table.key}`}>
      <h3 className="text-sm font-extrabold tracking-wide text-brand">{table.label}</h3>
      {table.total === null ? (
        <p className="mt-1 text-sm text-muted">Sonuçlanmış kayıt yok.</p>
      ) : (
        <div className="mt-1 overflow-x-auto">
          {/* Sabit sütun genişliği: beş tablonun sütunları alt alta hizalı durur */}
          <table className="w-full min-w-[820px] table-fixed text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                {CALIBRATION_COLUMNS.map((label, i) => (
                  <th key={label} className={`${th} ${i === 0 ? 'w-32' : 'text-right'}`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...table.rows, table.total].map((row) => (
                <Row key={row.key} row={row} tableKey={table.key} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** Hazır % bantlarına göre gerçekleşme: "Tümü" ve dört kategori; yalnızca rakam gösterir */
export default function CalibrationCard({ stats }: { stats: CalibrationStats | null }) {
  if (stats === null) return <p className="text-sm text-muted">Bu kategorilerde sonuçlanmış kayıt yok.</p>
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted" data-testid="calibration-scope">
        {formatDay(stats.start)} – {formatDay(stats.end)} · <span className="font-bold text-white">{stats.total}</span> sonuçlanmış kayıt
      </p>
      {stats.tables.map((table) => (
        <Table key={table.key} table={table} />
      ))}
      <p className="text-xs text-muted">{CALIBRATION_LEGEND}</p>
    </div>
  )
}
