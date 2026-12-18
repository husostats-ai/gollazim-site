import { CATEGORIES, getCategory, type CategoryId } from '../../config/categories'
import { MIXED_RESULT_TEXTS, type MixedResultTexts } from '../../config/mixedStoryTexts'
import type { Match, MatchResult, Pick, SharedPick } from '../../types'
import { buildCategoryResult, type ResultStatus } from '../stats/categoryResult'
import { wholePercent } from '../stats/dailySummary'
import type { Tally } from '../stats/statsEngine'
import { activeShared } from './shared'
import { MIXED_PAGE_SIZE, pairKey, paginateMixed, shortDayLabel } from './mixed'

// "Karma sonuç görseli": bir günün paylaşılan (maç + kategori) çiftlerinin sonuçları tek görselde.
// Kaynak paylaşım kaydıdır (görsel indirilince açılan SharedPick). Kayıt karma görselden mi
// kategori görselinden mi geldiğini tutmaz; bu yüzden günün bütün geçerli paylaşılan çiftleri listelenir.
// Sonuç, kategori sonuç görselindeki yoldan (buildCategoryResult, "Paylaşılanlar" ölçüsü) gelir: her
// çiftin durumu dondurulmuş önerinin outcome değeridir; burada yeni bir hesap yoktur.
// Bu dosya hiçbir kayıt yazmaz: yalnızca okunan kayıtlardan liste ve sayılar üretir.

export interface MixedResultCandidate {
  /** pairKey(kategori, maç) */
  key: string
  categoryId: CategoryId
  matchId: string
  home: string
  away: string
  time?: string
  league?: string
  status: ResultStatus
  /** "2-1"; skor girilmediyse null */
  score: string | null
  /** "Korner 11", "İY 1-0"… ; yoksa boş */
  detail: string
}

export interface MixedResultInput {
  date: string
  shared: SharedPick[]
  picks: Pick[]
  /** Günün maçları */
  matches: Match[]
  results: Record<string, MatchResult | undefined>
}

/** Sonuçlanmış: gerçekleşti ya da gerçekleşmedi. Değerlendirilemeyen ve bekleyen sayaçlara girmez. */
export const isDecided = (status: ResultStatus): boolean => status === 'won' || status === 'lost'

const timeOf = (time?: string): string => (time && /^\d{2}:\d{2}$/.test(time) ? time : '99:99')
const categoryOrder = new Map(CATEGORIES.map((c, i) => [c.id, i]))

/** Günün geçerli paylaşılan çiftleri ve sonuçları; başlama saatine göre, aynı saatte kategori sırasıyla */
export function mixedResultCandidates(input: MixedResultInput): MixedResultCandidate[] {
  const { date, shared, picks, matches, results } = input
  const day = activeShared(shared).filter((r) => r.date === date)
  const categories = CATEGORIES.filter((c) => day.some((r) => r.categoryId === c.id)).map((c) => c.id)
  return categories
    .flatMap((categoryId) =>
      buildCategoryResult({ date, categoryId, scope: 'shared', picks, shared: day, matches, results }).rows.map((row) => ({
        key: pairKey(categoryId, row.matchId),
        categoryId,
        matchId: row.matchId,
        home: row.home,
        away: row.away,
        time: row.time,
        league: row.league,
        status: row.status,
        score: row.score,
        detail: row.detail,
      })),
    )
    .sort(
      (a, b) =>
        timeOf(a.time).localeCompare(timeOf(b.time)) ||
        categoryOrder.get(a.categoryId)! - categoryOrder.get(b.categoryId)! ||
        a.matchId.localeCompare(b.matchId),
    )
}

/** Varsayılan seçim: sonuçlanmış (gerçekleşti / gerçekleşmedi) çiftler; bekleyen ve değerlendirilemeyen seçili gelmez */
export const defaultResultSelection = (candidates: MixedResultCandidate[]): string[] => candidates.filter((c) => isDecided(c.status)).map((c) => c.key)

/** Seçili çiftler, listedeki sırayla */
export function resolveResultSelection(candidates: MixedResultCandidate[], keys: readonly string[]): MixedResultCandidate[] {
  const wanted = new Set(keys)
  return candidates.filter((c) => wanted.has(c.key))
}

/** Sonuçlanmış en az bir paylaşılan çifti olan günler (dondurulmuş önerisi won/lost olan geçerli kayıt) */
function decidedSharedDates(shared: SharedPick[], picks: Pick[]): Set<string> {
  const decided = new Set(picks.filter((p) => isDecided(p.outcome as ResultStatus)).map((p) => `${p.date}|${p.categoryId}|${p.matchId}`))
  return new Set(activeShared(shared).filter((r) => decided.has(`${r.date}|${r.categoryId}|${r.matchId}`)).map((r) => r.date))
}

/**
 * Varsayılan gün: sonuçlanmış paylaşılan çifti olan, bugünden önceki en yakın gün. Yoksa paylaşılan
 * kaydı olan en yakın gün (bugün dahil), o da yoksa bugün.
 */
export function defaultResultDate(shared: SharedPick[], picks: Pick[], today: string): string {
  const past = [...decidedSharedDates(shared, picks)].filter((d) => d < today).sort()
  if (past.length > 0) return past[past.length - 1]
  const any = [...new Set(activeShared(shared).map((r) => r.date))].filter((d) => d <= today).sort()
  return any.length > 0 ? any[any.length - 1] : today
}

/** Gün seçicideki günler: paylaşılan kaydı olan günler (bugüne kadar) ve bugün; yeniden eskiye */
export function resultDateOptions(shared: SharedPick[], today: string): string[] {
  return [...new Set([today, ...activeShared(shared).map((r) => r.date)])].filter((d) => d <= today).sort().reverse()
}

export interface MixedResultCounts {
  /** N: seçili çiftlerdeki farklı kategori sayısı */
  categories: number
  /** X: sonuçlanmış seçili çift */
  decided: number
  /** Y: gerçekleşen seçili çift */
  realized: number
  /** Sonucu girilmemiş seçili çift */
  pending: number
  /** Y/X tam sayı yüzde (kategori sonuç görselindeki wholePercent); X = 0 ise null */
  percent: number | null
}

export function mixedResultCounts(selected: MixedResultCandidate[]): MixedResultCounts {
  const decided = selected.filter((c) => isDecided(c.status)).length
  const realized = selected.filter((c) => c.status === 'won').length
  return {
    categories: new Set(selected.map((c) => c.categoryId)).size,
    decided,
    realized,
    pending: selected.filter((c) => c.status === 'pending').length,
    // wholePercent yalnızca won ve decided alanlarını okur.
    percent: wholePercent({ won: realized, decided } as Tally),
  }
}

const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))

export interface MixedResultIntro {
  /** Seçim yoksa null */
  headline: string | null
  /** "{X} analiz sonuçlandı · {Y} tanesi gerçekleşti · %75 (n=4)" ya da "henüz girilmedi" */
  summary: string
  /** "{z} analiz sonucu bekliyor"; bekleyen yoksa null */
  pending: string | null
}

/** Görselin giriş metinleri (yalnızca ilk sayfada); sayılar BÜTÜN seçimden (tüm sayfalar) hesaplanır */
export function mixedResultIntro(selected: MixedResultCandidate[], date: string, texts: MixedResultTexts = MIXED_RESULT_TEXTS): MixedResultIntro {
  const counts = mixedResultCounts(selected)
  const values = {
    kategori: counts.categories,
    etiket: counts.categories === 1 ? getCategory(selected[0].categoryId).label : '',
    x: counts.decided,
    y: counts.realized,
    z: counts.pending,
    yuzde: counts.percent ?? '',
    tarih: shortDayLabel(date),
  }
  const headline = counts.categories === 0 ? null : fill(counts.categories === 1 ? texts.headlineSingle : texts.headline, values)
  const summary =
    counts.decided === 0 ? texts.noDecided : `${fill(texts.summary, values)}${counts.percent === null ? '' : ` · ${fill(texts.percent, values)}`}`
  return { headline, summary, pending: counts.pending > 0 ? fill(texts.pending, values) : null }
}

/** Sayfa başına en fazla MIXED_PAGE_SIZE satır (karma görselle aynı) */
export const paginateResults = (selected: MixedResultCandidate[], pageSize: number = MIXED_PAGE_SIZE): MixedResultCandidate[][] =>
  paginateMixed(selected, pageSize)

/**
 * Yalnızca OKUMA yapan veri erişimi. Karma sonuç görseli bu arayüz dışında veriye dokunmaz; tipte hiçbir yazma
 * metodu olmadığı için kayıt açması ya da değiştirmesi derleme düzeyinde
 * mümkün değildir.
 */
export interface MixedResultReader {
  shared: { listAll: () => Promise<SharedPick[]> }
  picks: { listAll: () => Promise<Pick[]> }
  matches: { listByDate: (date: string) => Promise<Match[]> }
  results: { listByMatchIds: (ids: string[]) => Promise<MatchResult[]> }
}

/** Gün seçimi için bütün paylaşım kayıtları ve dondurulmuş öneriler */
export async function loadMixedResultSource(reader: MixedResultReader): Promise<{ shared: SharedPick[]; picks: Pick[] }> {
  const [shared, picks] = await Promise.all([reader.shared.listAll(), reader.picks.listAll()])
  return { shared, picks }
}

/** Seçilen günün paylaşılan çiftleri ve sonuçları */
export async function loadMixedResultCandidates(
  date: string,
  source: { shared: SharedPick[]; picks: Pick[] },
  reader: MixedResultReader,
): Promise<MixedResultCandidate[]> {
  const matches = await reader.matches.listByDate(date)
  const results = await reader.results.listByMatchIds(matches.map((m) => m.id))
  return mixedResultCandidates({ date, shared: source.shared, picks: source.picks, matches, results: Object.fromEntries(results.map((r) => [r.matchId, r])) })
}
