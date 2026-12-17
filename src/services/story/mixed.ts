import { CATEGORIES, type CategoryId } from '../../config/categories'
import { MIXED_STORY_INTRO, type MixedStoryIntroTexts } from '../../config/mixedStoryTexts'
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

// ── Giriş metinleri (yalnızca ilk sayfa) ────────────────────────────────────────────────
// Sayılar günün LİSTELERİNDEN gelir (AppContext.listedCategories = listedCategoriesByMatch:
// eşiği geçen, yüzde sırasıyla her kategoride ilk 15). Taranıp listeye girmeyen maçlar sayılmaz.

/** Maç kimliği -> maçın listelendiği kategoriler */
export type ListedByMatch = ReadonlyMap<string, readonly CategoryId[]>

/** N: günde en az bir listelenmiş maçı olan benzersiz kategori sayısı */
export function listedCategoryCount(listed: ListedByMatch): number {
  const categories = new Set<CategoryId>()
  for (const ids of listed.values()) for (const id of ids) categories.add(id)
  return categories.size
}

/** X: günün listelerinde en az bir kategoride yer alan benzersiz maç sayısı (çok kategorideki maç bir kez) */
export function listedMatchCount(listed: ListedByMatch): number {
  let count = 0
  for (const ids of listed.values()) if (ids.length > 0) count++
  return count
}

const dayMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
/** "17 Aralık" */
export const shortDayLabel = (date: string): string => dayMonth.format(new Date(`${date}T00:00:00Z`))

export interface MixedIntro {
  /** Başlık; listelenmiş kategori yoksa null */
  headline: string | null
  /** Listelenen maç sayısı satırı; listelenmiş maç yoksa null */
  listed: string | null
}

const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))

/**
 * Karma görselin giriş metinleri. date: görselin günü; today: bugün (Türkiye saati). Gün bugün
 * değilse "Bugün" geçen metinlerin tarihli eşi kullanılır.
 */
export function mixedIntro(listed: ListedByMatch, date: string, today: string, texts: MixedStoryIntroTexts = MIXED_STORY_INTRO): MixedIntro {
  const categories = listedCategoryCount(listed)
  const matches = listedMatchCount(listed)
  const isToday = date === today
  const values = { kategori: categories, mac: matches, tarih: shortDayLabel(date) }
  const headline =
    categories === 0 ? null : fill(categories === 1 ? (isToday ? texts.headlineSingleToday : texts.headlineSingleOtherDay) : texts.headline, values)
  const listedLine = matches === 0 ? null : fill(isToday ? texts.listedToday : texts.listedOtherDay, values)
  return { headline, listed: listedLine }
}
