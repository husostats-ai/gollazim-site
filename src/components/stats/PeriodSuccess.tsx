import { useEffect, useRef, useState } from 'react'
import {
  ALL_MONTHS,
  dailyIsPartial,
  DAY_EXTREMES_MIN_DAYS,
  DAY_EXTREMES_NOTE,
  dayCandidates,
  dayExtremes,
  daysOfMonth,
  extraColumns,
  isTentative,
  monthsWithData,
  resolveMonth,
  stepMonth,
  TENTATIVE_NOTE,
  type PeriodBucket,
  type PeriodTally,
} from '../../utils/periodView'
import { formatDateChip, formatDay, formatMonth, formatRate, formatWeek } from '../../utils/format'
import TrendChart, { type TrendPoint } from './TrendChart'

// "Zaman içinde başarı" kartının içi: admin ve üye sitesi aynı bileşeni kullanır. Yalnızca çizer ve süzer;
// hesap yapmaz, veriyi dışarıdan alır. Seçimler sayfa belleğindedir (üye sitesi tarayıcıya kayıt yazmaz).

export type PeriodView = 'daily' | 'weekly' | 'monthly'

const VIEWS: { id: PeriodView; label: string; column: string }[] = [
  { id: 'daily', label: 'Günlük', column: 'Gün' },
  { id: 'weekly', label: 'Haftalık', column: 'Hafta (Pzt – Paz)' },
  { id: 'monthly', label: 'Aylık', column: 'Ay' },
]

const dayMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const shortMonth = new Intl.DateTimeFormat('tr-TR', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const utc = (date: string) => new Date(`${date}T00:00:00Z`)

const TOGGLE = 'rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors'
const toggleTone = (active: boolean) => (active ? 'bg-brand text-navy-950' : 'text-muted hover:text-white')
const ARROW = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-navy-600 bg-navy-800 text-xl font-bold text-white transition-colors enabled:hover:border-navy-500 disabled:cursor-not-allowed disabled:opacity-40'
const HEAD = 'py-2 pr-3 font-semibold'
const NUM_HEAD = `${HEAD} text-right`
const NUM = 'py-2 pr-3 text-right'

const LowSample = () => (
  <span className="inline-flex items-center rounded-full border border-warn-line bg-warn-soft px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-warn">⚠ az veri</span>
)

function Rate({ tally }: { tally: PeriodTally }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="font-bold whitespace-nowrap">{formatRate(tally.rate)}</span>
      <span className="whitespace-nowrap text-muted">· {tally.decided} liste kaydı</span>
      {tally.decided > 0 && tally.lowSample && <LowSample />}
    </span>
  )
}

function Figure({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0 rounded-xl bg-navy-800 px-2.5 py-2.5 sm:px-3" data-testid="period-figure">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-lg font-extrabold whitespace-nowrap sm:text-xl">{value}</p>
    </div>
  )
}

interface Row extends PeriodBucket {
  label: string
}

function ExtraHeads({ columns }: { columns: { void: boolean; pending: boolean } }) {
  return (
    <>
      {columns.void && <th className={NUM_HEAD}>Değerlendirilemedi</th>}
      {columns.pending && <th className={NUM_HEAD}>Bekliyor</th>}
    </>
  )
}

function ExtraCells({ columns, tally }: { columns: { void: boolean; pending: boolean }; tally: PeriodTally }) {
  return (
    <>
      {columns.void && <td className={`${NUM} text-muted`}>{tally.void}</td>}
      {columns.pending && <td className={`${NUM} text-muted`}>{tally.pending}</td>}
    </>
  )
}

/** Günlük ve haftalık tablo */
function PeriodTable({ firstColumn, rows, testId }: { firstColumn: string; rows: Row[]; testId: string }) {
  const columns = extraColumns(rows)
  return (
    <div className="overflow-x-auto" data-testid={testId}>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className={HEAD}>{firstColumn}</th>
            <th className={HEAD}>Başarı</th>
            <th className={NUM_HEAD}>Tuttu</th>
            <th className={NUM_HEAD}>Tutmadı</th>
            <ExtraHeads columns={columns} />
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ key, label, tally }) => (
            <tr key={key} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 pr-3 font-semibold">
                {label}
              </th>
              <td className="py-2 pr-3">
                <Rate tally={tally} />
              </td>
              <td className={NUM}>{tally.won}</td>
              <td className={NUM}>{tally.lost}</td>
              <ExtraCells columns={columns} tally={tally} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Aylık tablo: ay başına tek satır; satıra basınca o ayın günlük görünümü açılır */
function MonthTable({ rows, onOpen, testPrefix }: { rows: Row[]; onOpen: (month: string) => void; testPrefix: string }) {
  const columns = extraColumns(rows)
  return (
    <div className="overflow-x-auto" data-testid={`${testPrefix}-month-table`}>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className={HEAD}>Ay</th>
            <th className={NUM_HEAD}>Kayıt</th>
            <th className={NUM_HEAD}>Tutan</th>
            <th className={HEAD}>%</th>
            <ExtraHeads columns={columns} />
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ key, label, tally }) => (
            <tr key={key} onClick={() => onOpen(key)} className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-navy-800">
              <th scope="row" className="font-semibold">
                {/* Klavyeyle de açılır: düğmenin tıklaması satıra ulaşır. */}
                <button type="button" className="min-h-11 w-full py-2 pr-3 text-left font-semibold text-brand" data-testid={`${testPrefix}-month-row-${key}`}>
                  {label}
                </button>
              </th>
              <td className={NUM}>{tally.decided}</td>
              <td className={NUM}>{tally.won}</td>
              <td className="py-2 pr-3">
                <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-bold whitespace-nowrap">{formatRate(tally.rate)}</span>
                  {tally.decided > 0 && tally.lowSample && <LowSample />}
                </span>
              </td>
              <ExtraCells columns={columns} tally={tally} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Tentative({ testId }: { testId: string }) {
  return (
    <p className="mt-0.5 text-[11px] text-muted" data-testid={testId}>
      {TENTATIVE_NOTE}
    </p>
  )
}

function DayLine({ title, day, testId }: { title: string; day: PeriodBucket | null; testId: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-navy-800 px-3 py-2.5" data-testid={testId}>
      <p className="text-xs text-muted">{title}</p>
      {day ? (
        <>
          <p className="text-sm font-bold">
            {formatDay(day.key)} · {formatRate(day.tally.rate)} · {day.tally.decided} liste kaydı
          </p>
          {isTentative(day.tally) && <Tentative testId={`${testId}-tentative`} />}
        </>
      ) : (
        <p className="mt-0.5 text-sm font-bold text-muted" data-testid={`${testId}-none`}>
          yeterli günlük veri yok
        </p>
      )}
      <p className="mt-0.5 text-[11px] text-muted" data-testid={`${testId}-note`}>
        {DAY_EXTREMES_NOTE}
      </p>
    </div>
  )
}

function MonthSummary({ title, summary, days, testPrefix }: { title: string; summary: PeriodTally; days: PeriodBucket[]; testPrefix: string }) {
  // Karşılaştırma için en az iki aday gün gerekir; seçim kuralı dayExtremes'te değişmeden kalır.
  const extremes = dayCandidates(days).length >= DAY_EXTREMES_MIN_DAYS ? dayExtremes(days) : null
  return (
    <div className="mb-4" data-testid={`${testPrefix}-month-summary`}>
      <h3 className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
        <span>{title}</span>
        {summary.decided > 0 && summary.lowSample && <LowSample />}
      </h3>
      {isTentative(summary) && <Tentative testId={`${testPrefix}-summary-tentative`} />}
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Figure label="Kayıt" value={summary.decided} />
        <Figure label="Tutan" value={summary.won} />
        <Figure label="%" value={formatRate(summary.rate)} />
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <DayLine title="En iyi gün" day={extremes?.best ?? null} testId={`${testPrefix}-best-day`} />
        <DayLine title="En kötü gün" day={extremes?.worst ?? null} testId={`${testPrefix}-worst-day`} />
      </div>
      {dailyIsPartial(days, summary) && (
        <p className="mt-2 text-xs text-warn" data-testid={`${testPrefix}-partial-note`}>
          Bu dönemin günlük dökümü yalnızca son günleri kapsıyor; üstteki toplam dönemin tamamını sayar.
        </p>
      )}
    </div>
  )
}

export interface PeriodSuccessProps {
  daily: readonly PeriodBucket[]
  weekly: readonly PeriodBucket[]
  monthly: readonly PeriodBucket[]
  /** "Tümü" seçiliyken özetin toplamı */
  overall: PeriodTally
  /** Yalnızca admin: bugünün satırı "(bugün)" etiketi alır */
  today?: string
  initialView?: PeriodView
  initialMonth?: string
  /** Sınama öğeleri için önek: üyede "member", admin'de "admin" */
  testPrefix: string
}

export default function PeriodSuccess({ daily, weekly, monthly, overall, today, initialView = 'daily', initialMonth, testPrefix }: PeriodSuccessProps) {
  const [view, setView] = useState<PeriodView>(initialView)
  /** null: kullanıcı seçim yapmadı, verisi olan en son ay gösterilir (yeni ay gelince o da kayar) */
  const [selection, setSelection] = useState<string | null>(initialMonth ?? null)
  const select = useRef<HTMLSelectElement>(null)
  const focusSelect = useRef(false)

  const months = monthsWithData(monthly)
  const month = resolveMonth(selection, months)
  const days = daysOfMonth(daily, month)
  const summary = month === ALL_MONTHS ? overall : (monthly.find((b) => b.key === month)?.tally ?? overall)
  const older = stepMonth(months, month, 'older')
  const newer = stepMonth(months, month, 'newer')

  // Aylık satırdan gelince odak yeni görünümün ay seçicisine geçer (klavye ve ekran okuyucu için).
  useEffect(() => {
    if (focusSelect.current && view === 'daily') select.current?.focus()
    focusSelect.current = false
  }, [view])

  const openMonth = (key: string) => {
    focusSelect.current = true
    setSelection(key)
    setView('daily')
  }

  const labelOf: Record<PeriodView, (key: string) => { label: string; shortLabel: string }> = {
    daily: (key) => ({
      label: `${formatDay(key)}${key === today ? ' (bugün)' : ''}`,
      shortLabel: key === today ? formatDateChip(key, today) : dayMonth.format(utc(key)),
    }),
    weekly: (key) => ({ label: formatWeek(key), shortLabel: dayMonth.format(utc(key)) }),
    monthly: (key) => ({ label: formatMonth(key), shortLabel: shortMonth.format(utc(`${key}-01`)) }),
  }
  const source = view === 'daily' ? days : view === 'weekly' ? weekly : monthly
  const points: TrendPoint[] = source.map((b) => ({ ...b, ...labelOf[view](b.key) }))
  const rows = [...points].reverse()
  const column = VIEWS.find((v) => v.id === view)!.column

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-0.5" role="group" aria-label="Dönem">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)} data-testid={`${testPrefix}-period-${v.id}`} className={`${TOGGLE} ${toggleTone(view === v.id)}`}>
              {v.label}
            </button>
          ))}
        </div>
        {view === 'daily' && (
          <div className="flex w-full max-w-xs min-w-0 items-center gap-1.5 sm:w-auto" role="group" aria-label="Ay seçimi" data-testid={`${testPrefix}-month-picker`}>
            <button type="button" aria-label="Önceki ay" disabled={older === null} onClick={() => setSelection(older)} data-testid={`${testPrefix}-month-older`} className={ARROW}>
              ‹
            </button>
            <select
              ref={select}
              aria-label="Ay"
              value={month}
              onChange={(e) => setSelection(e.target.value)}
              data-testid={`${testPrefix}-month-select`}
              className="h-11 min-w-0 flex-1 rounded-xl border border-navy-600 bg-navy-800 px-2 text-center text-sm font-bold text-white sm:w-40 sm:flex-none"
            >
              {months.map((key) => (
                <option key={key} value={key}>
                  {formatMonth(key)}
                </option>
              ))}
              <option value={ALL_MONTHS}>Tümü</option>
            </select>
            <button type="button" aria-label="Sonraki ay" disabled={newer === null} onClick={() => setSelection(newer)} data-testid={`${testPrefix}-month-newer`} className={ARROW}>
              ›
            </button>
          </div>
        )}
      </div>

      {view === 'daily' && <MonthSummary title={month === ALL_MONTHS ? 'Tüm dönem özeti' : `${formatMonth(month)} özeti`} summary={summary} days={days} testPrefix={testPrefix} />}

      <TrendChart key={`${view}-${view === 'daily' ? month : ''}`} points={points} />

      <div className="mt-4">
        {view === 'monthly' ? (
          <MonthTable rows={rows} onOpen={openMonth} testPrefix={testPrefix} />
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted" data-testid={`${testPrefix}-no-days`}>
            Bu dönem için günlük döküm yok.
          </p>
        ) : (
          <PeriodTable firstColumn={column} rows={rows} testId={`${testPrefix}-period-table`} />
        )}
      </div>
    </>
  )
}
