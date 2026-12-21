// Lig özeti dosyası (admin'e dosya olarak yüklenir; repoda ve üye paketinde yoktur). Yalnızca LİG DÜZEYİ
// sayılar taşır: lig × metrik için ortalama, p10, p90 ve takım-sezon sayısı; ligin maç sayısı ve hesap tarihi.
// Maç satırı ya da takım düzeyi değer içermez. Dosyayı repo dışındaki bir betik geçmiş sezonlardan üretir.

export const LEAGUE_SUMMARY_FILE_TYPE = 'gollazim-lig-ozeti'
export const LEAGUE_SUMMARY_FILE_VERSION = 1

/** Satır üreticisinin kullandığı metrikler (dosyada eksik olan metrik o lig için kullanılmaz) */
export const LEAGUE_METRICS = [
  'first30_scored',
  'first30_conceded',
  'home_over25',
  'away_over25',
  'home_btts',
  'away_btts',
  'home_cs',
  'away_cs',
  'home_fh_scored',
  'away_fh_scored',
  'home_fh_conceded',
  'away_fh_conceded',
  'top15_share',
] as const
export type LeagueMetric = (typeof LEAGUE_METRICS)[number]

export interface MetricSpread {
  /** Takım-sezon değerlerinin ortalaması (yüzde puanı) */
  mean: number
  p10: number
  p90: number
  /** Dağılıma giren takım-sezon sayısı */
  teams: number
}

export interface LeagueSummaryEntry {
  /** Ligin hesaba giren maç sayısı */
  matches: number
  metrics: Partial<Record<LeagueMetric, MetricSpread>>
}

export interface LeagueSummary {
  /** Hesap tarihi (YYYY-MM-DD) */
  computedOn: string
  /** Admin lig adı ("Ülke · Lig") → özet */
  leagues: Record<string, LeagueSummaryEntry>
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isPct = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

function spreadOf(v: unknown): MetricSpread | null {
  if (!isObj(v) || !isPct(v.ort) || !isPct(v.p10) || !isPct(v.p90) || !isCount(v.takim)) return null
  if (v.p10 > v.p90 || v.ort < v.p10 || v.ort > v.p90 || v.takim === 0) return null
  return { mean: v.ort, p10: v.p10, p90: v.p90, teams: v.takim }
}

/** Dosyanın JSON değerini okur; geçerli lig yoksa açıklamalı hata fırlatır. Bozuk metrik tek tek atlanır. */
export function parseLeagueSummary(data: unknown): LeagueSummary {
  if (!isObj(data) || data.tur !== LEAGUE_SUMMARY_FILE_TYPE) throw new Error('Bu dosya lig özeti değil.')
  if (data.surum !== LEAGUE_SUMMARY_FILE_VERSION) throw new Error(`Lig özeti sürümü desteklenmiyor (${String(data.surum)}).`)
  if (typeof data.hesap !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.hesap) || !isObj(data.ligler)) throw new Error('Lig özeti eksik ya da bozuk.')
  const leagues: Record<string, LeagueSummaryEntry> = {}
  for (const [name, raw] of Object.entries(data.ligler)) {
    if (!isObj(raw) || !isCount(raw.mac) || !isObj(raw.metrikler)) continue
    const metrics: LeagueSummaryEntry['metrics'] = {}
    for (const key of LEAGUE_METRICS) {
      const s = spreadOf(raw.metrikler[key])
      if (s) metrics[key] = s
    }
    if (Object.keys(metrics).length > 0) leagues[name] = { matches: raw.mac, metrics }
  }
  if (Object.keys(leagues).length === 0) throw new Error('Lig özetinde kullanılabilir lig yok.')
  return { computedOn: data.hesap, leagues }
}

/** Saklanan (ayrıştırılmış) özetin biçim denetimi; yedekten gelen değer için */
export function isLeagueSummary(v: unknown): v is LeagueSummary {
  if (!isObj(v) || typeof v.computedOn !== 'string' || !isObj(v.leagues)) return false
  return Object.values(v.leagues).every(
    (e) => isObj(e) && isCount(e.matches) && isObj(e.metrics) && Object.values(e.metrics).every((s) => isObj(s) && isPct(s.mean) && isPct(s.p10) && isPct(s.p90) && isCount(s.teams)),
  )
}
