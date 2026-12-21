import type { CategoryId } from '../../config/categories'
import type { Match, TeamApiStats } from '../../types'

// Kategoriye özel bilgi notu satırları (yalnızca admin kartı ve AI prompt'u; üye paketine ve üye sitesine GİRMEZ).
// Kaynak: API takım verisinin saklı v2 alanları (teamExtras.home/away.stats): ev sahibi için kendi EVİNDEKİ, deplasman
// için DIŞARIDAKİ maçları. Yüzdeler bu sezon o takımın geçmiş maçlarında gerçekleşme oranıdır; tahmin ya da olasılık
// değildir. Hiçbir hesaba, eşiğe, yıldıza, sıralamaya ve elemeye girmez. Satır her zaman iki tarafı birlikte yazar:
// bir tarafın maç sayısı CATEGORY_NOTE_MIN_N'den azsa ya da değeri eksik / tutarsızsa satır HİÇ üretilmez.

/** Bir tarafın en az maç sayısı (ev sahibinin ev maçı, deplasmanın dış maçı) */
export const CATEGORY_NOTE_MIN_N = 5
/** Satır sayısı üst sınırı */
export const CATEGORY_NOTE_MAX_LINES = 3
/** Kartın ve prompt'un uyarısı */
export const CATEGORY_NOTE_DISCLAIMER = 'bilgi notu, tahmin değildir'

type Kind = 'over25' | 'btts' | 'cleanSheet' | 'goals' | 'firstHalf' | 'minutes'

/**
 * Kategori → satır türleri (sırasıyla). Listede olmayan kategoride (korner, kart) satır yok.
 * - 2.5 ÜST: 2.5 ÜST biten maç, maç başı gol
 * - 3.5 / 4.5 ÜST: maç başı gol, en yoğun gol dilimi
 * - KG VAR: KG VAR biten maç, kalesini gole kapattığı maç
 * - 2.5 ÜST & KG VAR: 2.5 ÜST ve KG VAR biten maç
 * - İLK YARI 0.5 / 1.5 ÜST: ilk yarıda gol attığı / yediği maç, en yoğun gol dilimi
 * - 2. YARI 0.5 ÜST: en yoğun gol dilimi
 * - Taraf & Gol: maç başı gol, kalesini gole kapattığı maç
 */
export const CATEGORY_NOTE_KINDS: Partial<Record<CategoryId, readonly Kind[]>> = {
  over25: ['over25', 'goals'],
  over35: ['goals', 'minutes'],
  over45: ['goals', 'minutes'],
  btts: ['btts', 'cleanSheet'],
  over25btts: ['over25', 'btts'],
  ht05: ['firstHalf', 'minutes'],
  ht15: ['firstHalf', 'minutes'],
  sh05: ['minutes'],
  homeWin15: ['goals', 'cleanSheet'],
  homeWin25: ['goals', 'cleanSheet'],
  awayWin15: ['goals', 'cleanSheet'],
  awayWin25: ['goals', 'cleanSheet'],
}

type Side = 'home' | 'away'
const SIDE_LABEL: Record<Side, string> = { home: 'Ev sahibi evinde', away: 'Deplasman dışarıda' }

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const pct = (part: number, whole: number): number => Math.round((part * 100) / whole)
/** Maç sayısı: ev sahibinin ev, deplasmanın dış maçları (sezon oranlarının maç sayısı) */
const playedOf = (stats: TeamApiStats, side: Side): number | null => {
  const n = stats.rates[side].played
  return isCount(n) && n >= CATEGORY_NOTE_MIN_N ? n : null
}

/** Tek tarafın metni; veri yoksa ya da tutarsızsa null */
function sideText(kind: Kind, stats: TeamApiStats, side: Side): string | null {
  const n = playedOf(stats, side)
  if (n === null) return null
  const rate = (label: string, count: number | null) => (isCount(count) && count <= n ? `${label} ${count}/${n} (%${pct(count, n)})` : null)
  switch (kind) {
    case 'over25':
      return rate('2.5 ÜST', stats.rates[side].over25.count)
    case 'btts':
      return rate('KG VAR', stats.rates[side].btts.count)
    case 'cleanSheet':
      return rate('kalesini gole kapattı', stats.rates[side].cleanSheet.count)
    case 'goals': {
      const g = stats.homeAway[side]
      if (!g || g.played !== n || !isCount(g.scored) || !isCount(g.conceded)) return null
      return `${n} maçta ${g.scored} attı, ${g.conceded} yedi`
    }
    case 'firstHalf': {
      const f = stats.firstHalf[side]
      const ok = (v: number | null): v is number => isCount(v) && v <= 100
      if (!ok(f.scoredPct) || !ok(f.concededPct)) return null
      return `ilk yarıda gol attığı maç %${f.scoredPct}, yediği %${f.concededPct} (${n} maç)`
    }
    case 'minutes': {
      const m = stats.minutes15[side]
      const buckets = stats.minutes15.buckets
      const recorded = m.recorded
      if (!isCount(recorded) || recorded < CATEGORY_NOTE_MIN_N || recorded > n) return null
      if (m.scored.length !== buckets.length || m.conceded.length !== buckets.length) return null
      // Maçlarındaki goller (attığı + yediği); bir dilim eksikse satır yok
      const goals = buckets.map((_, i) => (isCount(m.scored[i]) && isCount(m.conceded[i]) ? m.scored[i]! + m.conceded[i]! : null))
      if (goals.some((g) => g === null)) return null
      const total = (goals as number[]).reduce((a, b) => a + b, 0)
      if (total === 0) return null
      // En yoğun dilim; eşitlikte erken olan
      const top = (goals as number[]).reduce((best, g, i, all) => (g > all[best] ? i : best), 0)
      const label = buckets[top].replace('-', '–')
      return `en yoğun gol dilimi ${label} dk, ${goals[top]}/${total} gol (%${pct(goals[top]!, total)}), ${recorded} maç`
    }
  }
}

/**
 * (maç, kategori) → 0–3 kısa satır. Takım verisi maçın teamExtras alanındadır (ev sahibi: home.stats, deplasman:
 * away.stats). İki taraftan biri yoksa ya da yetersizse o satır yazılmaz; hiçbir satır yoksa boş dizi.
 */
export function categoryNoteLines(match: Pick<Match, 'teamExtras'>, categoryId: CategoryId): string[] {
  const home = match.teamExtras?.home?.stats
  const away = match.teamExtras?.away?.stats
  const kinds = CATEGORY_NOTE_KINDS[categoryId]
  if (!home || !away || !kinds) return []
  return kinds
    .flatMap((kind) => {
      const h = sideText(kind, home, 'home')
      const a = sideText(kind, away, 'away')
      return h && a ? [`${SIDE_LABEL.home}: ${h} · ${SIDE_LABEL.away}: ${a}`] : []
    })
    .slice(0, CATEGORY_NOTE_MAX_LINES)
}

/** Birden çok kategori (AI prompt'u: maçta sorulan kategoriler) için satırlar; aynı satır bir kez */
export const categoryNoteLinesFor = (match: Pick<Match, 'teamExtras'>, categoryIds: readonly CategoryId[]): string[] => [...new Set(categoryIds.flatMap((id) => categoryNoteLines(match, id)))]
