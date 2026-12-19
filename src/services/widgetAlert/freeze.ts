import { isCategoryId, type CategoryId } from '../../config/categories'
import { WIDGET_ALERT } from '../../config/widgetAlert'
import type { Match, UyariFreeze } from '../../types'
import { isAfterKickoff } from '../story/shared'
import { TODAY_LEAGUE_CATEGORIES, TODAY_LEAGUE_OTHER_CATEGORIES } from '../stats/todayLeagues'
import type { AlertTarget } from './build'

// ADMIN ÖLÇÜMÜ: widget uyarısını maç kaydında dondurma (Match.uyariAtFreeze). Yalnızca İstatistik › Uyarı
// istatistikleri okur; analiz, liste, üye paketi, görseller ve AI prompt'u kullanmaz.

/** Bir maç için yazılacak değer; undefined alanı kaldırır */
export interface UyariFreezeUpdate {
  matchId: string
  value: UyariFreeze | undefined
}

const sameFreeze = (a: UyariFreeze | undefined, b: UyariFreeze | undefined): boolean =>
  JSON.stringify(a && { ...a, frozenAt: '' }) === JSON.stringify(b && { ...b, frozenAt: '' })

/**
 * Widget bildirimi gitti mi: maç saati biliniyorsa başlamadan DAKIKA_ONCE dakika önce (widget'ın bildirim anı),
 * bilinmiyorsa maç günü geçtiyse.
 */
export function isAfterNotification(match: Pick<Match, 'date' | 'time'>, now: string): boolean {
  if (match.time && /^\d{2}:\d{2}$/.test(match.time)) {
    const shifted = new Date(new Date(now).getTime() + WIDGET_ALERT.DAKIKA_ONCE * 60_000).toISOString()
    return isAfterKickoff(match, shifted)
  }
  return isAfterKickoff(match, now)
}

/**
 * Eski kurala göre oluşmuş (kural alanı olmayan) kayıtta, maçın o gün listesinde olmadığı kategorilerin satırlarını
 * eskiKural ile işaretler; listede olduğu kategorilerin satırları yeni kurala da uyar, işaretlenmez. Yeni kural
 * kaydına (kural: 2) dokunulmaz. Değişiklik yoksa aynı nesne döner.
 */
export function markOldRuleLines(freeze: UyariFreeze, listedCategories: readonly CategoryId[]): UyariFreeze {
  if (freeze.kural === 2) return freeze
  let changed = false
  const lines = freeze.lines.map((l) => {
    const old = !listedCategories.includes(l.categoryId)
    if (old === (l.eskiKural === true)) return l
    changed = true
    const { eskiKural: _e, ...rest } = l
    return old ? { ...rest, eskiKural: true as const } : rest
  })
  return changed ? { ...freeze, lines } : freeze
}

/**
 * "Widget uyarı dosyası indir" anında yazılacaklar. Yalnızca o günün (day) maçlarına dokunur:
 * - bildirimi gitmiş (başlamasına DAKIKA_ONCE dakikadan az kalmış) ve o gün dondurulmuş maç: kayıt SİLİNMEZ ve
 *   yeniden yazılmaz (giden bildirim budur); yalnızca eski kurala göre oluşmuşsa, maçın o kategorinin listesinde
 *   olmadığı satırlar eskiKural ile işaretlenir (listedCategories: günün kategori listeleri);
 * - dosyadaki diğer maçlar: yeni kurala göre dondurulur (aynı gün yeniden basılırsa güncellenir);
 * - aynı gün daha önce dondurulmuş, bildirimi gitmemiş ama artık dosyada olmayan maç: kaldırılır (listeden çıktı);
 * - başka güne ait kayıt ve günün diğer maçları değişmez.
 * İçeriği değişmeyen kayıt yeniden yazılmaz (dondurma anı korunur).
 */
export function uyariFreezeUpdates(
  day: string,
  targets: readonly AlertTarget[],
  dayMatches: readonly Match[],
  now: string,
  listedCategories: ReadonlyMap<string, readonly CategoryId[]>,
): UyariFreezeUpdate[] {
  const byId = new Map(targets.map((t) => [t.matchId, t]))
  const out: UyariFreezeUpdate[] = []
  for (const match of dayMatches) {
    if (match.date !== day) continue
    const target = byId.get(match.id)
    const current = match.uyariAtFreeze
    if (current?.day === day && isAfterNotification(match, now)) {
      const marked = markOldRuleLines(current, listedCategories.get(match.id) ?? [])
      if (marked !== current) out.push({ matchId: match.id, value: marked })
    } else if (target) {
      const value: UyariFreeze = {
        day,
        iyListe: target.iyListe,
        lines: target.lines.map((l) => ({ categoryId: l.categoryId, category: l.category, hit: l.hit, n: l.n, percent: l.percent })),
        frozenAt: now,
        kural: 2,
      }
      if (current?.day === day && sameFreeze(current, value)) continue
      out.push({ matchId: match.id, value })
    } else if (current?.day === day) {
      out.push({ matchId: match.id, value: undefined })
    }
  }
  return out
}

// --- Yerel uyarı kaydından (~/gollazim-analiz/uyari-kayit.jsonl) içe aktarma ---

const ID_BY_LABEL = new Map<string, CategoryId>([...TODAY_LEAGUE_CATEGORIES, ...TODAY_LEAGUE_OTHER_CATEGORIES].map((c) => [c.label, c.id]))

interface KayitRow {
  day: string
  home: string
  away: string
  iyListe: boolean
  category: string | null
  hit: number | null
  n: number | null
  percent: number | null
  publishedAt: string
}

const isRow = (v: unknown): v is KayitRow => {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  const num = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x))
  return (
    typeof r.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.day) &&
    typeof r.home === 'string' && typeof r.away === 'string' &&
    typeof r.iyListe === 'boolean' &&
    (r.category === null || typeof r.category === 'string') &&
    num(r.hit) && num(r.n) && num(r.percent) &&
    typeof r.publishedAt === 'string' && !Number.isNaN(Date.parse(r.publishedAt))
  )
}

export interface KayitImport {
  updates: UyariFreezeUpdate[]
  /** Kayıtta olup admin'de (gün + ev + deplasman) bulunamayan maçlar */
  notFound: string[]
  /** Zaten o gün için dondurulmuş olduğu için dokunulmayan maçlar */
  skipped: number
  /** Okunamayan satır sayısı */
  badLines: number
}

/**
 * Yerel kayıt satırlarından uyariAtFreeze. Her gün için yalnızca SON yayının (en geç publishedAt) satırları
 * kullanılır. Maç, gün + ev + deplasman adıyla eşleşir. O gün için zaten dondurulmuş maçın üzerine yazılmaz
 * (asıl dondurma kayıttan önceliklidir). Bilinmeyen kategori etiketli satır atlanır.
 */
export function importFromKayit(text: string, matchesByDay: ReadonlyMap<string, readonly Match[]>): KayitImport {
  const rows: KayitRow[] = []
  let badLines = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const v: unknown = JSON.parse(line)
      if (isRow(v)) rows.push(v)
      else badLines++
    } catch {
      badLines++
    }
  }
  const latest = new Map<string, string>()
  for (const r of rows) if ((latest.get(r.day) ?? '') < r.publishedAt) latest.set(r.day, r.publishedAt)

  const groups = new Map<string, { day: string; home: string; away: string; iyListe: boolean; publishedAt: string; lines: UyariFreeze['lines'] }>()
  for (const r of rows) {
    if (r.publishedAt !== latest.get(r.day)) continue
    const key = `${r.day}|${r.home}|${r.away}`
    const g = groups.get(key) ?? { day: r.day, home: r.home, away: r.away, iyListe: false, publishedAt: r.publishedAt, lines: [] }
    g.iyListe ||= r.iyListe
    if (r.category !== null && r.hit !== null && r.n !== null && r.percent !== null) {
      const id = ID_BY_LABEL.get(r.category)
      if (id && isCategoryId(id) && !g.lines.some((l) => l.categoryId === id)) g.lines.push({ categoryId: id, category: r.category, hit: r.hit, n: r.n, percent: r.percent })
    }
    groups.set(key, g)
  }

  const updates: UyariFreezeUpdate[] = []
  const notFound: string[] = []
  let skipped = 0
  for (const g of groups.values()) {
    if (!g.iyListe && g.lines.length === 0) continue
    const match = (matchesByDay.get(g.day) ?? []).find((m) => m.home === g.home && m.away === g.away)
    if (!match) {
      notFound.push(`${g.day} ${g.home} – ${g.away}`)
      continue
    }
    if (match.uyariAtFreeze?.day === g.day) {
      skipped++
      continue
    }
    updates.push({ matchId: match.id, value: { day: g.day, iyListe: g.iyListe, lines: g.lines, frozenAt: g.publishedAt } })
  }
  return { updates, notFound, skipped, badLines }
}

/** İçe aktarılacak günler (kayıt metnindeki) */
export function kayitDays(text: string): string[] {
  const days = new Set<string>()
  for (const line of text.split('\n')) {
    const m = /"day":"(\d{4}-\d{2}-\d{2})"/.exec(line)
    if (m) days.add(m[1])
  }
  return [...days].sort()
}
