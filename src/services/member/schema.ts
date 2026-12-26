import { CATEGORIES, getCategory, MAX_MATCHES_PER_CATEGORY, isCategoryId } from '../../config/categories'
import { MEMBER_TEXT_FIELDS } from '../../config/memberTexts'
import { REALIZED_MIN_N, REALIZED_WINDOW_DAYS } from '../../config/realized'
import { shiftDate } from '../../utils/format'
import type { MemberPayload } from './payload'

// Yayın paketinin TAM şema denetimi. Paket şifrelenmeden hemen önce (admin) ve
// çözüldükten hemen sonra (üye) çalışır. Her nesnenin anahtar kümesi buradaki
// listeye birebir eşit olmalıdır: fazladan ya da eksik tek bir anahtar hata verir.
// Bu dosya payload.ts'teki tiplerin çalışma zamanındaki karşılığıdır.

export class MemberPayloadError extends Error {}

/** Paketteki her nesne türünün izinli anahtarları (başka hiçbir anahtar bulunamaz) */
export const MEMBER_KEYS = {
  payload: ['v', 'n', 'publishedAt', 'texts', 'days', 'statistics', 'streak', 'realized'],
  /** Sürüm 8-15 paketler (realized alanı yok) */
  payloadV15: ['v', 'n', 'publishedAt', 'texts', 'days', 'statistics', 'streak'],
  /** Sürüm 1-7 paketler (streak alanı yok) */
  payloadV7: ['v', 'n', 'publishedAt', 'texts', 'days', 'statistics'],
  streak: ['status', 'steps', 'past', 'totals'],
  streakStep: ['date', 'home', 'away', 'league', 'time', 'categoryId', 'state', 'step', 'score'],
  /** Sürüm 8-14 paketlerdeki seri adımı (score alanı yok) */
  streakStepV14: ['date', 'home', 'away', 'league', 'time', 'categoryId', 'state', 'step'],
  streakRun: ['length', 'ended', 'last'],
  streakRunOptional: ['manuallyClosed'],
  streakLast: ['home', 'away', 'league', 'categoryId', 'score'],
  /** Sürüm 8-14 paketlerde biten serinin son maçı (score alanı yok) */
  streakLastV14: ['home', 'away', 'league', 'categoryId'],
  streakTotals: ['longest', 'current', 'count', 'mean', 'won', 'lost', 'lowSample'],
  texts: ['disclaimer', 'account'],
  day: ['date', 'matches', 'lists', 'highlights'],
  /** Sürüm 1-3 paketlerdeki gün (highlights alanı yok) */
  dayV3: ['date', 'matches', 'lists'],
  highlight: ['home', 'away', 'league', 'time', 'categoryId', 'status', 'score', 'outcome'],
  match: ['home', 'away', 'league', 'time', 'status', 'score', 'homeStanding', 'awayStanding'],
  /** Sürüm 9: maçın isteğe bağlı alanları; yalnızca doluyken yazılır (boşsa anahtar hiç bulunmaz, null olamaz) */
  matchOptionalV9: ['homeForm', 'awayForm'],
  /** Sürüm 13: ayrıca admin'in "Not"u (note); yalnızca üyelere gösterilecek not varken */
  matchOptionalV13: ['homeForm', 'awayForm', 'note'],
  /** Sürüm 17: ayrıca takım verisi (team); üretilen pakette her maçta bulunur */
  matchOptionalV17: ['homeForm', 'awayForm', 'note', 'team'],
  /** Sürüm 17: takım bölümü; hepsi isteğe bağlı (veri yoksa boş nesne) */
  teamOptional: ['home', 'away', 'h2h', 'asOf'],
  /** Bir takımın değerleri; hepsi isteğe bağlı, yalnızca doluyken */
  teamSideOptional: ['logo', 'over25', 'cleanSheet', 'first30For', 'first30Against', 'scorers', 'absent'],
  /** Sürüm 18: ayrıca en çok asist yapanlar (assists) */
  teamSideOptionalV18: ['logo', 'over25', 'cleanSheet', 'first30For', 'first30Against', 'scorers', 'assists', 'absent'],
  teamRate: ['hits', 'played', 'percent'],
  teamShare: ['goals', 'total', 'percent'],
  teamScorer: ['name', 'goals', 'apps'],
  /** Sürüm 18: yalnızca ad ve asist sayısı */
  teamAssist: ['name', 'assists'],
  teamAbsent: ['name', 'last'],
  teamH2h: ['n', 'homeWins', 'draws', 'awayWins', 'from', 'to'],
  /** Not: metin ve görsel isteğe bağlıdır ama en az biri bulunur */
  noteOptional: ['text', 'image'],
  noteImage: ['src', 'w', 'h'],
  /** Lig tablosundan: son maçlar, attığı ve yediği gol, gol yemediği maçların yüzdesi; başka sütun bulunamaz */
  form: ['last', 'gf', 'ga', 'cs'],
  /** YALNIZCA sürüm 6: maçın isteğe bağlı alanı (eski, maç geneli "AI öneri güveni" satırı) */
  matchOptional: ['ai'],
  ai: ['votes', 'count', 'level'],
  aiVote: ['who', 'level'],
  standing: ['rank', 'played', 'stale'],
  list: ['categoryId', 'items'],
  item: ['match', 'percent', 'model', 'conflict', 'stars', 'reliability', 'outcome', 'detail', 'others'],
  /** Sürüm 5: önerinin isteğe bağlı alanı (tahmini maç sayısı); sayı çıkarılamadıysa bulunmaz */
  itemOptional: ['sample'],
  /** Sürüm 7: önerinin isteğe bağlı alanları; "AI öneri güveni" satırı (ai) yalnızca karar istenen dört listede bulunabilir */
  itemOptionalV7: ['sample', 'ai'],
  /** Sürüm 11: ayrıca marjı çıkarılmış piyasa yüzdesi (mkt); yalnızca MEMBER_MARKET_CATEGORIES listelerinde ve değer varken */
  itemOptionalV11: ['sample', 'ai', 'mkt'],
  /** Sürüm 1 paketlerdeki öneri (others alanı yok) */
  itemV1: ['match', 'percent', 'model', 'conflict', 'stars', 'reliability', 'outcome', 'detail'],
  other: ['categoryId', 'percent', 'reliability'],
  statsRoot: ['all', 'shared'],
  stats: ['main', 'overall', 'matches', 'byCategory', 'byReliability', 'daily', 'weekly', 'monthly', 'stars', 'ht05Note'],
  /** Sürüm 10-13 paketlerdeki istatistik (eski "İY 0.5 ÜST tutmadığında 2. yarı": htScoreless) */
  statsV13: ['main', 'overall', 'matches', 'byCategory', 'byReliability', 'daily', 'weekly', 'monthly', 'stars', 'htScoreless'],
  /** Sürüm 3-9 paketlerdeki istatistik (htScoreless alanı yok) */
  statsV9: ['main', 'overall', 'matches', 'byCategory', 'byReliability', 'daily', 'weekly', 'monthly', 'stars'],
  /** Sürüm 1 ve 2 paketlerdeki istatistik (main alanı yok) */
  statsV2: ['overall', 'matches', 'byCategory', 'byReliability', 'daily', 'weekly', 'monthly', 'stars'],
  main: ['categories', 'overall', 'matches'],
  statsMatches: ['total', 'decided'],
  bucket: ['key', 'tally'],
  tally: ['won', 'lost', 'void', 'pending', 'decided', 'total', 'rate', 'lowSample'],
  stars: ['byStars', 'byCategory', 'recomputed', 'missing'],
  starsCategory: ['key', 'byStars'],
  /** YALNIZCA sürüm 10-13: İY 0.5 ÜST listesindeki maçlardan ilk yarısı 0-0 bitenler; yalnızca iki sayı */
  htScoreless: ['n', 'over'],
  /** Sürüm 14: İY 0.5 ÜST (*) notunu sağlayan maçlardan ilk yarısı 0-0 bitenler (n) ve 2. yarıda en az 2 gol olanlar (over) */
  ht05Note: ['n', 'over'],
  /** Sürüm 16: kategori başlıklarındaki gerçekleşen oran; yalnızca gün aralığı ve kategori başına yüzde ile sayı */
  realized: ['asOf', 'start', 'end', 'categories'],
  realizedCategory: ['categoryId', 'rate', 'n'],
  /** Sürüm 19: günün isteğe bağlı alanı; öne çıkan veriler (admin'de gönderme kapalıysa bulunmaz) */
  dayOptionalV19: ['statLines'],
  /** Sürüm 19: bir maçın öne çıkan veri satırları; match günün matches dizisindeki sıradır */
  statMatch: ['match', 'lines'],
  /** Sürüm 19: hazır satır metni; karşılaştırma parçası (cmp) yalnızca varken */
  statLine: ['text'],
  statLineOptional: ['cmp'],
} as const

/**
 * Öne çıkan veriler sınırları: maç başına en çok satır (admin'deki statLines.ts ile aynı; eşitlik testle denetlenir,
 * üye derlemesine hesap kodu girmesin diye burada sayıdır) ve metin uzunlukları. perDayV19: günlük satır sınırı,
 * yalnızca sürüm 19 paketlerde; sürüm 20'den beri günün satırları maç sayısı × perMatch ile sınırlıdır.
 */
export const MEMBER_STAT_LINES = { perMatch: 3, perDayV19: 12, text: 240, cmp: 120 } as const

export const MEMBER_RELIABILITY_LEVELS = ['low', 'medium', 'high', 'unknown', 'unmeasured', 'market', 'market-partial'] as const
const OUTCOMES = ['won', 'lost', 'void', 'pending']
const STATUSES = ['pending', 'completed', 'postponed', 'cancelled']
const STAR_KEYS = ['5', '4', '3', '2', '1']

const MAX_DAYS = 7
/**
 * Tahmini maç sayısının sınırları ve seviyeyle tutarlılığı. Değerler analiz tarafındaki
 * eşiklerle (8 ve 16) aynıdır; bu dosya üye sitesine girdiği için analiz kodu içe aktarılmaz,
 * eşitlik testle denetlenir.
 */
/**
 * İlk yarısı 0-0 biten maçların kutusunun eşikleri (ölçülen maç sayısı, N). min: bundan az maçta yüzde gösterilmez
 * ("az veri"; sürüm 10-13'te "over" pakete de yazılmazdı, null). low: bundan az maçta "az örnek" uyarısı kalır.
 * Sürüm 14'teki (*) kutusu aynı eşikleri kullanır; orada "over" her zaman sayıdır.
 */
export const MEMBER_HT_SCORELESS = { min: 20, low: 50 } as const

export const SAMPLE_RANGE = { min: 2, max: 40 } as const
export const SAMPLE_LEVEL_LIMITS = { medium: 8, high: 16 } as const
const levelOfSample = (sample: number): string => (sample >= SAMPLE_LEVEL_LIMITS.high ? 'high' : sample >= SAMPLE_LEVEL_LIMITS.medium ? 'medium' : 'low')
/**
 * "AI öneri güveni" satırı (sürüm 7'de öneride, sürüm 6'da maçta). Üç yapay zekânın da kararı bulunur (sabit sırayla), hiçbiri "Eleme"
 * değildir ve çoğunluk kararı Orta ya da Güçlüdür. Değerler admin tarafındaki yapay zekâ
 * ayarlarıyla aynıdır; bu dosya üye sitesine girdiği için o ayarlar içe aktarılmaz, eşitlik
 * testle denetlenir. Gerekçe, risk ve skor tahmini pakette YOKTUR.
 */
/** Satırın bulunabileceği listeler (karar istenen kategoriler) */
export const MEMBER_AI_CATEGORIES: readonly string[] = ['over25', 'ht05', 'btts', 'over25btts']
/**
 * Piyasa yüzdesi (mkt) bulunabilen listeler. analysis/market.ts'teki MARKET_ODDS ile aynı olmalı (testle
 * denetlenir); üye modülü o dosyayı içe aktarmadığı için burada ayrıca yazılır.
 */
export const MEMBER_MARKET_CATEGORIES: readonly string[] = ['over25', 'over35', 'over45', 'btts', 'ht05', 'ht15', 'sh05', 'corners85', 'corners95', 'corners105']
export const MEMBER_AI_PROVIDERS = ['chatgpt', 'gemini', 'claude'] as const
export const MEMBER_AI_VOTE_LEVELS = ['strong', 'medium', 'weak'] as const
export const MEMBER_AI_MAJORITY_LEVELS = ['strong', 'medium'] as const
/** Seri takibinde pakete giren en fazla aktif adım ve geçmiş seri (en yeniler) */
export const MEMBER_STREAK_LIMITS = { steps: 100, past: 30 } as const
/** Bu sayıdan az biten seri varken "az örnek" uyarısı (admin tarafındaki sınırla aynıdır; eşitlik testle denetlenir) */
export const MEMBER_STREAK_LOW_SAMPLE = 20
/** Aktif serideki adımın durumları: tutmayan adım seriyi bitirdiği için aktif seride bulunmaz */
const STREAK_STEP_STATES = ['won', 'pending', 'unplayed', 'void']
/** Sürüm 12: geri çekilen adım */
const STREAK_STEP_STATES_V12 = [...STREAK_STEP_STATES, 'withdrawn']
/**
 * Maç kartındaki "Not" (sürüm 13): düz metin ve/veya tek görsel. text: en fazla karakter; side: görselin en
 * uzun kenarı (piksel); imageBytes: görselin en fazla bayt boyutu (base64 çözülmüş). Admin tarafı
 * (services/notes) aynı sınırları buradan okur.
 */
export const MEMBER_NOTE_LIMITS = { text: 600, side: 900, imageBytes: 300 * 1024 } as const
/** Görselin data: adresi; yalnızca bu üç tür ve yalnızca base64 */
export const NOTE_IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
/** data: adresindeki görselin bayt boyutu */
export const dataUrlBytes = (dataUrl: string): number => {
  const body = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return Math.floor((body.length * 3) / 4) - (body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0)
}
/**
 * Takım bölümü (sürüm 17) sınırları. Admin tarafı (services/teamData/memberTeam) aynı sınırlarla kurar. Takım görseli
 * adresinin İZİNLİ ALAN ADI yalnızca admin kodundadır (MEMBER_LOGO_URL); burada yalnızca genel biçim denetlenir ki
 * üye sitesinin derlemesine kaynak adı girmesin.
 */
export const MEMBER_TEAM_SCHEMA = { scorers: 2, assists: 2, assistsMin: 2, absent: 8, name: 60, logo: 200, h2hMin: 3, h2hMax: 10, h2hYears: 8 } as const
/** Genel görsel adresi biçimi: https, sorgu ve parça yok, görsel uzantısı */
const LOGO_SHAPE = /^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/_-]+\.(png|jpe?g|webp)$/

/** Bir günde pakete girebilecek en fazla öne çıkan seçim */
const MAX_HIGHLIGHTS = 60
const MAX_NAME = 120
const DATE = /^\d{4}-\d{2}-\d{2}$/
const WEEK_OR_DAY = DATE
const MONTH = /^\d{4}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/
/** formatScore çıktısı: "İY 1-0", "MS 3-1" ya da "İY 1-0 · MS 3-1" */
const SCORE = /^(İY \d{1,2}-\d{1,2}|MS \d{1,2}-\d{1,2}|İY \d{1,2}-\d{1,2} · MS \d{1,2}-\d{1,2})$/
/** resultDetail çıktısı */
const DETAIL = /^((İY|2Y) \d{1,2}-\d{1,2}|(Korner|Kart) \d{1,3})$/
/** Son maçlar: en fazla beş sonuç, soldan sağa eskiden yeniye */
const FORM = /^[WDL]{1,5}$/

type Obj = Record<string, unknown>

const fail = (path: string, message: string): never => {
  throw new MemberPayloadError(`Yayın paketi geçersiz (${path}): ${message}`)
}

function object(value: unknown, path: string, keys: readonly string[], optional: readonly string[] = []): Obj {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail(path, 'nesne bekleniyor')
  const actual = Object.keys(value)
  const extra = actual.filter((k) => !keys.includes(k) && !optional.includes(k))
  if (extra.length > 0) return fail(path, `izinli olmayan alan: ${extra.join(', ')}`)
  const missing = keys.filter((k) => !actual.includes(k))
  if (missing.length > 0) return fail(path, `eksik alan: ${missing.join(', ')}`)
  return value as Obj
}

function array(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value)) return fail(path, 'dizi bekleniyor')
  if (value.length > max) return fail(path, `en fazla ${max} öğe olabilir`)
  return value
}

function integer(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) return fail(path, `${min}-${max} arası tam sayı bekleniyor`)
  return value
}

function text(value: unknown, path: string, max: number, pattern?: RegExp): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) return fail(path, `1-${max} karakterlik metin bekleniyor`)
  if (pattern && !pattern.test(value)) return fail(path, 'biçim beklenenden farklı')
  return value
}

const nullable = <T>(value: unknown, check: (v: unknown) => T): T | null => (value === null ? null : check(value))

function oneOf(value: unknown, path: string, options: readonly string[]): string {
  if (typeof value !== 'string' || !options.includes(value)) return fail(path, `izinli değerler: ${options.join(', ')}`)
  return value
}

const COUNT_MAX = 10_000_000

function tally(value: unknown, path: string): void {
  const t = object(value, path, MEMBER_KEYS.tally)
  for (const key of ['won', 'lost', 'void', 'pending', 'decided', 'total'] as const) integer(t[key], `${path}.${key}`, 0, COUNT_MAX)
  if (t.rate !== null && (typeof t.rate !== 'number' || !Number.isFinite(t.rate) || t.rate < 0 || t.rate > 100)) fail(`${path}.rate`, '0-100 arası sayı ya da null bekleniyor')
  if (typeof t.lowSample !== 'boolean') fail(`${path}.lowSample`, 'doğru/yanlış bekleniyor')
}

function buckets(value: unknown, path: string, max: number, key: (v: unknown, p: string) => unknown): void {
  array(value, path, max).forEach((entry, i) => {
    const b = object(entry, `${path}[${i}]`, MEMBER_KEYS.bucket)
    key(b.key, `${path}[${i}].key`)
    tally(b.tally, `${path}[${i}].tally`)
  })
}

const categoryKey = (value: unknown, path: string): string => {
  if (typeof value !== 'string' || !isCategoryId(value)) return fail(path, 'bilinmeyen kategori')
  return value
}

function matchCounts(value: unknown, path: string): void {
  const m = object(value, path, MEMBER_KEYS.statsMatches)
  integer(m.total, `${path}.total`, 0, COUNT_MAX)
  integer(m.decided, `${path}.decided`, 0, COUNT_MAX)
}

function stats(value: unknown, path: string, version: number): void {
  const s = object(value, path, version >= 14 ? MEMBER_KEYS.stats : version >= 10 ? MEMBER_KEYS.statsV13 : version >= 3 ? MEMBER_KEYS.statsV9 : MEMBER_KEYS.statsV2)
  if (version >= 3) {
    const main = object(s.main, `${path}.main`, MEMBER_KEYS.main)
    const ids = array(main.categories, `${path}.main.categories`, CATEGORIES.length).map((id, i) => categoryKey(id, `${path}.main.categories[${i}]`))
    if (ids.length === 0 || new Set(ids).size !== ids.length) fail(`${path}.main.categories`, 'en az bir kategori, her biri bir kez bekleniyor')
    tally(main.overall, `${path}.main.overall`)
    matchCounts(main.matches, `${path}.main.matches`)
  }
  tally(s.overall, `${path}.overall`)
  matchCounts(s.matches, `${path}.matches`)
  buckets(s.byCategory, `${path}.byCategory`, CATEGORIES.length, categoryKey)
  buckets(s.byReliability, `${path}.byReliability`, MEMBER_RELIABILITY_LEVELS.length, (v, p) => oneOf(v, p, MEMBER_RELIABILITY_LEVELS))
  buckets(s.daily, `${path}.daily`, 400, (v, p) => text(v, p, 10, WEEK_OR_DAY))
  buckets(s.weekly, `${path}.weekly`, 1000, (v, p) => text(v, p, 10, WEEK_OR_DAY))
  buckets(s.monthly, `${path}.monthly`, 500, (v, p) => text(v, p, 7, MONTH))
  const st = object(s.stars, `${path}.stars`, MEMBER_KEYS.stars)
  buckets(st.byStars, `${path}.stars.byStars`, STAR_KEYS.length, (v, p) => oneOf(v, p, STAR_KEYS))
  array(st.byCategory, `${path}.stars.byCategory`, CATEGORIES.length).forEach((entry, i) => {
    const p = `${path}.stars.byCategory[${i}]`
    const c = object(entry, p, MEMBER_KEYS.starsCategory)
    categoryKey(c.key, `${p}.key`)
    array(c.byStars, `${p}.byStars`, STAR_KEYS.length).forEach((t, j) => tally(t, `${p}.byStars[${j}]`))
  })
  integer(st.recomputed, `${path}.stars.recomputed`, 0, COUNT_MAX)
  integer(st.missing, `${path}.stars.missing`, 0, COUNT_MAX)
  if (version >= 14) {
    const note = object(s.ht05Note, `${path}.ht05Note`, MEMBER_KEYS.ht05Note)
    const n = integer(note.n, `${path}.ht05Note.n`, 0, COUNT_MAX)
    integer(note.over, `${path}.ht05Note.over`, 0, n)
  } else if (version >= 10) {
    const ht = object(s.htScoreless, `${path}.htScoreless`, MEMBER_KEYS.htScoreless)
    const n = integer(ht.n, `${path}.htScoreless.n`, 0, COUNT_MAX)
    // Az maçta oran gösterilmez; pakette de bulunmamalıdır ki sayılardan çıkarılamasın.
    if (n < MEMBER_HT_SCORELESS.min) {
      if (ht.over !== null) fail(`${path}.htScoreless.over`, `${MEMBER_HT_SCORELESS.min}'den az maçta null bekleniyor`)
    } else integer(ht.over, `${path}.htScoreless.over`, 0, n)
  }
}

function standing(value: unknown, path: string): void {
  const s = object(value, path, MEMBER_KEYS.standing)
  integer(s.rank, `${path}.rank`, 1, 200)
  integer(s.played, `${path}.played`, 0, 200)
  if (typeof s.stale !== 'boolean') fail(`${path}.stale`, 'doğru/yanlış bekleniyor')
}

/** "AI öneri güveni" satırı: üç oy, "Eleme" yok, özet oylarla tutarlı, çoğunluk Orta ya da Güçlü */
function aiRow(value: unknown, path: string, time: unknown): void {
  const a = object(value, path, MEMBER_KEYS.ai)
  if (time === null) fail(path, 'saati bilinmeyen maçta bulunamaz')
  const votes = array(a.votes, `${path}.votes`, MEMBER_AI_PROVIDERS.length)
  if (votes.length !== MEMBER_AI_PROVIDERS.length) fail(`${path}.votes`, `${MEMBER_AI_PROVIDERS.length} karar bekleniyor`)
  const levels = votes.map((raw, i) => {
    const q = `${path}.votes[${i}]`
    const vote = object(raw, q, MEMBER_KEYS.aiVote)
    if (vote.who !== MEMBER_AI_PROVIDERS[i]) fail(`${q}.who`, 'yapay zekâlar sabit sırada olmalı')
    return oneOf(vote.level, `${q}.level`, MEMBER_AI_VOTE_LEVELS)
  })
  const level = oneOf(a.level, `${path}.level`, MEMBER_AI_MAJORITY_LEVELS)
  const count = integer(a.count, `${path}.count`, 2, votes.length)
  if (levels.filter((l) => l === level).length !== count) fail(`${path}.count`, 'kararlarla tutarlı olmalı')
}

function form(value: unknown, path: string): void {
  const f = object(value, path, MEMBER_KEYS.form)
  nullable(f.last, (v) => text(v, `${path}.last`, 5, FORM))
  integer(f.gf, `${path}.gf`, 0, 999)
  integer(f.ga, `${path}.ga`, 0, 999)
  nullable(f.cs, (v) => integer(v, `${path}.cs`, 0, 100))
}

/** "Not": en az biri bulunan düz metin ve tek görsel; başka alan yok */
function note(value: unknown, path: string): void {
  const n = object(value, path, [], MEMBER_KEYS.noteOptional)
  if (n.text === undefined && n.image === undefined) fail(path, 'metin ya da görsel bekleniyor')
  if (n.text !== undefined) text(n.text, `${path}.text`, MEMBER_NOTE_LIMITS.text)
  if (n.image !== undefined) {
    const image = object(n.image, `${path}.image`, MEMBER_KEYS.noteImage)
    if (typeof image.src !== 'string' || !NOTE_IMAGE_DATA_URL.test(image.src)) fail(`${path}.image.src`, 'jpeg, png ya da webp görselin data: adresi bekleniyor')
    if (dataUrlBytes(image.src as string) > MEMBER_NOTE_LIMITS.imageBytes) fail(`${path}.image.src`, `görsel en fazla ${MEMBER_NOTE_LIMITS.imageBytes} bayt olabilir`)
    integer(image.w, `${path}.image.w`, 1, MEMBER_NOTE_LIMITS.side)
    integer(image.h, `${path}.image.h`, 1, MEMBER_NOTE_LIMITS.side)
  }
}

/** Yüzde, sayılardan (a / b) en çok 1 puan sapabilir (kaynak yuvarlaması) */
function percentOf(value: unknown, path: string, part: number, whole: number): void {
  const percent = integer(value, path, 0, 100)
  if (Math.abs(percent - (part / whole) * 100) > 1) fail(path, 'sayılarla tutarlı olmalı')
}

function teamRate(value: unknown, path: string): void {
  const r = object(value, path, MEMBER_KEYS.teamRate)
  const played = integer(r.played, `${path}.played`, 1, 200)
  const hits = integer(r.hits, `${path}.hits`, 0, played)
  percentOf(r.percent, `${path}.percent`, hits, played)
}

function teamShare(value: unknown, path: string): void {
  const r = object(value, path, MEMBER_KEYS.teamShare)
  const total = integer(r.total, `${path}.total`, 1, 999)
  const goals = integer(r.goals, `${path}.goals`, 0, total)
  percentOf(r.percent, `${path}.percent`, goals, total)
}

function teamSide(value: unknown, path: string, version: number): void {
  const t = object(value, path, [], version >= 18 ? MEMBER_KEYS.teamSideOptionalV18 : MEMBER_KEYS.teamSideOptional)
  if (Object.keys(t).length === 0) fail(path, 'boş olamaz (veri yoksa anahtar yazılmaz)')
  if (t.logo !== undefined) text(t.logo, `${path}.logo`, MEMBER_TEAM_SCHEMA.logo, LOGO_SHAPE)
  if (t.over25 !== undefined) teamRate(t.over25, `${path}.over25`)
  if (t.cleanSheet !== undefined) teamRate(t.cleanSheet, `${path}.cleanSheet`)
  if (t.first30For !== undefined) teamShare(t.first30For, `${path}.first30For`)
  if (t.first30Against !== undefined) teamShare(t.first30Against, `${path}.first30Against`)
  if (t.scorers !== undefined) {
    const list = array(t.scorers, `${path}.scorers`, MEMBER_TEAM_SCHEMA.scorers)
    if (list.length === 0) fail(`${path}.scorers`, 'boş olamaz')
    list.forEach((entry, i) => {
      const q = `${path}.scorers[${i}]`
      const p = object(entry, q, MEMBER_KEYS.teamScorer)
      text(p.name, `${q}.name`, MEMBER_TEAM_SCHEMA.name)
      integer(p.goals, `${q}.goals`, 0, 200)
      integer(p.apps, `${q}.apps`, 0, 200)
    })
  }
  if (t.assists !== undefined) {
    const list = array(t.assists, `${path}.assists`, MEMBER_TEAM_SCHEMA.assists)
    if (list.length === 0) fail(`${path}.assists`, 'boş olamaz')
    list.forEach((entry, i) => {
      const q = `${path}.assists[${i}]`
      const p = object(entry, q, MEMBER_KEYS.teamAssist)
      text(p.name, `${q}.name`, MEMBER_TEAM_SCHEMA.name)
      integer(p.assists, `${q}.assists`, MEMBER_TEAM_SCHEMA.assistsMin, 200)
    })
  }
  if (t.absent !== undefined) {
    const list = array(t.absent, `${path}.absent`, MEMBER_TEAM_SCHEMA.absent)
    if (list.length === 0) fail(`${path}.absent`, 'boş olamaz')
    list.forEach((entry, i) => {
      const q = `${path}.absent[${i}]`
      const p = object(entry, q, MEMBER_KEYS.teamAbsent)
      text(p.name, `${q}.name`, MEMBER_TEAM_SCHEMA.name)
      nullable(p.last, (v) => text(v, `${q}.last`, 10, DATE))
    })
  }
}

/** Takım bölümü (sürüm 17): yalnızca izinli anahtarlar; H2H en az 3, en çok 10 maç, son 8 yıl */
function team(value: unknown, path: string, date: unknown, version: number): void {
  const t = object(value, path, [], MEMBER_KEYS.teamOptional)
  if (t.home !== undefined) teamSide(t.home, `${path}.home`, version)
  if (t.away !== undefined) teamSide(t.away, `${path}.away`, version)
  if (t.h2h !== undefined) {
    const q = `${path}.h2h`
    const h = object(t.h2h, q, MEMBER_KEYS.teamH2h)
    const n = integer(h.n, `${q}.n`, MEMBER_TEAM_SCHEMA.h2hMin, MEMBER_TEAM_SCHEMA.h2hMax)
    const wins = integer(h.homeWins, `${q}.homeWins`, 0, n) + integer(h.draws, `${q}.draws`, 0, n) + integer(h.awayWins, `${q}.awayWins`, 0, n)
    if (wins !== n) fail(q, 'galibiyet ve beraberlikler maç sayısına eşit olmalı')
    const year = Number(String(date).slice(0, 4))
    const from = integer(h.from, `${q}.from`, year - MEMBER_TEAM_SCHEMA.h2hYears, year)
    integer(h.to, `${q}.to`, from, year)
  }
  if (t.asOf !== undefined) {
    const asOf = text(t.asOf, `${path}.asOf`, 10, DATE)
    if (typeof date === 'string' && asOf > date) fail(`${path}.asOf`, 'maç gününden sonra olamaz')
  }
}

/** Sürüm 19: öne çıkan veriler; maç sıraları geçerli ve tekrarsız, maç başına 1-3 satır; yalnızca sürüm 19'da günde en çok 12 */
function statLines(value: unknown, path: string, matchCount: number, version: number): void {
  const seen = new Set<number>()
  let total = 0
  array(value, path, matchCount).forEach((entry, i) => {
    const p = `${path}[${i}]`
    const m = object(entry, p, MEMBER_KEYS.statMatch)
    const index = integer(m.match, `${p}.match`, 0, matchCount - 1)
    if (seen.has(index)) fail(`${p}.match`, 'aynı maç iki kez yer alamaz')
    seen.add(index)
    const lines = array(m.lines, `${p}.lines`, MEMBER_STAT_LINES.perMatch)
    if (lines.length === 0) fail(`${p}.lines`, 'en az bir satır bekleniyor')
    total += lines.length
    lines.forEach((raw, j) => {
      const q = `${p}.lines[${j}]`
      const line = object(raw, q, MEMBER_KEYS.statLine, MEMBER_KEYS.statLineOptional)
      text(line.text, `${q}.text`, MEMBER_STAT_LINES.text)
      if (line.cmp !== undefined) text(line.cmp, `${q}.cmp`, MEMBER_STAT_LINES.cmp)
    })
  })
  if (version === 19 && total > MEMBER_STAT_LINES.perDayV19) fail(path, `günde en çok ${MEMBER_STAT_LINES.perDayV19} satır olabilir`)
}

function day(value: unknown, path: string, version: number): void {
  const d = object(value, path, version >= 4 ? MEMBER_KEYS.day : MEMBER_KEYS.dayV3, version >= 19 ? MEMBER_KEYS.dayOptionalV19 : [])
  text(d.date, `${path}.date`, 10, DATE)
  const matches = array(d.matches, `${path}.matches`, CATEGORIES.length * MAX_MATCHES_PER_CATEGORY)
  matches.forEach((entry, i) => {
    const p = `${path}.matches[${i}]`
    const m = object(entry, p, MEMBER_KEYS.match, version === 6 ? MEMBER_KEYS.matchOptional : version >= 17 ? MEMBER_KEYS.matchOptionalV17 : version >= 13 ? MEMBER_KEYS.matchOptionalV13 : version >= 9 ? MEMBER_KEYS.matchOptionalV9 : [])
    text(m.home, `${p}.home`, MAX_NAME)
    text(m.away, `${p}.away`, MAX_NAME)
    nullable(m.league, (v) => text(v, `${p}.league`, MAX_NAME))
    nullable(m.time, (v) => text(v, `${p}.time`, 5, TIME))
    nullable(m.status, (v) => oneOf(v, `${p}.status`, STATUSES))
    nullable(m.score, (v) => text(v, `${p}.score`, 20, SCORE))
    nullable(m.homeStanding, (v) => standing(v, `${p}.homeStanding`))
    nullable(m.awayStanding, (v) => standing(v, `${p}.awayStanding`))
    if (m.homeForm !== undefined) form(m.homeForm, `${p}.homeForm`)
    if (m.awayForm !== undefined) form(m.awayForm, `${p}.awayForm`)
    if (m.ai !== undefined) aiRow(m.ai, `${p}.ai`, m.time)
    if (m.note !== undefined) note(m.note, `${p}.note`)
    if (m.team !== undefined) team(m.team, `${p}.team`, d.date, version)
  })
  if (d.statLines !== undefined) statLines(d.statLines, `${path}.statLines`, matches.length, version)
  if (version >= 4) {
    const seen = new Set<string>()
    array(d.highlights, `${path}.highlights`, MAX_HIGHLIGHTS).forEach((entry, i) => {
      const p = `${path}.highlights[${i}]`
      const h = object(entry, p, MEMBER_KEYS.highlight)
      text(h.home, `${p}.home`, MAX_NAME)
      text(h.away, `${p}.away`, MAX_NAME)
      nullable(h.league, (v) => text(v, `${p}.league`, MAX_NAME))
      text(h.time, `${p}.time`, 5, TIME)
      categoryKey(h.categoryId, `${p}.categoryId`)
      nullable(h.status, (v) => oneOf(v, `${p}.status`, STATUSES))
      nullable(h.score, (v) => text(v, `${p}.score`, 20, SCORE))
      oneOf(h.outcome, `${p}.outcome`, OUTCOMES)
      const key = [h.home, h.away, h.time, h.categoryId].join('|')
      if (seen.has(key)) fail(p, 'aynı seçim bir günde iki kez yer alamaz')
      seen.add(key)
    })
  }
  const lists = array(d.lists, `${path}.lists`, CATEGORIES.length)
  if (lists.length !== CATEGORIES.length) fail(`${path}.lists`, 'her kategori için bir liste bekleniyor')
  /** "liste sırası:maç sırası" -> o listedeki yüzde ve seviye (others alanının çapraz denetimi için) */
  const placed = new Map<string, { percent: number; reliability: string }>()
  const claimed: { path: string; list: number; match: number; others: unknown }[] = []
  lists.forEach((entry, i) => {
    const p = `${path}.lists[${i}]`
    const l = object(entry, p, MEMBER_KEYS.list)
    if (l.categoryId !== CATEGORIES[i].id) fail(`${p}.categoryId`, 'kategoriler kayıt defterindeki sırada olmalı')
    array(l.items, `${p}.items`, MAX_MATCHES_PER_CATEGORY).forEach((raw, j) => {
      const q = `${p}.items[${j}]`
      const item = object(raw, q, version === 1 ? MEMBER_KEYS.itemV1 : MEMBER_KEYS.item, version >= 11 ? MEMBER_KEYS.itemOptionalV11 : version >= 7 ? MEMBER_KEYS.itemOptionalV7 : version >= 5 ? MEMBER_KEYS.itemOptional : [])
      integer(item.match, `${q}.match`, 0, matches.length - 1)
      integer(item.percent, `${q}.percent`, 0, 100)
      nullable(item.model, (v) => integer(v, `${q}.model`, 0, 100))
      // Çelişki türü kategoriye bağlıdır: Taraf & Gol'de 'hesap', diğerlerinde 'model'.
      nullable(item.conflict, (v) => oneOf(v, `${q}.conflict`, [getCategory(CATEGORIES[i].id).group === 'sidegoals' ? 'hesap' : 'model']))
      integer(item.stars, `${q}.stars`, 1, 5)
      oneOf(item.reliability, `${q}.reliability`, MEMBER_RELIABILITY_LEVELS)
      // Tahmini maç sayısı yalnızca seviyesi ondan çıkan öneride bulunur ve seviyeyle tutarlıdır.
      if (item.sample !== undefined && levelOfSample(integer(item.sample, `${q}.sample`, SAMPLE_RANGE.min, SAMPLE_RANGE.max)) !== item.reliability) fail(`${q}.sample`, 'seviyeyle tutarlı olmalı')
      if (item.ai !== undefined) {
        if (!MEMBER_AI_CATEGORIES.includes(CATEGORIES[i].id)) fail(`${q}.ai`, 'bu listede bulunamaz')
        aiRow(item.ai, `${q}.ai`, (matches[item.match as number] as Obj).time)
      }
      // Piyasa yüzdesi yalnızca değer varken yazılır: null olamaz, yalnızca oranı olan listelerde bulunur.
      if (item.mkt !== undefined) {
        if (!MEMBER_MARKET_CATEGORIES.includes(CATEGORIES[i].id)) fail(`${q}.mkt`, 'bu listede bulunamaz')
        integer(item.mkt, `${q}.mkt`, 0, 100)
      }
      nullable(item.outcome, (v) => oneOf(v, `${q}.outcome`, OUTCOMES))
      nullable(item.detail, (v) => text(v, `${q}.detail`, 20, DETAIL))
      if (placed.has(`${i}:${item.match}`)) fail(`${q}.match`, 'aynı maç bir listede iki kez yer alamaz')
      placed.set(`${i}:${item.match}`, { percent: item.percent as number, reliability: item.reliability as string })
      if (version !== 1) claimed.push({ path: `${q}.others`, list: i, match: item.match as number, others: item.others })
    })
  })

  // others: biçim denetimi ve çapraz denetim. Her giriş, aynı maçın o listede GERÇEKTEN bulunan
  // önerisinin yüzdesi ve seviyesiyle birebir aynı olmalı; eksik ya da fazla giriş olamaz.
  for (const claim of claimed) {
    const others = array(claim.others, claim.path, CATEGORIES.length - 1).map((raw, k) => {
      const q = `${claim.path}[${k}]`
      const other = object(raw, q, MEMBER_KEYS.other)
      return { categoryId: categoryKey(other.categoryId, `${q}.categoryId`), percent: integer(other.percent, `${q}.percent`, 0, 100), reliability: oneOf(other.reliability, `${q}.reliability`, MEMBER_RELIABILITY_LEVELS) }
    })
    const expected = CATEGORIES.flatMap((category, index) => {
      const found = index === claim.list ? undefined : placed.get(`${index}:${claim.match}`)
      return found ? [{ categoryId: category.id as string, percent: found.percent, reliability: found.reliability }] : []
    })
    if (JSON.stringify(others) !== JSON.stringify(expected)) fail(claim.path, 'aynı maçın paketteki diğer önerileriyle birebir aynı olmalı')
  }
}

/**
 * "Seri takibi": biçim denetimi ve iç tutarlılık. Adım numaraları ardışıktır, kaldırılan adımın
 * numarası yoktur; sayılar birbiriyle ve listelenen adımlarla tutarlıdır (her biten seri tek bir
 * "tutmadı" ile biter, bu yüzden tutmayan sayısı biten seri sayısına eşittir).
 */
function streak(value: unknown, path: string, version: number): void {
  const s = object(value, path, MEMBER_KEYS.streak)
  const status = oneOf(s.status, `${path}.status`, ['active', 'idle'])
  let previous: number | null = null
  let first: number | null = null
  let wonListed = 0
  array(s.steps, `${path}.steps`, MEMBER_STREAK_LIMITS.steps).forEach((entry, i) => {
    const p = `${path}.steps[${i}]`
    const step = object(entry, p, version >= 15 ? MEMBER_KEYS.streakStep : MEMBER_KEYS.streakStepV14)
    text(step.date, `${p}.date`, 10, DATE)
    text(step.home, `${p}.home`, MAX_NAME)
    text(step.away, `${p}.away`, MAX_NAME)
    nullable(step.league, (v) => text(v, `${p}.league`, MAX_NAME))
    text(step.time, `${p}.time`, 5, TIME)
    categoryKey(step.categoryId, `${p}.categoryId`)
    const state = oneOf(step.state, `${p}.state`, version >= 12 ? STREAK_STEP_STATES_V12 : STREAK_STEP_STATES)
    if (version >= 15) {
      nullable(step.score, (v) => text(v, `${p}.score`, 20, SCORE))
      // Skor yalnızca sonuçlanan adımda bulunur; aktif seride sonuçlanan adım yalnızca 'won' olabilir.
      if (step.score !== null && state !== 'won') fail(`${p}.score`, 'yalnızca tutan adımda skor bulunabilir')
    }
    const counted = state === 'won' || state === 'pending'
    if (!counted) {
      if (step.step !== null) fail(`${p}.step`, 'seriden kaldırılan adımın numarası olamaz')
      return
    }
    const number: number = integer(step.step, `${p}.step`, 1, COUNT_MAX)
    if (previous !== null && number !== previous + 1) fail(`${p}.step`, 'adım numaraları ardışık olmalı')
    if (first === null) first = number
    previous = number
    if (state === 'won') wonListed++
  })
  if ((status === 'active') !== (previous !== null)) fail(`${path}.status`, 'adımlarla tutarlı olmalı')

  const t = object(s.totals, `${path}.totals`, MEMBER_KEYS.streakTotals)
  const longest = integer(t.longest, `${path}.totals.longest`, 0, COUNT_MAX)
  const current = integer(t.current, `${path}.totals.current`, 0, longest)
  const count = integer(t.count, `${path}.totals.count`, 0, COUNT_MAX)
  const won = integer(t.won, `${path}.totals.won`, current, COUNT_MAX)
  if (integer(t.lost, `${path}.totals.lost`, 0, COUNT_MAX) > count) fail(`${path}.totals.lost`, 'biten seri sayısını aşamaz')
  if (t.lowSample !== count < MEMBER_STREAK_LOW_SAMPLE) fail(`${path}.totals.lowSample`, 'biten seri sayısıyla tutarlı olmalı')
  const mean = count === 0 ? null : Math.round(((won - current) / count) * 10) / 10
  if (t.mean !== mean) fail(`${path}.totals.mean`, 'sayılarla tutarlı olmalı')
  // Pakete serinin tamamı girdiyse (ilk adım 1 numaraysa) tutan adımlar mevcut seri uzunluğunu verir.
  if (first === null || first === 1 ? wonListed !== current : wonListed > current) fail(`${path}.totals.current`, 'listelenen adımlarla tutarlı olmalı')

  const past = array(s.past, `${path}.past`, MEMBER_STREAK_LIMITS.past)
  if (past.length > count) fail(`${path}.past`, 'biten seri sayısından fazla olamaz')
  past.forEach((entry, i) => {
    const p = `${path}.past[${i}]`
    const run = object(entry, p, MEMBER_KEYS.streakRun, MEMBER_KEYS.streakRunOptional)
    integer(run.length, `${p}.length`, 0, longest)
    text(run.ended, `${p}.ended`, 10, DATE)
    const last = object(run.last, `${p}.last`, version >= 15 ? MEMBER_KEYS.streakLast : MEMBER_KEYS.streakLastV14)
    text(last.home, `${p}.last.home`, MAX_NAME)
    text(last.away, `${p}.last.away`, MAX_NAME)
    nullable(last.league, (v) => text(v, `${p}.last.league`, MAX_NAME))
    categoryKey(last.categoryId, `${p}.last.categoryId`)
    if (version >= 15) nullable(last.score, (v) => text(v, `${p}.last.score`, 20, SCORE))
    if ('manuallyClosed' in run && typeof run.manuallyClosed !== 'boolean') fail(`${p}.manuallyClosed`, 'doğru/yanlış bekleniyor')
  })
}

/**
 * Gerçekleşen oran (sürüm 16). Pencere tam REALIZED_WINDOW_DAYS gündür ve hesap gününü aşmaz; kayıt defterindeki
 * her kategori sırayla bir kez bulunur; yüzde yalnızca n ≥ REALIZED_MIN_N iken vardır.
 */
function realized(value: unknown, path: string): void {
  if (value === null) return
  const r = object(value, path, MEMBER_KEYS.realized)
  const asOf = text(r.asOf, `${path}.asOf`, 10, DATE)
  const start = text(r.start, `${path}.start`, 10, DATE)
  const end = text(r.end, `${path}.end`, 10, DATE)
  if (end > asOf) fail(`${path}.end`, 'hesap gününden sonra olamaz')
  if (shiftDate(end, -(REALIZED_WINDOW_DAYS - 1)) !== start) fail(`${path}.start`, `pencere ${REALIZED_WINDOW_DAYS} gün olmalı`)
  const rows = array(r.categories, `${path}.categories`, CATEGORIES.length)
  if (rows.length !== CATEGORIES.length) fail(`${path}.categories`, 'her kategori bir kez bulunmalı')
  rows.forEach((entry, i) => {
    const p = `${path}.categories[${i}]`
    const row = object(entry, p, MEMBER_KEYS.realizedCategory)
    if (categoryKey(row.categoryId, `${p}.categoryId`) !== CATEGORIES[i].id) fail(`${p}.categoryId`, 'kayıt defterindeki sırayla olmalı')
    const n = integer(row.n, `${p}.n`, 0, COUNT_MAX)
    if (n < REALIZED_MIN_N) {
      if (row.rate !== null) fail(`${p}.rate`, `n < ${REALIZED_MIN_N} iken yüzde bulunamaz`)
    } else integer(row.rate, `${p}.rate`, 0, 100)
  })
}

/** Paketi şemaya karşı denetler; uymuyorsa MemberPayloadError fırlatır. */
export function assertMemberPayload(value: unknown): asserts value is MemberPayload {
  const version = typeof value === 'object' && value !== null ? (value as Obj).v : undefined
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6 && version !== 7 && version !== 8 && version !== 9 && version !== 10 && version !== 11 && version !== 12 && version !== 13 && version !== 14 && version !== 15 && version !== 16 && version !== 17 && version !== 18 && version !== 19 && version !== 20) fail('paket.v', 'desteklenmeyen paket sürümü')
  const p = object(value, 'paket', (version as number) >= 16 ? MEMBER_KEYS.payload : (version as number) >= 8 ? MEMBER_KEYS.payloadV15 : MEMBER_KEYS.payloadV7)
  integer(p.n, 'paket.n', 1, COUNT_MAX)
  text(p.publishedAt, 'paket.publishedAt', 24, ISO)
  const texts = object(p.texts, 'paket.texts', MEMBER_KEYS.texts)
  for (const { key, maxLength } of MEMBER_TEXT_FIELDS) text(texts[key], `paket.texts.${key}`, maxLength)
  const days = array(p.days, 'paket.days', MAX_DAYS)
  if (days.length === 0) fail('paket.days', 'en az bir gün bekleniyor')
  days.forEach((d, i) => day(d, `paket.days[${i}]`, p.v as number))
  const root = object(p.statistics, 'paket.statistics', MEMBER_KEYS.statsRoot)
  stats(root.all, 'paket.statistics.all', p.v as number)
  stats(root.shared, 'paket.statistics.shared', p.v as number)
  if ((p.v as number) >= 8) streak(p.streak, 'paket.streak', p.v as number)
  if ((p.v as number) >= 16) realized(p.realized, 'paket.realized')
}

// ---------------------------------------------------------------- üye tarafında okuma (yalnızca takım bölümü toleranslı)

const pick = (value: unknown, keys: readonly string[]): Obj | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const source = value as Obj
  return Object.fromEntries(keys.filter((k) => k in source).map((k) => [k, source[k]]))
}

/** Takım bölümünden yalnızca bilinen anahtarlar (iç içe); bilinmeyenler yok sayılır */
function knownTeam(value: unknown, version: number): Obj {
  const t = pick(value, MEMBER_KEYS.teamOptional) ?? {}
  const side = (raw: unknown): Obj | null => {
    const s = pick(raw, version >= 18 ? MEMBER_KEYS.teamSideOptionalV18 : MEMBER_KEYS.teamSideOptional)
    if (!s) return null
    for (const key of ['over25', 'cleanSheet'] as const) if (key in s) s[key] = pick(s[key], MEMBER_KEYS.teamRate)
    for (const key of ['first30For', 'first30Against'] as const) if (key in s) s[key] = pick(s[key], MEMBER_KEYS.teamShare)
    if (Array.isArray(s.scorers)) s.scorers = s.scorers.map((p) => pick(p, MEMBER_KEYS.teamScorer))
    if (Array.isArray(s.absent)) s.absent = s.absent.map((p) => pick(p, MEMBER_KEYS.teamAbsent))
    if (Array.isArray(s.assists)) s.assists = s.assists.map((p) => pick(p, MEMBER_KEYS.teamAssist))
    return Object.keys(s).length > 0 ? s : null
  }
  for (const key of ['home', 'away'] as const) {
    if (!(key in t)) continue
    const s = side(t[key])
    if (s) t[key] = s
    else delete t[key]
  }
  if ('h2h' in t) t.h2h = pick(t.h2h, MEMBER_KEYS.teamH2h)
  return t
}

/**
 * ÜYE SİTESİNİN paket okuyucusu: tam şema denetimi, tek fark takım bölümüdür (sürüm 17+). Takım bölümünün içindeki
 * bilinmeyen anahtarlar yok sayılır (sonraki sürümlerde eklenen takım alanı eski üye sitesini bozmasın); bölüm yine
 * de şemaya uymuyorsa yalnızca o maçın takım bölümü boşaltılır, kartın geri kalanı gösterilir. Paketin diğer bütün
 * alanları için davranış assertMemberPayload ile aynıdır. Admin tarafı (kurucu, sızıntı taraması, şifreleme) katı
 * denetimi kullanır.
 */
export function readMemberPayload(value: unknown): MemberPayload {
  const version = typeof value === 'object' && value !== null ? (value as Obj).v : undefined
  if (typeof version === 'number' && version >= 17 && Array.isArray((value as Obj).days)) {
    for (const d of (value as Obj).days as unknown[]) {
      const matches = typeof d === 'object' && d !== null ? (d as Obj).matches : undefined
      if (!Array.isArray(matches)) continue
      for (const m of matches) {
        if (typeof m !== 'object' || m === null || !('team' in m)) continue
        const entry = m as Obj
        const known = knownTeam(entry.team, version)
        try {
          team(known, 'takım', (d as Obj).date, version)
          entry.team = known
        } catch {
          entry.team = {}
        }
      }
    }
  }
  assertMemberPayload(value)
  return value
}
