import type { CategoryId } from '../../config/categories'
import type { Match, MatchResult } from '../../types'
import { shiftDate } from '../../utils/format'
import { evaluatePick } from '../results/evaluator'
import { leagueNameOf } from '../stats/leagueStats'

// ADMIN ÖLÇÜMÜ: İstatistik › "Uyarı istatistikleri". Uyarı gelen maçların (Match.uyariAtFreeze) gerçek sonucu.
// Sonuç MEVCUT kategori değerlendirmesiyle hesaplanır (results/evaluator.ts evaluatePick); ikinci bir kural yoktur.
// - Sonucu girilmemiş ya da "bitmedi" (pending) maç: "bekliyor", ayrı sayılır.
// - Ertelendi / iptal (postponed / cancelled) ve verisi eksik (void): Değerlendirilemedi, sayıma girmez.

export type AlertPeriod = '7' | '30' | 'all'

export const ALERT_PERIOD_LABELS: Record<AlertPeriod, string> = { '7': 'Son 7 gün', '30': 'Son 30 gün', all: 'Tümü' }

/** Lig oranı uyarılarının kategorileri, ekrandaki sırayla */
export const ALERT_STAT_CATEGORIES = [
  { id: 'ht05', label: 'İY 0.5 ÜST' },
  { id: 'sh05', label: '2Y 0.5 ÜST' },
  { id: 'over25', label: '2.5 ÜST' },
  { id: 'btts', label: 'KG VAR' },
] as const satisfies readonly { id: CategoryId; label: string }[]

export type AlertStatCategory = (typeof ALERT_STAT_CATEGORIES)[number]['id']

/** Lig kırılımında satır için en az sonuçlanmış uyarı */
export const LEAGUE_MIN_N = 5

export const ALERT_STATS_FOOTNOTE = 'n küçükken yüzdeler güvenilir değildir; kural/eşik değişikliği 2 Mart 2027 değerlendirmesine kadar yapılmaz.'

export interface AlertBucket {
  /** Sonuçlanmış (Gerçekleşti + Gerçekleşmedi) */
  n: number
  /** Gerçekleşti */
  won: number
  /** n 0 ise null */
  rate: number | null
  /** Sonucu henüz yok */
  pending: number
  /** Değerlendirilemedi (sayılmaz) */
  excluded: number
}

export interface AlertCompare {
  /** Sonuçlanmış lig oranı uyarılarında uyarı anındaki ağırlıklı oran: toplam hit / toplam n (yüzde); yoksa null */
  atAlert: number | null
  /** Aynı uyarılarda gerçekleşen oran (yüzde); yoksa null */
  realized: number | null
  n: number
}

export interface AlertLeagueRow {
  name: string
  n: number
  won: number
  rate: number | null
  /** Uyarı anındaki ağırlıklı oran (yüzde) */
  atAlert: number | null
}

export interface AlertStats {
  /** Dönemde uyarı verilen maç sayısı */
  matches: number
  iy: AlertBucket
  byCategory: Record<AlertStatCategory, AlertBucket>
  /** Bütün lig oranı uyarıları (dört kategori birlikte) */
  leagueTotal: AlertBucket
  compare: AlertCompare
  /** Lig oranı uyarıları, lig bazında; n ≥ LEAGUE_MIN_N, n'ye göre azalan, sonra orana göre, sonra ada göre */
  leagues: AlertLeagueRow[]
  /** eskiKural işaretli lig oranı satırları: hiçbir sayıma girmez, yalnızca adedi ve günleri yazılır */
  oldRule: { lines: number; days: string[] }
}

type Outcome = 'won' | 'lost' | 'pending' | 'excluded'

/** Uyarının sonucu: yalnızca evaluatePick; durum yalnızca bekliyor / değerlendirilemedi ayrımı için okunur */
export function alertOutcome(categoryId: CategoryId, result: MatchResult | undefined): Outcome {
  if (!result || result.status === 'pending') return 'pending'
  if (result.status !== 'completed') return 'excluded'
  const o = evaluatePick(categoryId, result)
  return o === 'won' || o === 'lost' ? o : 'excluded'
}

const emptyBucket = (): AlertBucket => ({ n: 0, won: 0, rate: null, pending: 0, excluded: 0 })

const add = (b: AlertBucket, o: Outcome) => {
  if (o === 'pending') b.pending++
  else if (o === 'excluded') b.excluded++
  else {
    b.n++
    if (o === 'won') b.won++
  }
}

const finish = (b: AlertBucket) => {
  b.rate = b.n > 0 ? (b.won / b.n) * 100 : null
}

/** Dönemin ilk günü (dahil); 'all' → null */
export const periodStart = (period: AlertPeriod, today: string): string | null => (period === 'all' ? null : shiftDate(today, -(Number(period) - 1)))

export function buildAlertStats(matches: readonly Match[], results: readonly MatchResult[], period: AlertPeriod, today: string): AlertStats {
  const from = periodStart(period, today)
  const resultById = new Map(results.map((r) => [r.matchId, r]))
  const iy = emptyBucket()
  const byCategory = Object.fromEntries(ALERT_STAT_CATEGORIES.map((c) => [c.id, emptyBucket()])) as Record<AlertStatCategory, AlertBucket>
  const leagueTotal = emptyBucket()
  let hitSum = 0
  let nSum = 0
  const leagues = new Map<string, { n: number; won: number; hit: number; base: number }>()
  let count = 0
  let oldLines = 0
  const oldDays = new Set<string>()

  for (const match of matches) {
    const f = match.uyariAtFreeze
    if (!f || f.day > today || (from !== null && f.day < from)) continue
    const counted = f.lines.filter((l) => !l.eskiKural)
    if (counted.length < f.lines.length) {
      oldLines += f.lines.length - counted.length
      oldDays.add(f.day)
    }
    // Yalnızca eski kural satırı kalan (İY listesinde de olmayan) maç uyarı sayılmaz.
    if (!f.iyListe && counted.length === 0) continue
    count++
    const result = resultById.get(match.id)
    if (f.iyListe) add(iy, alertOutcome('ht05', result))
    for (const line of counted) {
      const bucket = (byCategory as Partial<Record<string, AlertBucket>>)[line.categoryId]
      if (!bucket) continue
      const o = alertOutcome(line.categoryId, result)
      add(bucket, o)
      add(leagueTotal, o)
      if (o !== 'won' && o !== 'lost') continue
      hitSum += line.hit
      nSum += line.n
      const name = leagueNameOf(match)
      const row = leagues.get(name) ?? { n: 0, won: 0, hit: 0, base: 0 }
      row.n++
      if (o === 'won') row.won++
      row.hit += line.hit
      row.base += line.n
      leagues.set(name, row)
    }
  }
  finish(iy)
  finish(leagueTotal)
  for (const b of Object.values(byCategory)) finish(b)

  return {
    matches: count,
    iy,
    byCategory,
    leagueTotal,
    compare: { atAlert: nSum > 0 ? (hitSum / nSum) * 100 : null, realized: leagueTotal.rate, n: leagueTotal.n },
    leagues: [...leagues]
      .filter(([, r]) => r.n >= LEAGUE_MIN_N)
      .map(([name, r]) => ({ name, n: r.n, won: r.won, rate: (r.won / r.n) * 100, atAlert: r.base > 0 ? (r.hit / r.base) * 100 : null }))
      .sort((a, b) => b.n - a.n || (b.rate ?? 0) - (a.rate ?? 0) || a.name.localeCompare(b.name, 'tr')),
    oldRule: { lines: oldLines, days: [...oldDays].sort() },
  }
}

const dayMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' })

/** "Eski kural nedeniyle sayılmayan: 12 satır (19 Aralık)"; satır yoksa null */
export function oldRuleText(oldRule: AlertStats['oldRule']): string | null {
  if (oldRule.lines === 0) return null
  const days = oldRule.days.map((d) => dayMonth.format(new Date(`${d}T00:00:00Z`))).join(', ')
  return `Eski kural nedeniyle sayılmayan: ${oldRule.lines} satır (${days})`
}
