import { monthKey } from '../services/stats/periods'
import { asUtc, formatDay, formatMonth } from './format'

// İstatistik sayfasının ay seçicisi (yalnızca admin). Bir önerinin ayı, maç gününden (Pick.date) gelir:
// bu gün CSV okunurken Europe/Istanbul takvim gününe çevrilmiştir ve "Günlük sonuçlar" da aynı alanı kullanır.
// Burada yeniden saat dilimi çevrimi yapılmaz; ay = günün ilk 7 karakteri (periods.monthKey).

/** Adresteki parametre: #/istatistik?ay=2026-11 */
export const MONTH_PARAM = 'ay'

/** YYYY-MM biçiminde geçerli bir ay mı */
export const isMonthKey = (value: string | null | undefined): value is string => !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

/** Verisi olan aylar, eskiden yeniye. Liste veriden türer: yeni ayın ilk önerisi girilince kendiliğinden çıkar. */
export const monthsOf = (dates: readonly string[]): string[] => [...new Set(dates.map(monthKey))].sort()

/** Adresteki seçim; geçersizse ya da o ayda veri yoksa null ("Tümü") */
export const resolveStatsMonth = (param: string | null, months: readonly string[]): string | null => (isMonthKey(param) && months.includes(param) ? param : null)

/** Ayın ilk ve son günü (dahil) */
export function monthBounds(month: string): { from: string; to: string } {
  const first = asUtc(`${month}-01`)
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0))
  return { from: `${month}-01`, to: last.toISOString().slice(0, 10) }
}

export const inMonth = (date: string, month: string | null): boolean => month === null || monthKey(date) === month

/** Ay seçiliyse yalnızca o ayın kayıtları; "Tümü"de AYNI dizi (hesaplar birebir eskisi gibi kalır) */
export const filterMonth = <T,>(items: T[], month: string | null, dateOf: (item: T) => string): T[] =>
  month === null ? items : items.filter((item) => inMonth(dateOf(item), month))

const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
/** Ay adının "-den/-dan/-ten/-tan" eki */
const FROM_SUFFIX = ["'tan", "'tan", "'tan", "'dan", "'tan", "'dan", "'dan", "'tan", "'den", "'den", "'dan", "'tan"]

/** "5 Ekim'den itibaren" */
export const sinceText = (date: string): string => {
  const d = asUtc(date)
  const m = d.getUTCMonth()
  return `${d.getUTCDate()} ${MONTH_NAMES[m]}${FROM_SUFFIX[m]} itibaren`
}

export const MONTH_RUNNING_NOTE = 'Ay devam ediyor'

/**
 * Seçili ayın notları: verinin başladığı ilk ay ayın 1'inden sonra başlıyorsa "5 Ekim'den itibaren",
 * bugün o aydaysa "Ay devam ediyor".
 * @param firstDate tüm verinin (kapsamdan bağımsız) ilk günü
 */
export function monthNotes(month: string, firstDate: string | null, today: string): string[] {
  const notes: string[] = []
  if (firstDate && monthKey(firstDate) === month && firstDate !== `${month}-01`) notes.push(sinceText(firstDate))
  if (monthKey(today) === month) notes.push(MONTH_RUNNING_NOTE)
  return notes
}

/** "Kasım 2026" */
export const monthLabel = (month: string): string => formatMonth(month)

/** "Veri olan günler: 5 (1 Kas 2026 – 5 Kas 2026)"; gün yoksa "Veri olan günler: 0" */
export function dataDaysText(dates: readonly string[]): string {
  const days = [...new Set(dates)].sort()
  if (days.length === 0) return 'Veri olan günler: 0'
  return `Veri olan günler: ${days.length} (${formatDay(days[0])} – ${formatDay(days[days.length - 1])})`
}
