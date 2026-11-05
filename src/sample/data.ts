import { SAMPLE_DATA_VERSION, SAMPLE_LIMIT } from '../config/samplePage'

// ornek.json: sayfaya giden TEK veri dosyası. Herkese açıktır; yalnızca gösterilen alanlar bulunur.
// Biçim scripts/lib/ornek-denetim.mjs ile de (yayın komutu ve derleme denetimi) birebir denetlenir.

export interface SampleItem {
  home: string
  away: string
  league: string | null
  /** HH:mm, Türkiye saati; bilinmiyorsa null */
  time: string | null
  /** Hazır yüzde (0-100) */
  percent: number
}

export interface SampleList {
  categoryId: string
  /** Üye listesindeki sırayla, en fazla SAMPLE_LIMIT */
  items: SampleItem[]
}

export interface SampleOpen {
  v: typeof SAMPLE_DATA_VERSION
  /** YYYY-MM-DD */
  day: string
  opensAt: string
  closesAt: string
  lists: SampleList[]
}

/** Süre dolunca yayındaki dosyanın hâli: hiçbir maç verisi yoktur */
export interface SampleClosed {
  v: typeof SAMPLE_DATA_VERSION
  closed: true
}

export type SampleData = SampleOpen | SampleClosed

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const exactKeys = (value: Record<string, unknown>, keys: string[]): boolean => {
  const own = Object.keys(value).sort()
  return own.length === keys.length && [...keys].sort().every((k, i) => own[i] === k)
}
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max
const isIso = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)

/** Biçime tam uyan dosyayı döner; uymayan (fazla alan, 5'ten fazla maç vb.) dosya null'dır ve gösterilmez. */
export function parseSampleData(value: unknown): SampleData | null {
  if (!isObject(value) || value.v !== SAMPLE_DATA_VERSION) return null
  if (value.closed === true) return exactKeys(value, ['v', 'closed']) ? { v: SAMPLE_DATA_VERSION, closed: true } : null
  if (!exactKeys(value, ['v', 'day', 'opensAt', 'closesAt', 'lists'])) return null
  if (typeof value.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.day) || !isIso(value.opensAt) || !isIso(value.closesAt) || !Array.isArray(value.lists)) return null
  const lists: SampleList[] = []
  for (const list of value.lists) {
    if (!isObject(list) || !exactKeys(list, ['categoryId', 'items']) || !isText(list.categoryId, 40) || !Array.isArray(list.items)) return null
    if (list.items.length === 0 || list.items.length > SAMPLE_LIMIT) return null
    const items: SampleItem[] = []
    for (const item of list.items) {
      if (!isObject(item) || !exactKeys(item, ['home', 'away', 'league', 'time', 'percent'])) return null
      if (!isText(item.home, 80) || !isText(item.away, 80)) return null
      if (item.league !== null && !isText(item.league, 120)) return null
      if (item.time !== null && !(typeof item.time === 'string' && /^\d{2}:\d{2}$/.test(item.time))) return null
      if (typeof item.percent !== 'number' || !Number.isFinite(item.percent) || item.percent < 0 || item.percent > 100) return null
      items.push({ home: item.home, away: item.away, league: item.league, time: item.time, percent: item.percent })
    }
    lists.push({ categoryId: list.categoryId, items })
  }
  return { v: SAMPLE_DATA_VERSION, day: value.day, opensAt: value.opensAt, closesAt: value.closesAt, lists }
}
