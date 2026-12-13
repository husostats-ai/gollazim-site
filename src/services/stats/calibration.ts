import { getCategory, type CategoryId } from '../../config/categories'
import type { Pick } from '../../types'
import { decidedUniquePicks } from './categoryRealized'
import { LOW_SAMPLE_LIMIT } from './statsEngine'
import { wilsonInterval } from './wilson'

// İSTATİSTİK SAYFASINDAKİ "KALİBRASYON" TABLOLARININ HESABI (yalnızca admin; gözlem aracıdır).
// Seçim kurallarını, eşikleri, yüzdeleri, kartları ve üye paketini etkilemez; yalnızca rakam üretir.
//
// Kaynak: istatistik sayfasıyla aynı dondurulmuş öneriler. Kayıt filtresi başlıktaki "gerçekleşen oran"
// satırıyla ortaktır (categoryRealized.decidedUniquePicks): aynı maç + kategori tek kayıt (en erken dondurulan),
// yalnızca sonuçlanmışlar (won / lost). Dönem: tüm kayıtlar (tarih süzmesi yok).
// Bant, kaydın dondurulduğu andaki hazır yüzdeye (Pick.percent, kartta görünen büyük yüzde) göredir.

/** Kalibrasyon tablolarının kategorileri ve sırası ("Tümü" tablosu bunların birleşimidir) */
export const CALIBRATION_CATEGORY_IDS = ['ht05', 'over25', 'btts', 'over25btts'] as const satisfies readonly CategoryId[]
export type CalibrationCategoryId = (typeof CALIBRATION_CATEGORY_IDS)[number]

/** Bu sayının altındaki satırlar silik gösterilir ve "az veri" etiketi alır (istatistik sayfasındaki sınırla aynı) */
export const CALIBRATION_MIN_N = LOW_SAMPLE_LIMIT

export type CalibrationBandKey = 'lt80' | '80' | '85' | '90' | '95' | '100'

interface BandDef {
  key: CalibrationBandKey
  label: string
  /** Yüzde bu banda girer mi (sınırlar ondalıklı değerde de doğru çalışır) */
  test: (percent: number) => boolean
}

/** Bantlar, tablodaki sırayla. Tam %100 ayrı satırdır; 95–99,9 bandına girmez. */
export const CALIBRATION_BANDS: readonly BandDef[] = [
  { key: 'lt80', label: '<80', test: (p) => p < 80 },
  { key: '80', label: '80–84,9', test: (p) => p >= 80 && p < 85 },
  { key: '85', label: '85–89,9', test: (p) => p >= 85 && p < 90 },
  { key: '90', label: '90–94,9', test: (p) => p >= 90 && p < 95 },
  { key: '95', label: '95–99,9', test: (p) => p >= 95 && p < 100 },
  { key: '100', label: '%100', test: (p) => p >= 100 },
]

/** Yüzdenin bandı; her sayı tam bir banda düşer */
export const bandOf = (percent: number): CalibrationBandKey => CALIBRATION_BANDS.find((b) => b.test(percent))!.key

export interface CalibrationRow {
  key: CalibrationBandKey | 'total'
  label: string
  /** Kayıt sayısı (sonuçlanmış) */
  n: number
  /** Gerçekleşen kayıt sayısı */
  won: number
  /** Gerçekleşme oranı, yüzde (bir ondalık) */
  rate: number
  /** Wilson %95 aralığı (yüzde, bir ondalık) */
  interval: { low: number; high: number }
  /** Satırdaki kayıtların ortalama hazır yüzdesi (bir ondalık) */
  meanReady: number
  /** Ortalama hazır % − gerçekleşme oranı, puan (bir ondalık; yuvarlanmamış değerlerden) */
  gap: number
  /** n < CALIBRATION_MIN_N */
  lowSample: boolean
}

export interface CalibrationTable {
  key: 'all' | CalibrationCategoryId
  label: string
  /** Yalnızca kaydı olan bantlar, CALIBRATION_BANDS sırasıyla */
  rows: CalibrationRow[]
  /** Tablonun tüm kayıtları; kayıt yoksa null */
  total: CalibrationRow | null
}

export interface CalibrationStats {
  /** Kapsanan maç günleri (dört kategorinin sonuçlanmış kayıtları) */
  start: string
  end: string
  /** Dört kategorinin toplam kayıt sayısı (= "Tümü" tablosunun toplamı) */
  total: number
  /** Önce "Tümü", sonra CALIBRATION_CATEGORY_IDS sırasıyla */
  tables: CalibrationTable[]
}

const round1 = (value: number): number => Math.round(value * 10) / 10

function rowOf(key: CalibrationRow['key'], label: string, picks: readonly Pick[]): CalibrationRow {
  const n = picks.length
  const won = picks.filter((p) => p.outcome === 'won').length
  const rate = (won / n) * 100
  const meanReady = picks.reduce((sum, p) => sum + p.percent, 0) / n
  return {
    key,
    label,
    n,
    won,
    rate: round1(rate),
    interval: wilsonInterval(won, n)!,
    meanReady: round1(meanReady),
    gap: round1(meanReady - rate),
    lowSample: n < CALIBRATION_MIN_N,
  }
}

function tableOf(key: CalibrationTable['key'], label: string, picks: readonly Pick[]): CalibrationTable {
  const rows = CALIBRATION_BANDS.map((band) => ({ band, list: picks.filter((p) => band.test(p.percent)) }))
    .filter(({ list }) => list.length > 0)
    .map(({ band, list }) => rowOf(band.key, band.label, list))
  return { key, label, rows, total: picks.length === 0 ? null : rowOf('total', 'Toplam', picks) }
}

/**
 * Hazır % bantlarına göre gerçekleşme: "Tümü" ve dört kategori için birer tablo. Saf fonksiyondur. Dört
 * kategoride sonuçlanmış hiç kayıt yoksa null döner.
 */
export function calibrationBands(picks: readonly Pick[]): CalibrationStats | null {
  const ids: readonly CategoryId[] = CALIBRATION_CATEGORY_IDS
  const scoped = decidedUniquePicks(picks).filter((p) => ids.includes(p.categoryId))
  if (scoped.length === 0) return null
  const dates = scoped.map((p) => p.date).sort()
  return {
    start: dates[0],
    end: dates[dates.length - 1],
    total: scoped.length,
    tables: [
      tableOf('all', 'Tümü', scoped),
      ...CALIBRATION_CATEGORY_IDS.map((id) => tableOf(id, getCategory(id).label, scoped.filter((p) => p.categoryId === id))),
    ],
  }
}

/** Bölümün başlığı ve sabit açıklaması */
export const CALIBRATION_TITLE = 'Kalibrasyon (hazır % bantlarına göre gerçekleşme)'
export const CALIBRATION_NOTE =
  'Keşif amaçlı gözlem tablosudur. Küçük bantlarda oranlar dalgalıdır; güven aralığına bakın. Geçmiş oran, gelecekteki sonucu garanti etmez.'
/** Tablo sütun başlıkları, sırayla */
export const CALIBRATION_COLUMNS = ['Bant', 'Kayıt', 'Gerçekleşti', 'Gerçekleşme oranı', 'Wilson %95', 'Ort. hazır %', 'Fark (puan)'] as const
/** Tabloların altındaki tanım satırı */
export const CALIBRATION_LEGEND =
  'Bant: kaydın dondurulduğu anda kartta görünen hazır %. Fark = ortalama hazır % − gerçekleşme oranı (puan). Yalnızca sonuçlanmış kayıtlar (gerçekleşti / gerçekleşmedi); aynı maç + kategori tek kayıt.'
