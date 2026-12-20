import { CATEGORIES, getCategory, MAX_MATCHES_PER_CATEGORY, type CategoryId } from '../../config/categories'
import type { FieldKey } from '../../config/columnAliases'
import type { Match, Thresholds } from '../../types'
import { CALCULATORS } from './calculators'
import { cautiousPercent } from './cautious'
import { DEFAULT_MARKET_CONFLICT_LIMIT, marketInfo } from './market'
import { starsFor } from './confidence'
import { assessReliability, exactSampleSize, UNMEASURED, withExactSample, withReliabilityFloor } from './reliability'
import type { CategoryAnalysis, Prediction, SortMode } from './types'

/**
 * Yüzde yüksekten düşüğe. Eşit yüzdelerde örneklemi büyük olan
 * (daha güvenilir veri) öne geçer, sonra erken başlayan maç.
 */
const byPercent = (a: Prediction, b: Prediction): number =>
  b.percent - a.percent ||
  (b.reliability.sampleSize ?? 0) - (a.reliability.sampleSize ?? 0) ||
  (a.match.time ?? '').localeCompare(b.match.time ?? '') ||
  a.match.id.localeCompare(b.match.id)

/** Temkinli yüzde yüksekten düşüğe; temkinli yüzdesi olmayanlar sona, kendi içinde yüzdeye göre. */
const byCautious = (a: Prediction, b: Prediction): number =>
  (b.cautiousPercent ?? -1) - (a.cautiousPercent ?? -1) || byPercent(a, b)

export const comparePredictions = (sortMode: SortMode) => (sortMode === 'cautious' ? byCautious : byPercent)

export function analyzeCategory(
  matches: Match[],
  categoryId: CategoryId,
  threshold: number,
  sortMode: SortMode = 'percent',
  marketConflictLimit: number = DEFAULT_MARKET_CONFLICT_LIMIT,
): CategoryAnalysis {
  const calculator = CALCULATORS[categoryId]
  const { starSteps, sampleUnmeasured } = getCategory(categoryId)
  const qualified: Prediction[] = []
  const missing = new Set<FieldKey>()
  let evaluatedCount = 0

  for (const match of matches) {
    const result = calculator.calculate(match)
    if (!result.ok) {
      result.missing.forEach((f) => missing.add(f))
      continue
    }
    evaluatedCount++
    // Eşik her iki sıralamada da ham yüzdeye uygulanır.
    if (result.percent < threshold) continue
    const extras = result.extras ?? {}
    const reliability = extras.reliability ?? (sampleUnmeasured ? UNMEASURED : assessReliability(match))
    qualified.push({
      match,
      categoryId,
      percent: result.percent,
      cautiousPercent: cautiousPercent(result.percent, reliability.sampleSize),
      stars: Math.min(starsFor(result.percent, reliability.level, starSteps), extras.maxStars ?? 5),
      reliability,
      basis: extras.basis ?? calculator.basis,
      secondPercent: extras.secondPercent,
      ...(extras.secondSource !== undefined && { secondSource: extras.secondSource }),
      secondLabel: extras.secondLabel ?? 'xG modeli',
      conflict: extras.conflict,
      notes: extras.notes ?? [],
      ...(extras.modelDrift !== undefined && { modelDrift: extras.modelDrift }),
      market: marketInfo(match, categoryId, result.percent, marketConflictLimit),
    })
  }

  qualified.sort(comparePredictions(sortMode))
  return {
    categoryId,
    threshold,
    sortMode,
    predictions: qualified.slice(0, MAX_MATCHES_PER_CATEGORY),
    qualifiedCount: qualified.length,
    evaluatedCount,
    unavailableCount: matches.length - evaluatedCount,
    missingFields: [...missing],
  }
}

export type DayAnalysis = Record<CategoryId, CategoryAnalysis>

/** Bir günün maçlarını tüm kategoriler için analiz eder. */
export function analyzeDay(
  matches: Match[],
  thresholds: Thresholds,
  sortMode: SortMode = 'percent',
  marketConflictLimit: number = DEFAULT_MARKET_CONFLICT_LIMIT,
): DayAnalysis {
  return Object.fromEntries(
    CATEGORIES.map((c) => [
      c.id,
      analyzeCategory(matches, c.id, thresholds[c.id] ?? c.defaultThreshold, sortMode, marketConflictLimit),
    ]),
  ) as DayAnalysis
}

/**
 * Örneklem sayısına maç başına tablo tabanı uygular (withReliabilityFloor): sayı büyüyebilir, seviye yeni
 * sayıdan hesaplanır. Sıra, yıldız ve temkinli yüzde değişmez. Taban null ise öneri aynen (aynı nesne) kalır.
 * Maçın API takım verisinden kesin sayısı varsa taban yerine o uygulanır (withExactSample): yine yalnızca
 * sayı ve seviye etiketi; yıldız, sıra ve temkinli yüzde değişmez.
 */
export function withSampleFloors(analysis: DayAnalysis, floorOf: (match: Match) => number | null): DayAnalysis {
  const cache = new Map<string, number | null>()
  const floor = (match: Match): number | null => {
    if (!cache.has(match.id)) cache.set(match.id, floorOf(match))
    return cache.get(match.id)!
  }
  return Object.fromEntries(
    Object.entries(analysis).map(([id, category]) => [
      id,
      {
        ...category,
        predictions: category.predictions.map((p) => {
          if (p.reliability.sampleSize === null) return p
          const exact = exactSampleSize(p.match)
          const reliability = exact !== null ? withExactSample(p.reliability, exact) : withReliabilityFloor(p.reliability, floor(p.match))
          return reliability === p.reliability ? p : { ...p, reliability }
        }),
      },
    ]),
  ) as DayAnalysis
}

/** Maç kimliği -> maçın önerisi olan (listeye giren) kategoriler; kategori kayıt defteri sırasıyla */
export function listedCategoriesByMatch(analysis: DayAnalysis): Map<string, CategoryId[]> {
  const listed = new Map<string, CategoryId[]>()
  for (const category of CATEGORIES) {
    for (const p of analysis[category.id].predictions) listed.set(p.match.id, [...(listed.get(p.match.id) ?? []), category.id])
  }
  return listed
}
