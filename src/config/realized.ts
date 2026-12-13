import type { CategoryId } from './categories'

// KATEGORİ BAŞLIĞINDAKİ "GERÇEKLEŞEN ORAN" SATIRI: sabitler, tipler ve metin. Veri ve hesap içermez; hesap
// services/stats/categoryRealized.ts'tedir (yalnızca admin). Üye sitesi bu dosyayı kullanır.

/** Pencerenin gün sayısı (en güncel gün dahil) */
export const REALIZED_WINDOW_DAYS = 60
/** Bundan az sonuçlanmış kayıtta yüzde verilmez ("Yeterli veri yok") */
export const REALIZED_MIN_N = 30

export interface RealizedEntry {
  categoryId: CategoryId
  /** Yüzde, tam sayı (gerçekleşen / sonuçlanan); n < REALIZED_MIN_N ise null */
  rate: number | null
  /** Penceredeki sonuçlanmış kayıt sayısı */
  n: number
}

export interface RealizedRates {
  /** Hesabın yapıldığı gün (YYYY-MM-DD, Türkiye saati) */
  asOf: string
  /** Pencerenin ilk ve son günü (YYYY-MM-DD); end sonucu olan en güncel maç günüdür */
  start: string
  end: string
  /** Kayıt defterindeki sırayla, tüm kategoriler */
  categories: RealizedEntry[]
}

/** "GG.AA" */
export const dayMonth = (date: string): string => `${date.slice(8, 10)}.${date.slice(5, 7)}`

/** Başlığın altındaki görünür satırın parçaları: yüzde (yoksa null) ve metin */
export function realizedLine(entry: RealizedEntry): { rate: string | null; before: string; after: string } {
  if (entry.rate === null) return { rate: null, before: `Yeterli veri yok (n=${entry.n})`, after: '' }
  return { rate: `%${entry.rate}`, before: `Son ${REALIZED_WINDOW_DAYS} günde `, after: ` gerçekleşti (n=${entry.n})` }
}

/** Satırın düz metni (testler ve erişilebilirlik için) */
export const realizedText = (entry: RealizedEntry): string => {
  const line = realizedLine(entry)
  return `${line.before}${line.rate ?? ''}${line.after}`
}

/** "GG.AA – GG.AA" */
export const realizedRange = (rates: { start: string; end: string }): string => `${dayMonth(rates.start)} – ${dayMonth(rates.end)}`

/**
 * Üye sitesindeki ipucu. Üye sitesinde "oran" sözcüğü geçemez (sızıntı ve derleme denetimi: bahis oranı
 * çağrışımı); admin'in cümlesi (services/stats/categoryRealized: adminRealizedTitle) "yüzde" ile kurulur.
 */
export const realizedTitle = (rates: { start: string; end: string }): string =>
  `Listelenen kayıtların gerçekleşme yüzdesi, tarih aralığı: ${realizedRange(rates)}. Geçmiş yüzde, gelecekteki sonucu garanti etmez.`

/** Bir kategorinin satırı; hesap yoksa ya da kategori listede yoksa null */
export const realizedEntryOf = (rates: RealizedRates | null | undefined, categoryId: CategoryId): RealizedEntry | null =>
  rates?.categories.find((c) => c.categoryId === categoryId) ?? null
