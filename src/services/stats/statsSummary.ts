import Papa from 'papaparse'
import { AI_DECISIONS, AI_PROVIDERS, decisionLabel } from '../../config/ai'
import { CATEGORIES, getCategory, type CategoryId } from '../../config/categories'
import { BASELINE_COMPUTED_AT, BASELINE_SOURCE, formatBaseline, LEAGUE_BASELINES } from '../../config/leagueBaselines'
import { MAIN_CATEGORY_IDS, MAIN_SCOPE_NOTE, onlyMainCategories } from '../../config/mainCategories'
import type { AiVerdict, Match, MatchResult, Pick, ScoreLine, SharedPick, Thresholds, Upload } from '../../types'
import { toAppDateTime } from '../../utils/date'
import { formatDay, formatNumber, formatPoints, formatRate, shiftDate } from '../../utils/format'
import { monthBounds, monthLabel, monthNotes } from '../../utils/statsMonth'
import { AI_SOURCES, buildLegacyAiStats, buildPreMatchAiStats, MAIN_AI_CATEGORY_IDS, type AiSource, type AiStats } from '../ai/aiStats'
import { hasGoalModel, MODEL_CONFLICT_LIMIT } from '../analysis/goalModel'
import { RELIABILITY_LABELS, SAMPLE_HINT } from '../analysis/reliability'
import { stat } from '../analysis/stat'
import { findActiveShared, sharedPicksOnly } from '../story/shared'
import { buildCompetitionStats, COMPETITION_LABELS } from './competitionStats'
import { buildHt05NoteStats, countHt05, HT05_GROUP_KEYS, HT05_GROUP_LABELS, HT05_NOTE_STATS_NOTE, ht05Share, type Ht05GroupStats } from './ht05NoteStats'
import { buildLeagueCategoryStats, LEAGUE_CATEGORY_MIN_N, type CategoryCell, type GroupCategoryRow } from './leagueCategoryStats'
import { buildLeagueStats, LEAGUE_MAX_ROWS, LEAGUE_MIN_DECIDED, type LeagueRow } from './leagueStats'
import { buildMarginStats, MARGIN_BANDS } from './marginStats'
import { backfillMarket, buildMarketStats } from './marketStats'
import { buildGoalModelSourceStats, buildScoreSourceStats, deriveUnknownSources, MODEL_SOURCE_LABELS } from './modelSourceStats'
import { pickRanks, RANK_BANDS, rankStatsOf } from './rankStats'
import { actualScore, buildScoreStats, MODEL_SCORE_TEXT, SCORE_RULE_NOTE } from './scoreStats'
import { buildStarStats, frozenStars, recomputedNote, STAR_LEVELS } from './starStats'
import { buildStats, decidedBuckets, LOW_SAMPLE_LIMIT, tally, type Tally } from './statsEngine'

// İstatistik sayfasındaki tabloların düz metin (markdown) özeti ve ayrıntılı CSV.
// Yeni bir hesap içermez: sayılar statsEngine, marketStats ve aiStats çıktılarıdır ve
// sayfadaki biçimle (formatRate) yazılır. Metne kişisel veri, takım adı, maç kimliği, ham CSV
// içeriği ya da ayar anahtarı girmez. Tek istisna lig adıdır (ülke · lig): yalnızca
// "Lig bazlı başarı" ve "Lig bazlı ana kategoriler" bölümlerinde yazılır, başka hiçbir bölümde geçmez.
// "Kategori başarısı" ve "Güncel eşikler" dışındaki bütün bölümler yalnızca ana kategorileri
// (config/mainCategories) sayar; diğer kategorilerin kayıtları silinmez, yalnızca bu bölümlere girmez.

export type SummaryScope =
  | { kind: 'all' }
  | { kind: 'last7' }
  | { kind: 'last30' }
  | { kind: 'range'; from: string; to: string }
  /** İstatistik sayfasının ay seçicisinden gelir; düğmelerde yoktur */
  | { kind: 'month'; month: string }

export const SCOPE_OPTIONS: { kind: Exclude<SummaryScope['kind'], 'month'>; label: string }[] = [
  { kind: 'all', label: 'Tümü' },
  { kind: 'last7', label: 'Son 7 gün' },
  { kind: 'last30', label: 'Son 30 gün' },
  { kind: 'range', label: 'Tarih aralığı' },
]

export { frozenStars }

export const AI_GUIDE =
  'Aşağıda futbol istatistik tarama sitemin ölçülmüş sonuçları var. Görevin: sayıları yorumla; (1) hangi kategoriler yeterli örnekle güvenilir sonuç veriyor, (2) hangi farklar gerçek, hangileri küçük örneklem gürültüsü olabilir, (3) hazır yüzde, model ve piyasa karşılaştırmalarından ne çıkıyor, (4) hangi eşik/ayar değişikliklerini denemeye değer buluyorsun ve bunun için kaç sonuç daha gerekir. Kurallar: sayı uydurma, n<20 olan satırlardan kesin sonuç çıkarma, bahis tavsiyesi verme, belirsizliği açıkça söyle, kısa ve maddeli yaz.'

export const NO_DATA_TEXT = 'Henüz sonuçlanmış öneri yok'
/** Sıra tablosu hazır olana dek bölümünde yazan metin */
export const RANK_PENDING_TEXT = 'Sıra tablosu hesaplanıyor…'

/** Kapsamın tarih sınırları (dahil); "Tümü"nde sınır yoktur */
export function scopeBounds(scope: SummaryScope, today: string): { from: string | null; to: string | null } {
  if (scope.kind === 'last7') return { from: shiftDate(today, -6), to: today }
  if (scope.kind === 'last30') return { from: shiftDate(today, -29), to: today }
  if (scope.kind === 'range') return scope.from <= scope.to ? { from: scope.from, to: scope.to } : { from: scope.to, to: scope.from }
  if (scope.kind === 'month') return monthBounds(scope.month)
  return { from: null, to: null }
}

/** Kapsamın adı: "Tümü", "Son 7 gün", …, "Kasım 2026" */
export const scopeLabelOf = (scope: SummaryScope): string =>
  scope.kind === 'month' ? monthLabel(scope.month) : SCOPE_OPTIONS.find((o) => o.kind === scope.kind)!.label

/** Ay kapsamının notları ("5 Ekim'den itibaren", "Ay devam ediyor"); diğer kapsamlarda boş */
export function scopeNotes(scope: SummaryScope, allDates: readonly string[], today: string): string[] {
  if (scope.kind !== 'month') return []
  const first = allDates.length ? allDates.reduce((a, b) => (b < a ? b : a)) : null
  return monthNotes(scope.month, first, today)
}

export const inScope = (date: string, bounds: { from: string | null; to: string | null }): boolean =>
  (bounds.from === null || date >= bounds.from) && (bounds.to === null || date <= bounds.to)

export interface SummaryInput {
  /** Özetin oluşturulduğu an */
  now: Date
  /** Bugün (Europe/Istanbul, YYYY-MM-DD); "son N gün" buna göre hesaplanır */
  today: string
  scope: SummaryScope
  includeGuide: boolean
  /** Tüm dondurulmuş öneriler; kapsam burada uygulanır */
  picks: Pick[]
  /** Önerilerin maç kayıtları (silinmiş olanlar eksik olabilir) */
  matches: Match[]
  /**
   * Önerisi olan günlerin TÜM maç kayıtları (önerisi olmayanlar dahil): kategori içi sıra
   * bunlardan yeniden hesaplanır. Verilmezse matches kullanılır (sıra çoğunlukla doğrulanamaz).
   */
  dayMatches?: Match[]
  /**
   * Önceden hesaplanmış sıralar (rankJob çıktısı, öneri kimliği → sıra). 'pending': hesap sürüyor,
   * bölümde tablo yerine RANK_PENDING_TEXT yazılır. Verilmezse sıra burada, eşzamanlı hesaplanır.
   */
  ranks?: ReadonlyMap<string, number | null> | 'pending'
  /** Girilmiş skorlar (skor tahminleri bölümü ve CSV için); verilmezse o bölüm boş çıkar */
  results?: MatchResult[]
  verdicts: AiVerdict[]
  shared: SharedPick[]
  /**
   * CSV yüklemeleri (yükleme zamanı için). Yalnızca "kaynağı bilinmeyen önerilerin maç kaydına göre
   * dökümü" bilgi satırında kullanılır; verilmezse o satır yazılmaz.
   */
  uploads?: Upload[]
  thresholds: Thresholds
  marketConflictLimit: number
}

const SOURCE_LABELS = { ...Object.fromEntries(AI_PROVIDERS.map((p) => [p.id, p.label])), majority: 'Çoğunluk kararı' } as Record<AiSource, string>

const table = (header: string[], rows: (string | number)[][]): string =>
  [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

/** Sayfadaki "%77,2 · 31 öneri" biçimi; n sonuçlanmış (tuttu + tutmadı) öneridir */
export const rateCell = (t: Tally): string => `${formatRate(t.rate)} · n=${t.decided}`
const lowMark = (t: Tally): string => (t.decided > 0 && t.lowSample ? 'az veri' : '')
/** Kompakt hücre: "%66,7 · n=6*" (* az veri); sonuçlanmış öneri yoksa "—" */
export const bandCell = (t: Tally): string => (t.decided === 0 ? '—' : `${rateCell(t)}${t.lowSample ? '*' : ''}`)
const LOW_SAMPLE_LEGEND = `* az veri: n < ${LOW_SAMPLE_LIMIT}.`
const ALL_CATEGORIES = 'Tüm kategoriler'
/** Gol modeli kalibrasyonunun kapsamı: ana kategorilerden modeli olanlar (2.5 ÜST, KG VAR) */
const GOAL_MODEL_LABELS = MAIN_CATEGORY_IDS.filter(hasGoalModel)
  .map((id) => getCategory(id).label)
  .join(' ve ')
const GOAL_MODEL_ALL = 'Hepsi birlikte'
const signed = (value: number | null): string => (value === null ? '—' : `${value > 0 ? '+' : ''}${formatNumber(value)} puan`)

const unique = <T,>(values: T[]): T[] => [...new Set(values)]

/** Kapsama giren öneriler, kararlar ve paylaşım kayıtları */
export function scopeData(input: Pick_<SummaryInput, 'picks' | 'verdicts' | 'shared' | 'scope' | 'today'>) {
  const bounds = scopeBounds(input.scope, input.today)
  return {
    bounds,
    picks: input.picks.filter((p) => inScope(p.date, bounds)),
    verdicts: input.verdicts.filter((v) => inScope(v.date, bounds)),
    shared: input.shared.filter((r) => inScope(r.date, bounds)),
  }
}

type Pick_<T, K extends keyof T> = { [P in K]: T[P] }

/** "Lig bazlı başarı" bölümünün başlığı; lig adı yalnızca bu bölümde yazılır */
export const LEAGUE_SECTION_TITLE = 'Lig bazlı başarı'
const leagueLabel = (r: LeagueRow): string =>
  r.kind === 'league'
    ? r.name.replaceAll('|', '/')
    : r.kind === 'other'
      ? `Diğer ligler (${r.leagues} lig, ${r.tally.decided} öneri)`
      : r.kind === 'unknown'
        ? 'Bilinmiyor (maç kaydı yok)'
        : 'Tüm ligler'

/** "Lig bazlı ana kategoriler" bölümlerinin başlığı (kapsam adı tire ile eklenir); lig adı bu bölümlerde de yazılır */
export const LEAGUE_CATEGORY_SECTION_TITLE = 'Lig bazlı ana kategoriler'
const LEAGUE_CATEGORY_SCOPES = { all: 'Tüm öneriler', shared: 'Paylaşılanlar' } as const

/** "n / tutan · %x [%lo – %hi] · m maç"; n < 20 ise yüzde ve aralık yerine "az veri"; öneri yoksa "—" */
const leagueCategoryCell = (c: CategoryCell): string =>
  c.decided === 0
    ? '—'
    : c.lowSample || !c.interval
      ? `${c.decided} / ${c.won} · ${c.matches} maç · az veri`
      : `${c.decided} / ${c.won} · ${formatRate(c.rate)} [${formatRate(c.interval.low)} – ${formatRate(c.interval.high)}] · ${c.matches} maç`
const gapCell = (c: CategoryCell): string => (c.baselineGap === null ? '—' : `${formatPoints(c.baselineGap)} puan`)

/** "Lig bazlı ana kategoriler — <kapsam>" bölümü: grup tablosu, grup üyeliği, lig tablosu, hücre sayımı, not */
function leagueCategorySection(scope: keyof typeof LEAGUE_CATEGORY_SCOPES, picks: Pick[], matches: Match[]): string[] {
  const out = [`## ${LEAGUE_CATEGORY_SECTION_TITLE} — ${LEAGUE_CATEGORY_SCOPES[scope]}`, '']
  const s = buildLeagueCategoryStats(picks, matches)
  if (s.total.decided === 0) return [...out, 'Bu kapsamda ana kategorilerde sonuçlanmış öneri yok.', '']
  const labels = MAIN_CATEGORY_IDS.map((id) => getCategory(id).label)
  const name = (text: string) => text.replaceAll('|', '/')
  const groupRow = (g: GroupCategoryRow) => [g.label, g.leagues.length, g.decided, g.matches, ...MAIN_CATEGORY_IDS.map((id) => leagueCategoryCell(g.cells[id]))]
  out.push(
    `Ana kategorilerde ${s.total.decided} sonuçlanmış öneri, ${s.total.matches} benzersiz maç, ${s.leagues.length} lig.`,
    '',
    '### Gruplar',
    '',
    table(['Grup', 'Lig', 'Sonuçlanan', 'Maç', ...labels], [...s.groups.map(groupRow), ...(s.unknown ? [groupRow(s.unknown)] : []), groupRow(s.total)]),
    '',
    'Gruptaki ligler (sonuçlanmış öneri):',
    ...s.groups.map((g) => `- ${g.label}: ${g.leagues.map((l) => `${name(l.name)} (${l.decided})`).join(', ') || '—'}`),
    '',
    '### Ligler',
    '',
    table(
      ['Lig', 'Sonuçlanan', 'Maç', ...labels, 'Taban KG VAR', 'Taban 2.5 ÜST', 'Fark KG VAR (bizim − taban)', 'Fark 2.5 ÜST (bizim − taban)'],
      s.leagues.map((l) => [
        name(l.name),
        l.decided,
        l.matches,
        ...MAIN_CATEGORY_IDS.map((id) => leagueCategoryCell(l.cells[id])),
        l.baseline ? formatBaseline(l.baseline.btts) : '—',
        l.baseline ? formatBaseline(l.baseline.over25) : '—',
        gapCell(l.cells.btts),
        gapCell(l.cells.over25),
      ]),
    ),
    '',
    `Hücre sayımı: ${s.cellCounts.cells} lig hücresi (${s.leagues.length} lig × ${MAIN_CATEGORY_IDS.length} kategori); sonuçlanmış önerisi olan ${s.cellCounts.withData}, n ≥ ${LEAGUE_CATEGORY_MIN_N} olan ${s.cellCounts.comparable}, taban farkı yazılan ${s.cellCounts.baselineGaps}.`,
    '',
    `Yalnızca sabit ana kategoriler (${labels.join(', ')}) ve sonuçlanmış öneriler. Lig = ülke · lig adı (önerinin maç kaydından); sonuçlanmış öneri sayısına göre azalan sırada, en az 1 sonuçlanmış önerisi olan tüm ligler (sınır ve "Diğer ligler" toplaması yok). Hücre: sonuçlanan / tutan · başarı [Wilson %95] · benzersiz maç. n < ${LEAGUE_CATEGORY_MIN_N} hücrelerde yüzde, aralık ve taban farkı yazılmaz ("az veri"). Çok sayıda lig ve kategori karşılaştırıldığı için en iyi/en kötü görünen hücreler şansa bağlı olabilir; n<50 satırlardan sonuç çıkarılmamalı. Aynı maçın önerileri bağımsız değildir. Gruplar sabit listedir, veriye göre değişmez; listede olmayan lig "Diğer yetişkin ligler"dedir. Taban: ligin geçmiş sezonlardaki tüm maçlarında KG VAR / 2.5 ÜST oranı (${BASELINE_SOURCE}; hesap: ${formatDay(BASELINE_COMPUTED_AT)}; sezonlar: ${LEAGUE_BASELINES.map((b) => `${name(b.league)} ${b.seasons}`).join(', ')}). Fark = bizim − taban, puan; yalnızca n ≥ ${LEAGUE_CATEGORY_MIN_N} olan KG VAR ve 2.5 ÜST hücrelerinde. İY 0.5 ÜST için taban yok.`,
    '',
  )
  return out
}

const RANK_SECTION_TITLE = 'Sıraya göre başarı (yeniden hesaplanmış ve doğrulanmış sıra)'

/** "Sıraya göre başarı" bölümünün gövdesi (başlıksız satırlar); hesap sürüyorsa yer tutucu */
function rankSectionBody(picks: Pick[], ranks: ReadonlyMap<string, number | null> | 'pending'): string[] {
  if (ranks === 'pending') return [RANK_PENDING_TEXT]
  const stats = rankStatsOf(picks, ranks)
  const all = stats.rows.find((r) => r.key === 'all')
  if (!all) return [`Sırası doğrulanabilen öneri yok (sırası doğrulanamayan: ${stats.unverified}).`]
  return [
    'Kategori içi sıra bandına göre (her hücre: başarı · n):',
    '',
    table(['Kategori', ...RANK_BANDS.map((b) => b.label)], stats.rows.map((r) => [r.key === 'all' ? ALL_CATEGORIES : getCategory(r.key).label, ...r.bands.map(bandCell)])),
    '',
    `${LOW_SAMPLE_LEGEND} Sıra öneri kaydında saklanmaz; o günün maç kayıtlarından, önerinin kayıtlı eşiğiyle yeniden hesaplandı ve kayıtlı yüzdeyle doğrulandı (${stats.verified} / ${picks.length} öneri). Sırası doğrulanamayan: ${stats.unverified} (maç kaydı silinmiş, yüzdesi değişmiş ya da yeniden hesapta listede çıkmayan); bunlar hiçbir banda girmez. O günün başka bir maçı dondurmadan sonra eklendiyse, silindiyse ya da düzenlendiyse sıra birkaç basamak kaymış olabilir. Yalnızca eşiği geçen ilk 15 dondurulduğu için 16 ve sonrası ölçülemez. "${ALL_CATEGORIES}" satırı: ${all.bands.reduce((sum, t) => sum + t.decided, 0)} sonuçlanmış öneri, ${stats.decidedMatches} benzersiz maç; aynı maçın önerileri bağımsız değildir ve kategoriler farklı taban başarıya sahiptir.`,
  ]
}

/**
 * Yer tutuculu özete (ranks: 'pending') hazır sıra tablosunu yerleştirir; sonuç, özetin sıralarla
 * baştan üretilmiş hâliyle aynıdır. Özetin geri kalanı yeniden hesaplanmaz. picks: tüm öneriler
 * (kapsam burada uygulanır, özetteki gibi).
 */
export function fillRankSection(pendingText: string, input: Pick_<SummaryInput, 'picks' | 'scope' | 'today'>, ranks: ReadonlyMap<string, number | null>): string {
  const scoped = onlyMainCategories(scopeData({ ...input, verdicts: [], shared: [] }).picks)
  return pendingText.replace(`## ${RANK_SECTION_TITLE}\n\n${RANK_PENDING_TEXT}\n`, () => `## ${RANK_SECTION_TITLE}\n\n${rankSectionBody(scoped, ranks).join('\n')}\n`)
}

/** Analiz için düz metin (markdown) özet. */
export function buildStatsSummary(input: SummaryInput): string {
  const { bounds, picks: allPicks, verdicts, shared } = scopeData(input)
  // Kategori başarısı tüm kategorileri, diğer bütün bölümler yalnızca ana kategorileri sayar.
  const categoryStats = buildStats(allPicks)
  const picks = onlyMainCategories(allPicks)
  const stats = buildStats(picks)
  const { overall } = stats
  const scopeLabel = scopeLabelOf(input.scope)
  const notes = scopeNotes(input.scope, input.picks.map((p) => p.date), input.today)
  const created = toAppDateTime(input.now)
  const dates = unique(picks.map((p) => p.date)).sort()

  const out: string[] = []
  if (input.includeGuide) out.push(AI_GUIDE, '')
  out.push('# GOL LAZIM istatistik özeti', '')
  out.push(
    `- Oluşturulma: ${formatDay(created.date)} ${created.time} (Europe/Istanbul)`,
    `- Kapsam: ${scopeLabel}${bounds.from && bounds.to ? ` (${formatDay(bounds.from)} – ${formatDay(bounds.to)})` : ''}${notes.length ? `; ${notes.join('; ')}` : ''}. ${MAIN_SCOPE_NOTE}`,
  )
  if (overall.decided === 0) {
    out.push(`- Dondurulmuş öneri: ${overall.total}`, '', `${NO_DATA_TEXT}.`)
    return out.join('\n')
  }
  out.push(
    `- Veri olan günler: ${dates.length} (${formatDay(dates[0])} – ${formatDay(dates[dates.length - 1])})`,
    `- Benzersiz maç: ${stats.matches.total} (en az bir önerisi sonuçlanan: ${stats.matches.decided})`,
    `- Dondurulmuş öneri: ${overall.total}`,
    `- Sonuçlanmış öneri (tuttu + tutmadı): ${overall.decided} (tutan ${overall.won}, tutmayan ${overall.lost})`,
    `- Değerlendirilemedi: ${overall.void}`,
    `- Bekliyor: ${overall.pending}`,
    `- Genel başarı: ${formatRate(overall.rate)}`,
    '',
    `Başarı oranı = tutan / (tutan + tutmayan). "Değerlendirilemedi" ve "bekliyor" orana girmez. n = sonuçlanmış öneri sayısı. "az veri": n < ${LOW_SAMPLE_LIMIT}. Aynı maç birden çok kategoride önerilebilir; her öneri ayrı sayılır.`,
    '',
  )

  out.push('## Güncel eşikler', '')
  out.push(table(['Kategori', 'Eşik'], CATEGORIES.map((c) => [c.label, `%${input.thresholds[c.id] ?? c.defaultThreshold}`])))
  out.push('', 'Öneriler, dondurulduğu andaki eşiklerle kaydedilir.', '')

  out.push('## Kategori başarısı', '')
  out.push(
    table(
      ['Kategori', 'Sonuçlanan', 'Tutan', 'Başarı', 'Az veri', 'Değerlendirilemedi', 'Bekliyor'],
      categoryStats.byCategory.map((b) => [getCategory(b.key).label, b.tally.decided, b.tally.won, formatRate(b.tally.rate), lowMark(b.tally), b.tally.void, b.tally.pending]),
    ),
    '',
  )

  const competitions = buildCompetitionStats(picks, input.matches)
  out.push('## Lig türüne göre başarı', '')
  out.push(
    table(
      ['Tür', 'Sonuçlanan', 'Tutan', 'Başarı', 'Az veri', ...MAIN_CATEGORY_IDS.map((id) => getCategory(id).label), 'Hazır ort.', 'Fark (gerçekleşen − hazır)', 'Beklenen (yaklaşık)', 'Düzeltilmiş fark (yaklaşık)'],
      competitions.map((r) => [
        r.key === 'all' ? 'Tüm türler' : COMPETITION_LABELS[r.key],
        r.tally.decided,
        r.tally.won,
        formatRate(r.tally.rate),
        lowMark(r.tally),
        ...r.main.map(bandCell),
        formatRate(r.ready),
        signed(r.gap),
        formatRate(r.expected),
        signed(r.adjustedGap),
      ]),
    ),
    '',
    `${LOW_SAMPLE_LEGEND} Ana kategori hücreleri: başarı · n. Tür öneride saklanmaz; maçın ülke / lig adından ve takım adlarından türetilir (öncelik: gençlik > rezerv > milli takım > kupa > lig) ve yanlış sınıflanmış lig olabilir. Türe düşen benzersiz lig ve önerili maç: ${competitions
      .flatMap((r) => (r.key === 'all' ? [] : [`${COMPETITION_LABELS[r.key]} ${r.leagues} lig, ${r.matches} maç`]))
      .join('; ')}. Hazır ort.: sonuçlanmış önerilerin dondurma anındaki yüzdesinin ortalaması. Beklenen: türün her sonuçlanmış önerisine kendi kategorisinin bu kapsamdaki genel başarısı verilerek bulunan ortalama; düzeltilmiş fark = gerçekleşen − beklenen, türün kategori karışımından arındırılmış farkıdır. Yaklaşıktır: kategori başarısı türün kendi önerilerini de içerir; büyük tür sıfıra yaklaşır. Aynı maçın önerileri bağımsız değildir.`,
    '',
  )

  out.push(`## ${LEAGUE_SECTION_TITLE}`, '')
  out.push(
    table(
      ['Lig', 'Sonuçlanan', 'Tutan', 'Başarı', '%95 aralık', 'Az veri', 'Hazır ort.', 'Fark (gerçekleşen − hazır)', 'Beklenen (yaklaşık)', 'Düzeltilmiş fark (yaklaşık)', 'Maç'],
      buildLeagueStats(picks, input.matches).map((r) => [
        leagueLabel(r),
        r.tally.decided,
        r.tally.won,
        formatRate(r.tally.rate),
        r.interval ? `${formatRate(r.interval.low)} – ${formatRate(r.interval.high)}` : '—',
        lowMark(r.tally),
        formatRate(r.ready),
        signed(r.gap),
        formatRate(r.expected),
        r.tally.lowSample ? '—' : signed(r.adjustedGap),
        r.matches,
      ]),
    ),
    '',
    `Lig = ülke · lig adı (önerinin maç kaydından); sonuçlanmış öneri sayısına göre azalan sırada. Kendi satırını alan ligler: en az ${LEAGUE_MIN_DECIDED} sonuçlanmış önerisi olan en çok ${LEAGUE_MAX_ROWS} lig; kalanı "Diğer ligler" satırındadır. Maç: önerisi olan benzersiz maç. Çok sayıda lig karşılaştırıldığı için en iyi/en kötü görünen ligler şansa bağlı olabilir; n<50 satırlardan sonuç çıkarılmamalı. Aralık Wilson %95; aynı maçın önerileri bağımsız değildir. Hazır ort., beklenen ve düzeltilmiş fark "Lig türüne göre başarı" tablosundaki yöntemle hesaplanır. Düzeltilmiş fark yaklaşıktır: kategori başarısı ligin kendi önerilerini de içerir; büyük lig sıfıra yaklaşır. "az veri" (n < ${LOW_SAMPLE_LIMIT}) satırlarında düzeltilmiş fark yazılmaz (—).`,
    '',
  )

  out.push(...leagueCategorySection('all', picks, input.matches), ...leagueCategorySection('shared', sharedPicksOnly(picks, shared), input.matches))

  out.push('## Veri güvenilirliğine göre başarı', '')
  out.push(
    table(
      ['Güvenilirlik', 'Sonuçlanan', 'Tutan', 'Başarı', 'Az veri'],
      decidedBuckets(stats.byReliability).map((b) => [RELIABILITY_LABELS[b.key], b.tally.decided, b.tally.won, formatRate(b.tally.rate), lowMark(b.tally)]),
    ),
    '',
    `Güvenilirlik, önerinin dondurulduğu andaki rozettir; kartta "en az N saha maçı (tahmini)" olarak yazan örnekleme göre belirlenir (Düşük: 8'den az, Orta: 8–15, Yüksek: 16+). Sonuçlanmış önerisi olmayan seviye yazılmaz. ${SAMPLE_HINT}`,
    '',
  )

  out.push(...htScorelessSection(allPicks, input.picks, sharedPicksOnly(allPicks, shared), input.results), '')

  const stars = buildStarStats(picks)
  out.push('## Yıldız sayısına göre başarı', '')
  if (stars.byCategory.length === 0) out.push('Yıldızı bulunabilen öneri yok.', '')
  else {
    out.push(
      table(
        ['Yıldız', 'Sonuçlanan', 'Tutan', 'Başarı', 'Az veri'],
        stars.byStars.map((b) => [`${b.key} yıldız`, b.tally.decided, b.tally.won, formatRate(b.tally.rate), lowMark(b.tally)]),
      ),
      '',
      'Kategori bazında (her hücre: başarı · n):',
      '',
      table(['Kategori', ...STAR_LEVELS.map((s) => `${s} yıldız`)], stars.byCategory.map((row) => [getCategory(row.key).label, ...row.byStars.map(rateCell)])),
      '',
    )
  }
  out.push(
    [
      'Yıldız, önerinin dondurulduğu anda kartta görünen değerdir.',
      recomputedNote(stars) && `${recomputedNote(stars)}: yıldız kaydı eklenmeden önce dondurulmuş önerilerde yıldız, kayıtlı yüzde, güvenilirlik ve model çelişkisinden analizdeki kuralla yeniden bulundu.`,
      stars.missing > 0 && `${stars.missing} eski öneride (güvenilirliği kayıtlı olmayan) yıldız bulunamadığı için bu tablolara girmez.`,
    ]
      .filter(Boolean)
      .join(' '),
    '',
  )

  out.push(`## ${RANK_SECTION_TITLE}`, '', ...rankSectionBody(picks, input.ranks ?? pickRanks(picks, input.dayMatches ?? input.matches)), '')

  const margins = buildMarginStats(picks)
  const allMarginRow = margins.rows.find((r) => r.key === 'all')
  out.push('## Eşik üstü puana göre başarı', '')
  if (!allMarginRow) out.push('Eşiğiyle karşılaştırılabilen öneri yok.', '')
  else {
    out.push(
      'Eşik üstü puan = dondurma anındaki hazır yüzde − dondurma anındaki eşik; bantlar alt sınırı içerir, üst sınırı içermez (her hücre: başarı · n):',
      '',
      table(
        ['Kategori', 'Eşik', ...MARGIN_BANDS.map((b) => b.label)],
        margins.rows.map((r) => [r.key === 'all' ? ALL_CATEGORIES : getCategory(r.key).label, r.key === 'all' ? '—' : r.thresholds.map((t) => `%${t}`).join(', '), ...r.bands.map(bandCell)]),
      ),
      '',
      `Eşik ${margins.raised.map((r) => `+${r.step}`).join(' / ')} olsaydı (${ALL_CATEGORIES.toLocaleLowerCase('tr')}): ${margins.raised.map((r) => `+${r.step}: ${bandCell(r.tally)}`).join('; ')}`,
      '',
      `${LOW_SAMPLE_LEGEND} "Eşik" sütunu önerilerin dondurulduğu andaki eşiğidir.${margins.below > 0 ? ` ${margins.below} önerinin yüzdesi kayıtlı eşiğinin altında; tabloya girmez.` : ''} "${ALL_CATEGORIES}" satırı: ${allMarginRow.bands.reduce((sum, t) => sum + t.decided, 0)} sonuçlanmış öneri, ${margins.decidedMatches} benzersiz maç; aynı maçın önerileri bağımsız değildir ve kategoriler farklı taban başarıya sahiptir. "Eşik +N olsaydı" satırı eşik değişikliği önerisi değildir, yalnızca kalan önerilerin başarısıdır; eşiği düşürmek simüle edilemez çünkü eşik altı maçlar dondurulmuyor.`,
      '',
    )
  }

  const daily = stats.daily.slice(-14)
  out.push(`## Günlük sonuçlar${stats.daily.length > daily.length ? ' (son 14 gün)' : ''}`, '')
  out.push(table(['Gün', 'Genel başarı', 'Sonuçlanan', 'Tutan', 'Dondurulmuş öneri'], daily.map((b) => [formatDay(b.key), formatRate(b.tally.rate), b.tally.decided, b.tally.won, b.tally.total])), '')

  out.push('## Kalibrasyon: hazır yüzde ve gol modeli', '')
  if (!stats.goalModel) out.push('Model yüzdesi kayıtlı öneri yok.', '')
  else {
    out.push(
      table(
        ['Kategori', 'Hazır ort.', 'Model ort.', 'Gerçekleşen', 'Ort. fark (hazır − model)'],
        stats.goalModel.calibration.map((r) => [r.key === 'all' ? GOAL_MODEL_ALL : getCategory(r.key).label, formatRate(r.ready), formatRate(r.model), rateCell(r.tally), signed(r.gap)]),
      ),
      '',
      table(['Model çelişkisi', 'Başarı'], stats.goalModel.byConflict.map((b) => [b.key === 'conflict' ? 'Çelişkili' : 'Çelişkisiz', rateCell(b.tally)])),
      '',
      `${GOAL_MODEL_LABELS} önerilerinden model yüzdesi dondurulmuş olanlar. Model çelişkisi: hazır yüzde ile model arasında ${MODEL_CONFLICT_LIMIT} puandan fazla fark. Ortalamalar sonuçlanmış öneriler üzerindendir.${
        stats.goalModel.withoutModel > 0 ? ` ${stats.goalModel.withoutModel} önerinin model yüzdesi kayıtlı değil; tabloya girmez.` : ''
      }`,
      '',
    )
  }

  const modelSources = buildGoalModelSourceStats(picks)
  if (modelSources) {
    const derived = deriveUnknownSources(picks, input.matches, input.uploads)
    out.push(
      `Model kaynağına göre (${GOAL_MODEL_LABELS} birlikte; son üç sütun: başarı · n):`,
      '',
      table(
        ['Model kaynağı', 'Hazır ort.', 'Model ort.', 'Gerçekleşen', 'Çelişkisiz', 'Çelişkili'],
        modelSources.rows.map((r) => [MODEL_SOURCE_LABELS[r.key], formatRate(r.ready), formatRate(r.model), bandCell(r.tally), r.clear ? bandCell(r.clear) : '—', r.conflict ? bandCell(r.conflict) : '—']),
      ),
      '',
      ...(derived && derived.total > 0
        ? [
            `Kaynağı bilinmeyen ${derived.total} önerinin maç kaydına göre dökümü (türetme, kayıt değil): xG ${derived.xg}, ort. gol ${derived.avgGoals}, doğrulanamayan ${derived.unverified}. Türetme yalnızca maç kaydı duruyorsa, düzenlenmemişse, CSV'si dondurmadan sonra yenilenmemişse ve yeniden hesaplanan Model % kayıtlıyla aynıysa yapılır; kayda yazılmaz ve tabloyu değiştirmez.`,
            '',
          ]
        : []),
      `${LOW_SAMPLE_LEGEND} Model kaynağı, öneri dondurulurken kayda yazılır: xG = iki takımın maç öncesi xG'si; ort. gol = xG olmadığı için maç başı gol ortalaması (daha zayıf yöntem; KG Var'da kullanılmaz); model yok = ikisi de yok, model hesaplanamadı (çelişki ölçülemez). "Bilinmiyor": kaynak kaydı eklenmeden önce dondurulmuş, model yüzdesi kayıtlı öneriler; hiçbir kaynağa karıştırılmaz.${
        modelSources.unknownWithoutModel > 0 ? ` Ne kaynağı ne model yüzdesi kayıtlı olan ${modelSources.unknownWithoutModel} eski öneri bu tabloya girmez.` : ''
      }`,
      '',
    )
  }

  const market = buildMarketStats(backfillMarket(picks, input.matches, input.marketConflictLimit))
  out.push('## Kalibrasyon: hazır yüzde ve piyasa', '')
  if (!market) out.push('Piyasa yüzdesi olan öneri yok.', '')
  else {
    out.push(
      table(
        ['Kategori', 'Hazır ort.', 'Piyasa ort.', 'Gerçekleşen', 'Çelişkisiz', 'Çelişkili', 'Oran yok'],
        market.rows.map((r) => [r.key === 'all' ? 'Hepsi birlikte' : getCategory(r.key).label, formatRate(r.ready), formatRate(r.market), rateCell(r.tally), rateCell(r.clear), rateCell(r.conflict), r.noOdds]),
      ),
      '',
      `Piyasa yüzdesi: iki yönlü oranın marjdan arındırılmış olasılığı. Çelişkili: hazır yüzde ile piyasa arasında en az ${input.marketConflictLimit} puan fark. ${market.backfilled} önerinin piyasa yüzdesi dondurma anında kayıtlı değildi; maç kaydındaki oranlardan geriye dönük hesaplandı.${
        market.unknown > 0 ? ` ${market.unknown} öneri, maç kaydı silindiği için hesaplanamadı ve tabloya girmez.` : ''
      }`,
      '',
    )
  }

  // "Kalibrasyon: Taraf & Gol" yazılmaz: Taraf & Gol ana kategori değildir, bölüm her zaman boş kalırdı
  // (hesap statsEngine.sideGoals ve modelSourceStats'ta durur).

  // Kategori bazlı kararlar ile eski maç geneli kararlar ayrı tablolardadır; aynı orana karışmaz.
  const aiTables = (stats: AiStats, unit: string): string[] => [
    table(['Kaynak', `Kararı kayıtlı ${unit}`, 'Onayladığı (Güçlü / Orta) önerilerde başarı'], AI_SOURCES.map((s) => [SOURCE_LABELS[s], stats.units[s], rateCell(stats.approved[s])])),
    '',
    table(['Karar', ...AI_SOURCES.map((s) => SOURCE_LABELS[s])], stats.byDecision.map((row) => [decisionLabel(row.decision), ...AI_SOURCES.map((s) => rateCell(row.tallies[s]))])),
    '',
  ]
  // İstatistik sayfasındaki kartla aynı hesap: yalnızca maç başlamadan önce kaydedilmiş kararlar.
  const aiCategory = buildPreMatchAiStats(picks, verdicts, input.matches, MAIN_AI_CATEGORY_IDS)
  out.push('## Yapay zekâ kararlarının başarısı: kategori bazlı kararlar', '')
  if (!aiCategory) out.push('Kayıtlı kategori bazlı yapay zekâ kararı yok.', '')
  else {
    out.push(
      ...aiTables(aiCategory, 'öneri (maç + kategori)'),
      `Burada yalnızca şu kategorilerin kararları ölçülür: ${MAIN_AI_CATEGORY_IDS.map((id) => getCategory(id).label).join(', ')}. Her karar yalnızca o maçın o kategorideki dondurulmuş önerisinin sonucuyla ölçülür. Çoğunluk kararı: o kategoride karar veren yapay zekâların yarısından fazlasının aynı seviyede verdiği karar (ortalama alınmaz). Yalnızca maç başlamadan önce kaydedilmiş kararlar ölçülür; bu yüzden hariç kalan karar (yapay zekâ + maç + kategori): ${aiCategory.excluded.late + aiCategory.excluded.noKickoff}.`,
      '',
    )
  }
  const aiLegacy = buildLegacyAiStats(picks, verdicts)
  out.push('## Yapay zekâ kararlarının başarısı: maç geneli kararlar (eski)', '')
  if (!aiLegacy) out.push('Kayıtlı maç geneli (eski) yapay zekâ kararı yok.', '')
  else {
    out.push(
      ...aiTables(aiLegacy, 'maç'),
      'Kategori bazlı karara geçilmeden önceki kayıtlar: karar maçın tümüne aittir ve o maçın ana kategorilerdeki dondurulmuş önerilerinin sonucuyla ölçülür. Bu tablo kategori bazlı kararlarla karıştırılmaz. Çoğunluk kararı: karar veren yapay zekâların (o günlerde çoğunlukla iki) yarısından fazlasının aynı seviyede verdiği karar.',
      '',
    )
  }

  const sharedPicks = sharedPicksOnly(picks, shared)
  const sharedStats = buildStats(sharedPicks)
  out.push('## Paylaşılan ve tüm öneriler', '')
  out.push(
    table(
      ['Kategori', 'Tüm öneriler', 'Paylaşılanlar'],
      [
        ...stats.byCategory.map((b) => [getCategory(b.key).label, rateCell(b.tally), rateCell(sharedStats.byCategory.find((s) => s.key === b.key)?.tally ?? tally([]))]),
        ['Genel', rateCell(overall), rateCell(sharedStats.overall)],
      ],
    ),
    '',
    'Paylaşılan: indirilen bir kategori Story görselinde yer alan öneri.',
    '',
  )

  const scores = buildScoreStats({ matches: input.matches.filter((m) => inScope(m.date, bounds)), results: input.results ?? [], verdicts })
  out.push('## Skor tahminleri (deney)', '')
  out.push(
    table(
      ['Kaynak', 'Tam skor', 'Sonuç (1/X/2)', 'Toplam gol ort. hata', 'n', 'Az veri'],
      scores.rows.map((r) => [r.label, formatRate(r.exact), formatRate(r.outcome), r.totalGoalsError === null ? '—' : formatNumber(r.totalGoalsError), r.n, r.n > 0 && r.lowSample ? 'az veri' : '']),
    ),
    '',
    `Kapsamda skoru girilmiş ${scores.scored} maç. Yalnızca skoru girilmiş ve o kaynağın tahmini olan maçlar sayılır. Model: ${MODEL_SCORE_TEXT}. Referanslar (her maçta aynı skor) skoru girilmiş tüm maçlarda ölçülür.${
      scores.late > 0 ? ` ${scores.late} yapay zekâ tahmini maç başladıktan sonra kaydedildiği için sayılmadı.` : ''
    } ${SCORE_RULE_NOTE}`,
    '',
  )
  const scoreSources = buildScoreSourceStats(input.matches.filter((m) => inScope(m.date, bounds)), input.results ?? [])
  if (scoreSources.length > 0) {
    out.push(
      'Modelin kaynağına göre:',
      '',
      table(
        ['Kaynak', 'Tam skor', 'Sonuç (1/X/2)', 'Toplam gol ort. hata', 'n'],
        scoreSources.map((r) => [r.label, formatRate(r.exact), formatRate(r.outcome), r.totalGoalsError === null ? '—' : formatNumber(r.totalGoalsError), `${r.n}${r.lowSample ? '*' : ''}`]),
      ),
      '',
      `${LOW_SAMPLE_LEGEND} Kaynak, maç ilk "tamamlandı" kaydedilirken alınan anlık görüntüde kayıtlıdır; satırların toplamı yukarıdaki "Model" satırıdır.`,
      '',
    )
  }

  const matchIds = unique(picks.map((p) => p.matchId))
  const records = input.matches.filter((m) => matchIds.includes(m.id))
  const lacks = (test: (m: Match) => boolean) => records.filter(test).length
  const positive = (m: Match, field: Parameters<typeof stat>[1]) => (stat(m, field) ?? 0) > 0
  out.push('## Veri kısıtları', '')
  out.push(
    `- Değerlendirilemeyen öneri: ${overall.void}`,
    `- Sonuçlanmış önerisi ${LOW_SAMPLE_LIMIT}'den az olan kategori: ${stats.byCategory.filter((b) => b.tally.lowSample).length} / ${stats.byCategory.length}`,
    `- Maç kaydı duran maç: ${records.length} / ${matchIds.length}`,
    `- Bunlardan 1X2 oranı eksik: ${lacks((m) => !(positive(m, 'oddsHome') && positive(m, 'oddsDraw') && positive(m, 'oddsAway')))}`,
    `- 2.5 Alt/Üst oranı eksik: ${lacks((m) => !(positive(m, 'oddsOver25') && positive(m, 'oddsUnder25')))}`,
    `- Maç öncesi xG eksik: ${lacks((m) => !(positive(m, 'homeXg') && positive(m, 'awayXg')))}`,
    `- Güvenilirlik "Düşük" olan sonuçlanmış öneri: ${stats.byReliability.find((b) => b.key === 'low')?.tally.decided ?? 0} / ${overall.decided}`,
  )
  return out.join('\n')
}

export const DETAIL_CSV_COLUMNS = [
  'tarih',
  'kategori',
  'ev_sahibi',
  'deplasman',
  'lig',
  'hazir_yuzde',
  'model_yuzde',
  'piyasa_yuzde',
  'yildiz',
  'guvenilirlik',
  ...AI_PROVIDERS.map((p) => `ai_${p.id}`),
  'paylasildi',
  'sonuc',
  'mac_skoru',
  'model_skor',
  ...AI_PROVIDERS.map((p) => `ai_${p.id}_skor`),
] as const

const OUTCOME_TEXT = { won: 'tuttu', lost: 'tutmadı', void: 'değerlendirilemedi' } as const

/**
 * Ayrıntılı maç tablosu: skoru girilmiş her dondurulmuş öneri için bir satır
 * (tuttu / tutmadı / değerlendirilemedi; bekleyenler girmez). Kayıtta olmayan
 * alan boş bırakılır.
 */
const scoreText = (score: ScoreLine | null | undefined): string => (score ? `${score.home}-${score.away}` : '')

export function buildDetailRows(
  input: Pick_<SummaryInput, 'picks' | 'matches' | 'results' | 'verdicts' | 'shared' | 'scope' | 'today' | 'marketConflictLimit'>,
): string[][] {
  const { picks, verdicts, shared } = scopeData(input)
  const matchById = new Map(input.matches.map((m) => [m.id, m]))
  const resultById = new Map((input.results ?? []).map((r) => [r.matchId, r]))
  const filled = backfillMarket(picks, input.matches, input.marketConflictLimit).picks
  const order = (id: CategoryId) => CATEGORIES.findIndex((c) => c.id === id)
  return filled
    .filter((p): p is Pick & { outcome: keyof typeof OUTCOME_TEXT } => p.outcome !== 'pending')
    .sort((a, b) => a.date.localeCompare(b.date) || order(a.categoryId) - order(b.categoryId) || b.percent - a.percent || a.matchId.localeCompare(b.matchId))
    .map((p) => {
      const match = matchById.get(p.matchId)
      const stars = frozenStars(p)
      const verdictOf = (provider: string) => verdicts.find((v) => v.matchId === p.matchId && v.provider === provider)
      // Yeni cevaplarda hücre, önerinin KENDİ kategorisinin kararıdır (karar istenmeyen kategorilerde
      // ve cevapsız kategoride boş). Eski cevaplarda maç geneli karar yazılır.
      const verdict = (provider: string) => {
        const found = verdictOf(provider)
        const decision = found?.byCategory ? found.byCategory[p.categoryId] : found?.decision
        return decision ? decisionLabel(decision) : ''
      }
      // Maç başladıktan sonra kaydedilen skor tahmini ölçüme girmediği için burada da boş kalır.
      const aiScore = (provider: string) => {
        const found = verdictOf(provider)
        return found && !found.scoreLate ? scoreText(found.score) : ''
      }
      return [
        p.date,
        getCategory(p.categoryId).label,
        match?.home ?? '',
        match?.away ?? '',
        match?.league ?? '',
        String(p.percent),
        p.secondPercent != null ? String(p.secondPercent) : '',
        typeof p.marketPercent === 'number' ? String(p.marketPercent) : '',
        stars === null ? '' : String(stars),
        p.reliability ? RELIABILITY_LABELS[p.reliability] : '',
        ...AI_PROVIDERS.map((provider) => verdict(provider.id)),
        findActiveShared(shared, p.date, p.categoryId, p.matchId) ? 'evet' : 'hayır',
        OUTCOME_TEXT[p.outcome],
        scoreText(actualScore(resultById.get(p.matchId))),
        scoreText(match?.scoreSnapshot?.best),
        ...AI_PROVIDERS.map((provider) => aiScore(provider.id)),
      ]
    })
}

/** Ayrıntılı maç tablosunun CSV metni (başlık satırıyla). */
export const buildDetailCsv = (input: Parameters<typeof buildDetailRows>[0]): string =>
  Papa.unparse({ fields: [...DETAIL_CSV_COLUMNS], data: buildDetailRows(input) })

export const summaryFileName = (today: string): string => `gollazim-istatistik-ozeti-${today}.txt`
export const detailFileName = (today: string): string => `gollazim-oneriler-${today}.csv`

/** AI kararlarının etiketleri (CSV'yi okuyanlar için) */
export const AI_DECISION_LABELS = AI_DECISIONS.map((d) => d.label)

/**
 * "İY 0.5 ÜST tutmadığında 2. yarı" bölümü (istatistik sayfasındaki blok): tüm İY 0.5 ÜST önerileri ve (*) notu
 * satırları, Tümü ve Paylaşılan için. scoped: kapsamdaki (tarih) öneriler; all: (*) koşulu için TÜM dondurulmuş öneriler.
 */
function htScorelessSection(scoped: Pick[], all: Pick[], sharedScoped: Pick[], results: MatchResult[] | undefined): string[] {
  const out = ['## İY 0.5 ÜST tutmadığında 2. yarı', '']
  if (!results) return [...out, 'Skor verisi yok.']
  const header = ['Satır', 'Kapsamdaki maç', 'İY 0.5 ÜST tuttu', 'İlk yarı 0-0 (N)', '2Y 1.5 ÜST oldu', '2Y 1.5 ÜST olmadı', '2. yarıda en az 3 gol', 'Kapsam dışı']
  const row = (label: string, g: Ht05GroupStats) => [label, g.scored, g.htWon, g.scoreless, ht05Share(g.over, g.scoreless), ht05Share(g.scoreless - g.over, g.scoreless), ht05Share(g.three, g.scoreless), g.excluded]
  for (const [title, picks] of [['Tümü', scoped], ['Paylaşılan', sharedScoped]] as const) {
    const groups = buildHt05NoteStats(picks, all, results)
    out.push(`### ${title}`, '', table(header, [row('Tüm İY 0.5 ÜST önerileri', countHt05(picks, results)), ...HT05_GROUP_KEYS.map((key) => row(HT05_GROUP_LABELS[key], groups[key]))]), '')
  }
  out.push(
    `İLK YARI 0.5 ÜST olarak dondurulmuş önerilerden ilk yarısı 0-0 biten maçlar. İlk yarı 0-0 olduğu için 2. yarı golü maç sonu toplamına eşittir. n < ${LOW_SAMPLE_LIMIT} hücrede yüzde yazılmaz ("az veri"). ${HT05_NOTE_STATS_NOTE}`,
  )
  return out
}
