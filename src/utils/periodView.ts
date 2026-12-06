// "Zaman içinde başarı" kartının görünüm mantığı (admin ve üye ortak). Saf fonksiyonlardır ve hesap YAPMAZ:
// yalnızca hazır dönem satırlarını süzer ve karşılaştırır. Toplamlar yeniden hesaplanmaz, aylık satırdan okunur.
// Üye tarafı services/stats altından çalışma zamanında bir şey alamadığı için bu dosya utils altındadır.

/** Admin'deki Tally ile üye paketindeki MemberTally'nin ortak biçimi */
export interface PeriodTally {
  won: number
  lost: number
  void: number
  pending: number
  decided: number
  total: number
  rate: number | null
  lowSample: boolean
}

export interface PeriodBucket {
  key: string
  tally: PeriodTally
}

/** Ay seçicide "Tümü" */
export const ALL_MONTHS = 'all'

/** Bu sayıdan az sonuçlanmış öneride (ve "az veri" değilse) sonuç "kesin değil" olarak işaretlenir */
export const FIRM_SAMPLE_LIMIT = 50
export const TENTATIVE_NOTE = "50'den az liste kaydı, kesin değil"

/**
 * Günün ayı (YYYY-MM). Gün anahtarı zaten Türkiye takvim günüdür; saat dilimi çevrimi yapılmaz.
 * services/stats/periods.ts içindeki monthKey ile aynı kuraldır (testle denetlenir).
 */
export const monthOfDay = (day: string): string => day.slice(0, 7)

/** "az veri" olmayan ama henüz kesin de sayılmayan örneklem */
export const isTentative = (tally: PeriodTally): boolean => tally.decided > 0 && !tally.lowSample && tally.decided < FIRM_SAMPLE_LIMIT

/** Verisi olan aylar, yeniden eskiye. Aylık satırlar eskiden yeniye gelir; yalnızca önerisi olan ayın satırı vardır. */
export const monthsWithData = (monthly: readonly PeriodBucket[]): string[] => monthly.map((b) => b.key).reverse()

/**
 * Gösterilecek seçim. Seçim yapılmadıysa ya da seçili ay bu ölçüde yoksa (ör. Paylaşılan'da) verisi olan en son ay;
 * hiç ay yoksa "Tümü".
 */
export function resolveMonth(selection: string | null, months: readonly string[]): string {
  if (selection === ALL_MONTHS) return ALL_MONTHS
  if (selection !== null && months.includes(selection)) return selection
  return months[0] ?? ALL_MONTHS
}

/** Seçili ayın günleri; "Tümü"de hepsi */
export const daysOfMonth = <T extends PeriodBucket>(daily: readonly T[], month: string): T[] =>
  month === ALL_MONTHS ? [...daily] : daily.filter((b) => monthOfDay(b.key) === month)

/**
 * Oklarla gidilecek seçim; gidilemiyorsa null. Boş aylar listede olmadığı için atlanır.
 * "older": ‹, "newer": ›. "Tümü"den ‹ en son aya gider, › yoktur; aylar arasında "Tümü"ye okla dönülmez.
 */
export function stepMonth(months: readonly string[], current: string, direction: 'older' | 'newer'): string | null {
  if (current === ALL_MONTHS) return direction === 'older' ? (months[0] ?? null) : null
  const index = months.indexOf(current)
  if (index < 0) return null
  return months[direction === 'older' ? index + 1 : index - 1] ?? null
}

export interface DayExtremes<T> {
  best: T
  worst: T
}

/**
 * "az veri" eşiği (liste kaydı). Hesabı yapan statsEngine'deki LOW_SAMPLE_LIMIT'tir; burada yalnızca metinde
 * yazılır (üye tarafı services/stats'tan alamaz). İkisinin eşitliği testle denetlenir.
 */
export const LOW_SAMPLE_SHOWN = 20
/** En iyi / en kötü gün kutularındaki eşik notu */
export const DAY_EXTREMES_NOTE = `En az ${LOW_SAMPLE_SHOWN} liste kaydı olan günler arasında`
/** Kutular bu sayıdan az aday günde karşılaştırma yapmaz, "yeterli günlük veri yok" yazar */
export const DAY_EXTREMES_MIN_DAYS = 2

/** En iyi / en kötü güne aday günler: "az veri" olmayan ve yüzdesi olan */
export const dayCandidates = <T extends PeriodBucket>(days: readonly T[]): T[] => days.filter((d) => !d.tally.lowSample && d.tally.rate !== null)

/**
 * En iyi ve en kötü gün; yalnızca "az veri" olmayan günler aday olur, aday yoksa null. Yüzdeler eşitse
 * öneri sayısı büyük olan, o da eşitse yeni olan gün seçilir.
 */
export function dayExtremes<T extends PeriodBucket>(days: readonly T[]): DayExtremes<T> | null {
  const eligible = dayCandidates(days)
  if (eligible.length === 0) return null
  const pick = (better: (a: number, b: number) => boolean): T =>
    eligible.reduce((held, day) => {
      const [rate, heldRate] = [day.tally.rate!, held.tally.rate!]
      if (rate !== heldRate) return better(rate, heldRate) ? day : held
      if (day.tally.decided !== held.tally.decided) return day.tally.decided > held.tally.decided ? day : held
      return day.key > held.key ? day : held
    })
  return { best: pick((a, b) => a > b), worst: pick((a, b) => a < b) }
}

/** Her ek sütun, görünümdeki satırlarda değeri 0'dan büyükse görünür */
export const extraColumns = (rows: readonly { tally: PeriodTally }[]): { void: boolean; pending: boolean } => ({
  void: rows.some((r) => r.tally.void > 0),
  pending: rows.some((r) => r.tally.pending > 0),
})

/**
 * Günlük döküm seçili dönemin toplamını karşılamıyor mu? Üye paketi yalnızca son günleri taşır; dışarıda kalan
 * ayın toplamı aylık satırdan yine doğrudur, ama günleri eksiktir. Bu bir karşılaştırmadır, gösterilen sayı değildir.
 */
export const dailyIsPartial = (days: readonly PeriodBucket[], summary: PeriodTally): boolean =>
  days.reduce((sum, d) => sum + d.tally.total, 0) < summary.total
