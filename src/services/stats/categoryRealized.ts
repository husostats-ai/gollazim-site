import { CATEGORIES } from '../../config/categories'
import { realizedRange, REALIZED_MIN_N, REALIZED_WINDOW_DAYS, type RealizedRates } from '../../config/realized'
import type { Pick } from '../../types'
import { shiftDate } from '../../utils/format'

// KATEGORİ BAŞLIĞINDAKİ "GERÇEKLEŞEN ORAN" SATIRININ HESABI (sabitler, tipler ve metin: config/realized.ts).
// Yalnızca bilgi amaçlıdır: yüzdeleri, listeleri, eşikleri ve seçim kurallarını etkilemez. Admin ekranı ve üye
// paketi bu tek fonksiyonu kullanır; üye sitesi hesap yapmaz, paketteki değerleri gösterir.
//
// Kaynak: istatistik sayfasıyla aynı dondurulmuş öneriler (Pick). Yalnızca sonuçlanmış olanlar sayılır
// (won / lost; istatistik sayfasındaki "başarı" paydası). Bekleyen, ertelenen ve değerlendirilemeyen (void)
// öneriler girmez. Aynı maç + kategori tek kayıttır (Pick.id = matchId + categoryId; en erken dondurulan tutulur).
// Pencere: sonucu olan en güncel maç gününden (today'den sonrası sayılmaz) geriye REALIZED_WINDOW_DAYS gün,
// maç tarihine göre; uç günler dahil.

const isDecided = (p: Pick): boolean => p.outcome === 'won' || p.outcome === 'lost'

/** Aynı maç + kategoride birden çok kayıt varsa en erken dondurulanı (eşitse ilk geleni) tutar */
function dedupe(picks: readonly Pick[]): Pick[] {
  const byKey = new Map<string, Pick>()
  for (const pick of picks) {
    const key = `${pick.matchId}|${pick.categoryId}`
    const known = byKey.get(key)
    if (!known || pick.frozenAt < known.frozenAt) byKey.set(key, pick)
  }
  return [...byKey.values()]
}

/**
 * Gerçekleşme ölçümlerinin ortak kayıt filtresi: tekrarları ayıklar (aynı maç + kategori tek kayıt, en erken
 * dondurulan), yalnızca sonuçlanmış (won / lost) kayıtları bırakır. Başlıktaki satır ve kalibrasyon tablosu
 * (services/stats/calibration) bunu kullanır.
 */
export const decidedUniquePicks = (picks: readonly Pick[]): Pick[] => dedupe(picks).filter(isDecided)

/**
 * Kategori bazında son REALIZED_WINDOW_DAYS günün gerçekleşen oranı. Saf fonksiyondur. Sonuçlanmış hiç kayıt
 * yoksa null döner (satır gösterilmez).
 */
export function categoryRealizedRates(picks: readonly Pick[], today: string): RealizedRates | null {
  const decided = decidedUniquePicks(picks).filter((p) => p.date <= today)
  if (decided.length === 0) return null
  const end = decided.reduce((latest, p) => (p.date > latest ? p.date : latest), decided[0].date)
  const start = shiftDate(end, -(REALIZED_WINDOW_DAYS - 1))
  const inWindow = decided.filter((p) => p.date >= start && p.date <= end)
  return {
    asOf: today,
    start,
    end,
    categories: CATEGORIES.map((category) => {
      const rows = inWindow.filter((p) => p.categoryId === category.id)
      const won = rows.filter((p) => p.outcome === 'won').length
      const n = rows.length
      return { categoryId: category.id, rate: n < REALIZED_MIN_N ? null : Math.round((won / n) * 100), n }
    }),
  }
}

/** Admin başlıklarındaki ipucu (üye sitesinin cümlesi: config/realized realizedTitle; bu metin üye derlemesine girmez) */
export const adminRealizedTitle = (rates: { start: string; end: string }): string =>
  `Listelenen kayıtların gerçekleşme oranı, tarih aralığı: ${realizedRange(rates)}. Geçmiş oran, gelecekteki sonucu garanti etmez.`
