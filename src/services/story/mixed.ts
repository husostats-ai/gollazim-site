import { CATEGORIES, type CategoryId } from '../../config/categories'
import type { Match, SharedPick } from '../../types'
import { comparePredictions } from '../analysis/engine'
import type { CategoryAnalysis, Prediction } from '../analysis/types'

// "Karma görsel": farklı kategorilerden seçilen (maç + kategori) çiftlerinden tek Story görseli.
// Seçim yalnızca bu görsel içindir ve kalıcı değildir: önerileri, sıralamayı, dondurmayı,
// kategori görsellerinin "Görsele ekle" seçimini ve istatistikleri değiştirmez.
// Paylaşılan kaydı, kategori görselindeki ile aynı yoldan (gün + kategori + maç) ve yalnızca
// indirme anında, yalnızca görseldeki çiftler için açılır.

/** Bir karma görseldeki en fazla satır; fazlası sonraki görsele geçer */
export const MIXED_PAGE_SIZE = 8

/** Bir (maç + kategori) çiftinin kimliği; aynı maç iki kategoride iki ayrı çifttir */
export const pairKey = (categoryId: CategoryId, matchId: string): string => `${categoryId}|${matchId}`

/** Karma listede seçilebilen bir satır: bir kategorinin bir önerisi */
export interface MixedCandidate {
  key: string
  categoryId: CategoryId
  prediction: Prediction
}

/** Günün tüm kategorilerindeki öneriler, kategori sırasıyla; her kategoride yüzdeye göre */
export function mixedCandidates(analysis: Partial<Record<CategoryId, Pick<CategoryAnalysis, 'predictions'>>>): MixedCandidate[] {
  return CATEGORIES.flatMap((c) =>
    [...(analysis[c.id]?.predictions ?? [])]
      .sort(comparePredictions('percent'))
      .map((prediction) => ({ key: pairKey(c.id, prediction.match.id), categoryId: c.id, prediction })),
  )
}

export const togglePair = (keys: readonly string[], key: string): string[] => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])

/** Bir kategorinin bütün çiftleri seçiliyse kaldırır, değilse hepsini ekler; diğer kategorilere dokunmaz */
export function toggleCategory(keys: readonly string[], candidates: MixedCandidate[], categoryId: CategoryId): string[] {
  const own = candidates.filter((c) => c.categoryId === categoryId).map((c) => c.key)
  const allOn = own.length > 0 && own.every((k) => keys.includes(k))
  return allOn ? keys.filter((k) => !own.includes(k)) : [...keys, ...own.filter((k) => !keys.includes(k))]
}

const timeOf = (match: Pick<Match, 'time'>): string => (match.time && /^\d{2}:\d{2}$/.test(match.time) ? match.time : '99:99')

/**
 * Seçimi güncel listeyle eşleştirir. Görseldeki sıra başlama saatine göredir (saat bilinmeyen
 * sona), aynı saatte yüzde yüksekten düşüğe; kategori sırası görseli etkilemez.
 */
export function resolveMixed(candidates: MixedCandidate[], keys: readonly string[]): { selected: MixedCandidate[]; missing: number } {
  const wanted = new Set(keys)
  const byPercent = comparePredictions('percent')
  const selected = candidates
    .filter((c) => wanted.has(c.key))
    .sort((a, b) => timeOf(a.prediction.match).localeCompare(timeOf(b.prediction.match)) || byPercent(a.prediction, b.prediction))
  return { selected, missing: wanted.size - selected.length }
}

/** Seçimi en fazla pageSize satırlık görsellere böler; seçim yoksa hiç sayfa yoktur */
export function paginateMixed<T>(rows: readonly T[], pageSize: number = MIXED_PAGE_SIZE): T[][] {
  const pages: T[][] = []
  for (let i = 0; i < rows.length; i += pageSize) pages.push(rows.slice(i, i + pageSize))
  return pages
}

/** Görseldeki çiftler kategoriye göre (kategori sırasıyla): her kategori için o kategoride yer alan maçlar */
export function shareGroups(selected: MixedCandidate[]): { categoryId: CategoryId; matches: Match[] }[] {
  const groups = new Map<CategoryId, Match[]>()
  for (const c of selected) {
    const list = groups.get(c.categoryId) ?? []
    if (!list.some((m) => m.id === c.prediction.match.id)) list.push(c.prediction.match)
    groups.set(c.categoryId, list)
  }
  return CATEGORIES.filter((c) => groups.has(c.id)).map((c) => ({ categoryId: c.id, matches: groups.get(c.id)! }))
}

/**
 * İndirme anı: görseldeki her (maç + kategori) çifti, kategori görselindeki kayıt yoluyla
 * (record = AppContext.recordShared) paylaşıldı olarak kaydedilir. Kategoriler sırayla
 * kaydedilir; her çağrı güncel kayıtları kendisi okur, böylece çift kayıt açılmaz.
 */
export async function recordMixedShare(
  selected: MixedCandidate[],
  record: (categoryId: CategoryId, matches: Match[]) => Promise<SharedPick[]>,
): Promise<{ added: number; late: number }> {
  let added = 0
  let late = 0
  for (const group of shareGroups(selected)) {
    const records = await record(group.categoryId, group.matches)
    added += records.length
    late += records.filter((r) => r.afterKickoff).length
  }
  return { added, late }
}
