import { CATEGORIES, getCategory } from '../../config/categories'
import type { Match, SharedPick, Thresholds } from '../../types'
import { analyzeDay } from '../analysis/engine'
import { isActive, isAfterKickoff } from '../story/shared'
import { ACIK_VERSION, serializeOpenList, type OpenItem, type OpenList } from './openSchema'

// ADMIN TARAFI: açık "Günün paylaşılanları" listesini (acik.json) kurar. Üye sitesi bu dosyayı
// içe aktarmaz (analiz motorunu kullanır); okuma tarafı openSchema.ts'dedir.
//
// Listeye yalnızca şunlar girer:
// - "Paylaşıldı" kaydı (recordShared: kategori ya da karma görsel indirildi) geçerli olan (çıkarılmamış)
//   (maç + kategori) çiftleri,
// - yalnızca YAYIN GÜNÜNE ait olanlar,
// - yalnızca maç BAŞLAMADAN paylaşılmış olanlar: kayıt anında "maç sonrası" işareti yok VE kayıt anı
//   bugünkü başlama saatinden önce (saat sonradan düzeltilmiş olabilir). Başlama saati bilinmeyen maç,
//   paylaşımın maçtan önce olduğu doğrulanamadığı için girmez,
// - yalnızca bugünkü listede hâlâ yer alan çiftler: yüzde ve yıldız görseldeki değerdir (aynı analiz
//   çağrısı, yüzde sırası). Listeden düşmüş çiftin yüzdesi bilinmediği için girmez.

export interface OpenListInput {
  /** Yayın günü (YYYY-MM-DD) */
  day: string
  /** O günün maçları */
  matches: readonly Match[]
  /** Paylaşılan kayıtlarının tamamı (gün süzmesi burada yapılır) */
  shared: readonly SharedPick[]
  thresholds: Thresholds
  marketConflictLimit?: number
}

export interface OpenListBuild {
  list: OpenList
  /** Paylaşılan olup açık listeye GİRMEYEN çiftler ve nedeni (yalnızca Admin'in özeti için; dosyaya girmez) */
  skipped: { afterKickoff: number; noTime: number; notListed: number }
}

const categoryOrder = new Map(CATEGORIES.map((c, i) => [c.id, i]))

export function buildOpenList(input: OpenListInput): OpenListBuild {
  const matchById = new Map(input.matches.map((m) => [m.id, m]))
  const analysis = analyzeDay([...input.matches], input.thresholds, 'percent', input.marketConflictLimit)
  const skipped = { afterKickoff: 0, noTime: 0, notListed: 0 }
  const rows: { item: OpenItem; order: number }[] = []
  const seen = new Set<string>()
  for (const record of input.shared) {
    if (!isActive(record) || record.date !== input.day) continue
    const key = `${record.categoryId}|${record.matchId}`
    if (seen.has(key)) continue
    seen.add(key)
    const match = matchById.get(record.matchId)
    const prediction = analysis[record.categoryId]?.predictions.find((p) => p.match.id === record.matchId)
    if (!match || !prediction) {
      skipped.notListed++
      continue
    }
    if (!match.time || !/^\d{2}:\d{2}$/.test(match.time)) {
      skipped.noTime++
      continue
    }
    if (record.afterKickoff || isAfterKickoff(match, record.sharedAt)) {
      skipped.afterKickoff++
      continue
    }
    // Alanlar tek tek yazılır: maçın diğer alanları (istatistikler, oranlar, kimlik) buraya hiç ulaşmaz.
    rows.push({
      item: {
        league: match.league?.trim() || null,
        home: match.home,
        away: match.away,
        time: match.time,
        category: getCategory(record.categoryId).label,
        percent: prediction.percent,
        stars: prediction.stars,
      },
      order: categoryOrder.get(record.categoryId) ?? 0,
    })
  }
  rows.sort((a, b) => (a.item.time ?? '').localeCompare(b.item.time ?? '') || a.order - b.order || a.item.home.localeCompare(b.item.home, 'tr'))
  return { list: { acikVersion: ACIK_VERSION, day: input.day, items: rows.map((r) => r.item) }, skipped }
}

/** Açık dosyanın metni (izin listesiyle serileştirilir; geçersizse hata) */
export const openListText = (list: OpenList): string => serializeOpenList(list)
