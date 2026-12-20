import type { CategoryId } from '../../config/categories'
import type { FieldKey } from '../../config/columnAliases'
import type { Match } from '../../types'
import type { MarketInfo } from './market'

/** Kartta rozet olarak gösterilen kısa uyarı */
export interface PredictionNote {
  kind: 'conflict' | 'weak-xg' | 'model-drift' | 'market-conflict' | 'no-odds'
  label: string
  /** Üzerine gelince görünen açıklama */
  title: string
}

/**
 * İkinci hesabın (Model % / xG modeli) dayandığı veri. Yalnızca bilgidir: hesabı, yüzdeyi,
 * yıldızı ve sırayı etkilemez.
 * xg: iki takımın maç öncesi xG'si. avgGoals: xG yok, maç başı gol ortalamasına düşüldü
 * (daha zayıf yöntem). none: ikisi de yok, ikinci hesap yapılamadı.
 */
export type ModelSource = 'xg' | 'avgGoals' | 'none'

/** Hesaplayıcının yüzde dışında verebildiği ek bilgiler */
export interface CalcExtras {
  /** Farklı bir yöntemle (xG) hesaplanan ikinci yüzde */
  secondPercent?: number | null
  /** İkinci yüzdenin dayandığı veri; ikinci hesabı olan kategorilerde verilir */
  secondSource?: ModelSource
  /** İkinci yüzdenin kartta görünen adı; verilmezse "xG modeli" */
  secondLabel?: string
  /** İki yüzde arasındaki fark çelişki sınırını aşıyor */
  conflict?: boolean
  /** Bu maç için yüzdenin kaynağı; verilmezse hesaplayıcının genel basis değeri */
  basis?: string
  /** Verilirse örneklem tabanlı güvenilirliğin yerine geçer */
  reliability?: Reliability
  /** Yıldız üst sınırı (güvenilirlik sınırına ek olarak) */
  maxStars?: number
  /** Taraf & Gol: model piyasadan sapıyor mu; piyasa oranı olmadığı için ölçülemediyse 'none' */
  modelDrift?: boolean | 'none'
  notes?: PredictionNote[]
}

export type CalcResult =
  | { ok: true; percent: number; extras?: CalcExtras }
  /** Gerekli istatistik bu maçta yok; yüzde üretilmez */
  | { ok: false; missing: FieldKey[] }

export interface Calculator {
  /** Yüzdenin neye dayandığı; kartta ve admin panelinde gösterilir */
  basis: string
  requiredFields: FieldKey[]
  calculate(match: Match): CalcResult
}

/**
 * unknown: örneklem bu maç için çıkarılamadı.
 * unmeasured: kategorinin verisi (korner, kart) için örneklem ölçülemiyor.
 * market: yüzde 1X2 ve Alt/Üst oranlarına kalibre edildi.
 * market-partial: yalnızca 1X2 oranı var; toplam gol tahmin edildi.
 */
export type ReliabilityLevel = 'low' | 'medium' | 'high' | 'unknown' | 'unmeasured' | 'market' | 'market-partial'

export type SortMode = 'percent' | 'cautious'

export interface Reliability {
  level: ReliabilityLevel
  /** Yüzdelerin dayandığı tahmini en az maç sayısı (ev + deplasman); çıkarılamadıysa null */
  sampleSize: number | null
  /** sampleSize API tablosundan kesin sayı (tahmin değil); tablo tabanı uygulanmaz */
  exact?: true
}

export interface Prediction {
  match: Match
  categoryId: CategoryId
  /** 0-100, tam sayı */
  percent: number
  /**
   * Örnekleme göre düzeltilmiş yüzde (0-100, tam sayı); sadece temkinli
   * sıralamada kullanılır. Örneklem bilinmiyorsa null. Ham yüzdeyi değiştirmez.
   */
  cautiousPercent: number | null
  /** 1-5 */
  stars: number
  reliability: Reliability
  basis: string
  /** Yalnızca ikinci hesabı olan kategorilerde (Taraf & Gol, ana gol kategorileri) */
  secondPercent?: number | null
  /** İkinci hesabın dayandığı veri (yalnızca bilgi; kartta ve dondurulan kayıtta görünür) */
  secondSource?: ModelSource
  secondLabel: string
  conflict?: boolean
  notes: PredictionNote[]
  /** Yalnızca Taraf & Gol: yıldızı sınırlayan "model piyasadan sapıyor" durumu; ölçülemediyse 'none' */
  modelDrift?: boolean | 'none'
  /**
   * Oranlardan çıkarılan piyasa yüzdesi ve çelişki durumu; yalnızca gösterilir ve
   * kaydedilir, yüzdeyi/yıldızı/sıralamayı etkilemez. Kapsam dışı kategorilerde yoktur.
   */
  market?: MarketInfo
}

export interface CategoryAnalysis {
  categoryId: CategoryId
  threshold: number
  sortMode: SortMode
  /** Eşiği geçen, seçilen sıralamaya göre dizili, en fazla MAX_MATCHES_PER_CATEGORY öneri */
  predictions: Prediction[]
  /** Eşiği geçen toplam maç (liste kısaltılmadan önce) */
  qualifiedCount: number
  /** Yüzdesi hesaplanabilen maç sayısı */
  evaluatedCount: number
  /** Gerekli istatistik olmadığı için değerlendirilemeyen maç sayısı */
  unavailableCount: number
  /** Değerlendirilemeyen maçlarda eksik olan alanlar */
  missingFields: FieldKey[]
}
