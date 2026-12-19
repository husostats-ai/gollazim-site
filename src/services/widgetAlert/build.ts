import { WIDGET_ALERT } from '../../config/widgetAlert'
import type { CategoryId } from '../../config/categories'
import type { Match, Pick, Thresholds } from '../../types'
import { analyzeDay } from '../analysis/engine'
import type { SortMode } from '../analysis/types'
import { leagueNameOf } from '../stats/leagueStats'
import {
  buildTodayLeagues,
  listedCategoriesOf,
  TODAY_LEAGUE_CATEGORIES,
  TODAY_LEAGUE_OTHER_CATEGORIES,
  type TodayLeagueCell,
  type TodayLeagueRow,
} from '../stats/todayLeagues'
import { isAfterKickoff } from '../story/shared'

// ADMIN TARAFI: telefon widget'ının uyarı dosyası (uyari-ham.json). Yalnızca admin; üye sitesine ve üye
// paketine girmez. Yayın komutu (npm run yayinla, 3. argüman) dosyayı şifreleyip uyari.bin olarak yayınlar.
//
// Yeni bir seçim ya da sayım YOKTUR; mevcut kodlar kullanılır:
// - A (İY listesi): analyzeDay(...).ht05.predictions — admin'in İY 0.5 ÜST listesiyle aynı çağrı, aynı sıralama
//   (admin'in sıralama ayarı) ve aynı 15 sınırı (MAX_MATCHES_PER_CATEGORY).
// - B (lig satırı): buildTodayLeagues (İstatistik › "Bugünün ligleri", "24'te 22 tuttu · %91,7") ve günün kategori
//   listeleri listedCategoriesOf. Bir kategoride satır için ÜÇÜ de gerekir: (1) maç bugün O KATEGORİNİN listesinde,
//   (2) lig + kategori oranı ≥ ESIK_YUZDE, (3) n ≥ MIN_MAC. Başka bir kategoride listelenmiş olmak yetmez.
//   Yalnızca tuttu / tutmadı sayılır: sonucu girilmemiş ve Değerlendirilemedi kayıtlar sayılmaz.
// Başlamış (ya da saati bilinmeyen) maçlar dosyaya girmez: bildirim saati hesaplanamaz.

export const UYARI_VERSION = 1
export const UYARI_FILE_NAME = 'uyari-ham.json'

export interface AlertLine {
  /** Kısa kategori etiketi ("2Y 0.5 ÜST") */
  category: string
  hit: number
  n: number
  /** Bir ondalık (91.7) */
  percent: number
}

export interface AlertItem {
  league: string | null
  home: string
  away: string
  /** HH:mm (Europe/Istanbul), acik.json ile aynı */
  time: string
  iyListe: boolean
  lines: AlertLine[]
}

export interface AlertFile {
  uyariVersion: number
  /** YYYY-MM-DD (Europe/Istanbul), acik.json ile aynı */
  day: string
  generatedAt: string
  esik: number
  minMac: number
  items: AlertItem[]
}

export interface AlertInput {
  day: string
  /** Üretim anı (ISO); başlamış maçlar buna göre ayrılır */
  now: string
  /** Günün maçları */
  dayMatches: readonly Match[]
  /** Bütün dondurulmuş öneriler (geçmiş sayım) */
  picks: readonly Pick[]
  /** Önerilerin maç kayıtları (lig adı buradan okunur) */
  matches: readonly Match[]
  thresholds: Thresholds
  sortMode?: SortMode
  marketConflictLimit?: number
}

const LABELS = new Map<string, string>([...TODAY_LEAGUE_CATEGORIES, ...TODAY_LEAGUE_OTHER_CATEGORIES].map((c) => [c.id, c.label]))
const MAIN_IDS = new Set<string>(TODAY_LEAGUE_CATEGORIES.map((c) => c.id))

/** Eşik: oran ≥ ESIK_YUZDE VE n ≥ MIN_MAC (tam sayı karşılaştırması: 8/10 girer, 7/10 ve 9/12 girmez) */
export const passesThreshold = (cell: Pick_<TodayLeagueCell, 'decided' | 'won'>): boolean =>
  cell.decided >= WIDGET_ALERT.MIN_MAC && cell.won * 100 >= WIDGET_ALERT.ESIK_YUZDE * cell.decided

type Pick_<T, K extends keyof T> = { [P in K]: T[P] }

const cellOf = (row: TodayLeagueRow, id: string): TodayLeagueCell | null =>
  MAIN_IDS.has(id) ? row.cells[id as keyof TodayLeagueRow['cells']] : (row.others.find((l) => l.id === id)?.cell ?? null)

const hasTime = (m: Match): m is Match & { time: string } => typeof m.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)

/** Dosyadaki bir maçın kimliği ve satırlarının kategori kimlikleri (dondurma için; dosyaya yazılmaz) */
export interface AlertTarget {
  matchId: string
  iyListe: boolean
  lines: (AlertLine & { categoryId: CategoryId })[]
}

export function buildAlertFile(input: AlertInput): AlertFile {
  return buildAlertFileWithTargets(input).file
}

/** Dosya ve dosyadaki maçların kimlikleri (aynı seçim; uyariAtFreeze dondurması bunu kullanır) */
export function buildAlertFileWithTargets(input: AlertInput): {
  file: AlertFile
  targets: AlertTarget[]
  /** Günün kategori listeleri (maç → kategoriler); dondurmada eski kural satırlarını ayırmak için */
  listedCategories: Map<string, CategoryId[]>
} {
  const dayMatches = input.dayMatches.filter((m) => m.date === input.day)
  const analysis = analyzeDay([...dayMatches], input.thresholds, input.sortMode ?? 'percent', input.marketConflictLimit)
  const iyIds = new Set(analysis.ht05.predictions.slice(0, WIDGET_ALERT.IY_LISTE_MAX).map((p) => p.match.id))

  const listedCategories = listedCategoriesOf([...dayMatches], input.thresholds, input.marketConflictLimit)
  const listed = dayMatches.filter((m) => listedCategories.has(m.id))
  const listedIds = new Set(listed.map((m) => m.id))
  const rows = new Map(buildTodayLeagues(listed, [...input.picks], [...input.matches]).map((r) => [r.name, r]))

  const items: (AlertItem & { target: AlertTarget })[] = []
  for (const match of dayMatches) {
    const iyListe = iyIds.has(match.id)
    if (!iyListe && !listedIds.has(match.id)) continue
    if (!hasTime(match) || isAfterKickoff(match, input.now)) continue
    const row = listedIds.has(match.id) ? rows.get(leagueNameOf(match)) : undefined
    const withIds: AlertTarget['lines'] = []
    const inLists = listedCategories.get(match.id) ?? []
    if (row)
      for (const id of WIDGET_ALERT.KATEGORILER) {
        if (!inLists.includes(id)) continue
        const cell = cellOf(row, id)
        if (!cell || !passesThreshold(cell)) continue
        withIds.push({ categoryId: id, category: LABELS.get(id) ?? id, hit: cell.won, n: cell.decided, percent: Math.round((cell.won / cell.decided) * 1000) / 10 })
      }
    if (!iyListe && withIds.length === 0) continue
    // Alanlar tek tek yazılır: maçın diğer alanları (istatistik, oran, kimlik) dosyaya ulaşmaz.
    const lines: AlertLine[] = withIds.map((l) => ({ category: l.category, hit: l.hit, n: l.n, percent: l.percent }))
    items.push({ league: match.league?.trim() || null, home: match.home, away: match.away, time: match.time, iyListe, lines, target: { matchId: match.id, iyListe, lines: withIds } })
  }
  items.sort((a, b) => a.time.localeCompare(b.time) || a.home.localeCompare(b.home, 'tr') || a.away.localeCompare(b.away, 'tr'))
  const file: AlertFile = {
    uyariVersion: UYARI_VERSION,
    day: input.day,
    generatedAt: input.now,
    esik: WIDGET_ALERT.ESIK_YUZDE,
    minMac: WIDGET_ALERT.MIN_MAC,
    items: items.map(({ target: _target, ...item }) => item),
  }
  return { file, targets: items.map((i) => i.target), listedCategories }
}

/** Dosya metni: alan sırası sabit, izin listesiyle (fazladan alan yazılmaz) */
export function alertFileText(file: AlertFile): string {
  const clean: AlertFile = {
    uyariVersion: file.uyariVersion,
    day: file.day,
    generatedAt: file.generatedAt,
    esik: file.esik,
    minMac: file.minMac,
    items: file.items.map((i) => ({
      league: i.league,
      home: i.home,
      away: i.away,
      time: i.time,
      iyListe: i.iyListe,
      lines: i.lines.map((l) => ({ category: l.category, hit: l.hit, n: l.n, percent: l.percent })),
    })),
  }
  return JSON.stringify(clean, null, 2)
}
