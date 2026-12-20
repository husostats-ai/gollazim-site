import { buildMatchId } from '../csv/importer'
import { normalizeHeader } from '../csv/values'
import type { Match, MatchResult, MatchStatus } from '../../types'
import type { ScoreDraft, ScoreField } from './validation'

/**
 * "API sonuçlarını içe aktar": yerel `npm run sonuc-cek` aracının yazdığı JSON'u okur ve admin'deki maçlarla
 * eşleştirir. Dosyada anahtar yoktur, burada da ağ isteği yoktur. Kayıt elle girişle aynı fonksiyondan
 * (saveResult) yapılır; bu modül yalnızca önizlemeyi ve formdaki taslağı üretir.
 */

export const API_RESULT_FILE_TYPE = 'gollazim-api-sonuc'
export const API_RESULT_FILE_VERSION = 1

const SCORE_FIELDS: ScoreField[] = ['htHome', 'htAway', 'ftHome', 'ftAway', 'cornersHome', 'cornersAway', 'cardsHome', 'cardsAway']

export const FIELD_LABELS: Record<ScoreField | 'status', string> = {
  htHome: 'İY ev',
  htAway: 'İY dep',
  ftHome: 'MS ev',
  ftAway: 'MS dep',
  cornersHome: 'Korner ev',
  cornersAway: 'Korner dep',
  cardsHome: 'Kart ev',
  cardsAway: 'Kart dep',
  status: 'Durum',
}

export interface ApiResultRow {
  apiId: number
  date: string
  time: string
  league: string
  home: string
  away: string
  status: 'completed'
  htHome: number | null
  htAway: number | null
  ftHome: number | null
  ftAway: number | null
  cornersHome: number | null
  cornersAway: number | null
  cardsHome: number | null
  cardsAway: number | null
  eksik: string[]
  /** API toplamı 0 olduğu için boş aktarılan alanlar: 'kart' / 'korner' */
  dogrulanamadi: string[]
  /** 'iyGolDakika': İY skoru gol dakikalarıyla uyuşmuyor (yalnızca uyarı, düzeltilmez) */
  uyari: string[]
  /** API gol dakikaları ("45+2" biçimi dahil); eski dosyalarda yok */
  golDakikalari: { home: string[]; away: string[] } | null
}

export interface ApiUnfinishedRow {
  apiId: number
  date: string
  time: string
  league: string
  home: string
  away: string
  /** ertelendi / iptal / devam / baslamadi */
  durum: string
  apiDurum: string
}

export interface ApiResultFile {
  tarih: string
  uretildi: string
  sonuclar: ApiResultRow[]
  bitmeyenler: ApiUnfinishedRow[]
}

export class ApiResultFileError extends Error {}

const isCount = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const textList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Dosyayı doğrular. Biçim tanınmazsa ApiResultFileError; tek tek bozuk satırlar atlanmaz, dosya reddedilir. */
export function parseApiResultFile(text: string): ApiResultFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ApiResultFileError('Dosya JSON değil.')
  }
  const r = raw as Record<string, unknown>
  if (!r || typeof r !== 'object' || r.tur !== API_RESULT_FILE_TYPE) {
    throw new ApiResultFileError('Bu dosya bir API sonuç dosyası değil (npm run sonuc-cek çıktısı bekleniyor).')
  }
  if (r.surum !== API_RESULT_FILE_VERSION) throw new ApiResultFileError(`Desteklenmeyen dosya sürümü: ${String(r.surum)}.`)
  if (!isDay(r.tarih)) throw new ApiResultFileError('Dosyada geçerli bir tarih yok.')
  if (!Array.isArray(r.sonuclar) || !Array.isArray(r.bitmeyenler)) throw new ApiResultFileError('Dosyada sonuç listesi yok.')

  const base = (x: Record<string, unknown>, i: number, list: string) => {
    if (!isDay(x.date) || !isText(x.home) || !isText(x.away)) throw new ApiResultFileError(`${list} ${i + 1}. satır: tarih ya da takım adı eksik.`)
    return {
      apiId: typeof x.apiId === 'number' ? x.apiId : 0,
      date: x.date,
      time: typeof x.time === 'string' ? x.time : '',
      league: typeof x.league === 'string' ? x.league : '',
      home: x.home,
      away: x.away,
    }
  }
  const sonuclar = (r.sonuclar as Record<string, unknown>[]).map((x, i): ApiResultRow => {
    const row = base(x, i, 'Sonuç')
    for (const f of SCORE_FIELDS) {
      if (!isCount(x[f])) throw new ApiResultFileError(`Sonuç ${i + 1}. satır: ${f} boş ya da sıfır veya pozitif tam sayı olmalı.`)
    }
    const scores = Object.fromEntries(SCORE_FIELDS.map((f) => [f, x[f] as number | null])) as Record<ScoreField, number | null>
    const minutes = x.golDakikalari as { home?: unknown; away?: unknown } | undefined
    const golDakikalari =
      minutes && Array.isArray(minutes.home) && Array.isArray(minutes.away) ? { home: minutes.home.map(String), away: minutes.away.map(String) } : null
    return verifyRow({ ...row, status: 'completed', ...scores, eksik: textList(x.eksik), dogrulanamadi: textList(x.dogrulanamadi), uyari: textList(x.uyari), golDakikalari })
  })
  const bitmeyenler = (r.bitmeyenler as Record<string, unknown>[]).map((x, i): ApiUnfinishedRow => ({
    ...base(x, i, 'Bitmeyen'),
    durum: typeof x.durum === 'string' ? x.durum : '',
    apiDurum: typeof x.apiDurum === 'string' ? x.apiDurum : '',
  }))
  return { tarih: r.tarih, uretildi: typeof r.uretildi === 'string' ? r.uretildi : '', sonuclar, bitmeyenler }
}

/** İlk yarı golü: dakikanın taban değeri 45 ve altı ("45+3" ilk yarı uzatmasıdır) */
export const firstHalfGoals = (minutes: string[]): number => minutes.filter((x) => Number.parseInt(x, 10) <= 45).length

/**
 * Dosyadan bağımsız olarak (eski dosyalar dahil) aynı kurallar uygulanır:
 * - kart / korner toplamı 0 ise alan boş aktarılır ve "doğrulanamadı" işaretlenir (FootyStats eksik veriyi 0 verebilir);
 * - İY skoru gol dakikalarıyla (45' ve öncesi) uyuşmuyorsa uyarı eklenir; skor düzeltilmez. Dakika listesi maç
 *   sonucuyla tutarlı değilse karar verilmez.
 */
export function verifyRow(row: ApiResultRow): ApiResultRow {
  const out = { ...row, dogrulanamadi: [...row.dogrulanamadi], uyari: [...row.uyari] }
  const blank = (label: string, home: ScoreField, away: ScoreField) => {
    if (out[home] === 0 && out[away] === 0) {
      out[home] = null
      out[away] = null
    }
    if (out[home] === null && row[home] === 0 && row[away] === 0 && !out.dogrulanamadi.includes(label)) out.dogrulanamadi.push(label)
  }
  blank('kart', 'cardsHome', 'cardsAway')
  blank('korner', 'cornersHome', 'cornersAway')
  if (htMinuteMismatch(out, out.htHome, out.htAway) && !out.uyari.includes('iyGolDakika')) out.uyari.push('iyGolDakika')
  return out
}

/**
 * Verilen İY skoru API'nin gol dakikalarıyla uyuşmuyor mu? Dakika listesi API maç sonucuyla tutarlı değilse
 * (ya da dakika yoksa) karar verilmez: false.
 */
export function htMinuteMismatch(row: ApiResultRow, htHome: number | null, htAway: number | null): boolean {
  const m = row.golDakikalari
  if (!m || htHome === null || htAway === null || m.home.length !== row.ftHome || m.away.length !== row.ftAway) return false
  return firstHalfGoals(m.home) !== htHome || firstHalfGoals(m.away) !== htAway
}

/** API satırının elle girilmiş sonuçtan farkı: yalnızca API'nin değer verdiği alanlar karşılaştırılır */
export interface FieldDiff {
  field: ScoreField | 'status'
  manual: number | string | null
  api: number | string | null
}

export interface ImportItem {
  match: Match
  api: ApiResultRow
  existing: MatchResult | undefined
  /**
   * new: elle sonuç yok, kaydedilebilir (varsayılan seçili)
   * same: elle sonuç API ile aynı, yazılmaz
   * conflict: elle sonuç farklı; yalnızca kullanıcı seçerse yazılır (varsayılan seçili değil)
   * unlisted: elle sonuç yok ve maç o günün analiz listelerinde yok; kaydedilemez (isSavable)
   */
  kind: 'new' | 'same' | 'conflict' | 'unlisted'
  diffs: FieldDiff[]
  /** API'de boş olup elle girilmiş değeri olan alanlar: API yazılsa da elle değer korunur */
  keptManual: ScoreField[]
  /** Elle girilmiş İY skoru API'nin gol dakikalarıyla uyuşmuyor (yalnızca uyarı) */
  manualHtMismatch: boolean
  /** API bir takıma 0 kart veriyor, elle girilen ≥ 2: satır varsayılan seçili gelmez, "API şüpheli (0 kart)" etiketi */
  suspectZeroCards: ('home' | 'away')[]
}

/** Elle girilen kart bu sayıdan azsa API'nin 0'ı şüpheli sayılmaz */
export const SUSPECT_ZERO_CARDS_MANUAL_MIN = 2

/** API 0 kart, elle ≥ 2 olan taraflar */
export function suspectZeroCards(api: Pick<ApiResultRow, 'cardsHome' | 'cardsAway'>, existing: Pick<MatchResult, 'cardsHome' | 'cardsAway'> | undefined): ('home' | 'away')[] {
  if (!existing) return []
  const sides: ('home' | 'away')[] = []
  if (api.cardsHome === 0 && (existing.cardsHome ?? -1) >= SUSPECT_ZERO_CARDS_MANUAL_MIN) sides.push('home')
  if (api.cardsAway === 0 && (existing.cardsAway ?? -1) >= SUSPECT_ZERO_CARDS_MANUAL_MIN) sides.push('away')
  return sides
}

export interface ImportPlan {
  date: string
  items: ImportItem[]
  /** İY skoru olmayan biten maçlar: "Tamamlandı" kaydı İY ister, yazılamaz */
  noHalfTime: { api: ApiResultRow; match: Match | undefined }[]
  /** Admin'de eşi olmayan API sonuçları; aynı günde bir takımı tutan admin maçı varsa ad farkı olarak gösterilir */
  unmatched: { api: ApiResultRow; candidate: Match | undefined }[]
  /** Ertelenen, iptal, devam eden: yazılmaz, yalnızca gösterilir */
  unfinished: { api: ApiUnfinishedRow; match: Match | undefined }[]
  /** O günün admin maçlarından dosyada sonucu olmayanlar */
  adminWithoutApi: Match[]
}

const idOf = (row: { date: string; home: string; away: string }) => buildMatchId(row.date, row.home, row.away)

/** Aynı günde ev ya da deplasman adı tutan tek admin maçı (takım adı farkı adayı) */
function candidateFor(row: { home: string; away: string }, dayMatches: Match[]): Match | undefined {
  const h = normalizeHeader(row.home)
  const a = normalizeHeader(row.away)
  const hits = dayMatches.filter((m) => normalizeHeader(m.home) === h || normalizeHeader(m.away) === a)
  return hits.length === 1 ? hits[0] : undefined
}

/**
 * Önizleme planı. dayMatches: dosyanın günündeki admin maçları; results: o maçların kayıtlı sonuçları;
 * listedIds: o günün analiz listelerindeki maçlar (relevantMatchIds). Hiçbir şey yazmaz.
 */
export function planImport(
  file: ApiResultFile,
  dayMatches: Match[],
  results: Record<string, MatchResult | undefined>,
  listedIds: ReadonlySet<string>,
): ImportPlan {
  const byId = new Map(dayMatches.map((m) => [m.id, m]))
  const seen = new Set<string>()
  const plan: ImportPlan = { date: file.tarih, items: [], noHalfTime: [], unmatched: [], unfinished: [], adminWithoutApi: [] }

  for (const api of file.sonuclar) {
    const match = byId.get(idOf(api))
    if (match) seen.add(match.id)
    if (!match) {
      plan.unmatched.push({ api, candidate: candidateFor(api, dayMatches) })
      continue
    }
    if (api.htHome === null || api.ftHome === null) {
      plan.noHalfTime.push({ api, match })
      continue
    }
    const existing = results[match.id]
    const diffs: FieldDiff[] = []
    const keptManual: ScoreField[] = []
    if (existing) {
      for (const f of SCORE_FIELDS) {
        const manual = existing[f] ?? null
        if (api[f] === null) {
          if (manual !== null) keptManual.push(f)
        } else if (manual !== api[f]) diffs.push({ field: f, manual, api: api[f] })
      }
      if (existing.status !== 'completed') diffs.push({ field: 'status', manual: existing.status, api: 'completed' })
    }
    const manualHtMismatch = !!existing && htMinuteMismatch(api, existing.htHome, existing.htAway)
    const kind: ImportItem['kind'] = existing ? (diffs.length === 0 ? 'same' : 'conflict') : listedIds.has(match.id) ? 'new' : 'unlisted'
    plan.items.push({ match, api, existing, kind, diffs, keptManual, manualHtMismatch, suspectZeroCards: suspectZeroCards(api, existing) })
  }
  for (const api of file.bitmeyenler) {
    const match = byId.get(idOf(api))
    if (match) seen.add(match.id)
    plan.unfinished.push({ api, match })
  }
  plan.adminWithoutApi = dayMatches.filter((m) => !seen.has(m.id))
  return plan
}

/**
 * İçe aktarmanın sonuç yazabileceği maçlar: o günün analiz listelerinde (herhangi bir kategori, yüzde sırasıyla
 * ilk 15; listedMatchesOf ile aynı kural) yer alan maçlar, dondurulmuş önerisi olan maçlar ve widget uyarısı
 * dondurulmuş maçlar. Listede olmayan maçın sonucu öneri üretmez ama skor tahmini istatistiklerine (ve maça
 * yazılan skor modeli / takım golü anlık görüntülerine) girer; bu yüzden içe aktarmayla kaydedilmez.
 */
export function relevantMatchIds(dayMatches: Match[], listed: readonly Match[], frozenPickMatchIds: Iterable<string>): Set<string> {
  const ids = new Set<string>([...listed.map((m) => m.id), ...frozenPickMatchIds])
  for (const m of dayMatches) if (m.uyariAtFreeze) ids.add(m.id)
  return ids
}

/** Kullanıcının seçebileceği ve kaydedilebilecek satır: yeni (listede) ya da elle sonuçtan farklı */
export const isSavable = (item: ImportItem): boolean => item.kind === 'new' || item.kind === 'conflict'

/**
 * Kaydedilecek form taslağı. API'nin boş bıraktığı alan elle girilmiş değeri korur (elle değer silinmez);
 * "API şüpheli (0 kart)" tarafında da elle girilen kart korunur.
 * Taslak saveResult'a verilir: doğrulama, dondurma ve diğer bütün yan işler elle girişle aynıdır.
 */
export function draftFor(item: ImportItem): { draft: ScoreDraft; status: MatchStatus } {
  // "API şüpheli (0 kart)": o tarafın kartı API'nin 0'ı ile değil, elle girilen değerle kalır.
  const keepManual = new Set<ScoreField>(item.suspectZeroCards.map((side) => (side === 'home' ? 'cardsHome' : 'cardsAway')))
  const draft = Object.fromEntries(
    SCORE_FIELDS.map((f) => {
      const v = keepManual.has(f) ? (item.existing?.[f] ?? null) : (item.api[f] ?? item.existing?.[f] ?? null)
      return [f, v === null ? '' : String(v)]
    }),
  ) as ScoreDraft
  return { draft, status: 'completed' }
}
