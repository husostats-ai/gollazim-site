import type { CategoryId } from '../../config/categories'
import type { Match, TeamAlias } from '../../types'
import { listCutoff, matchListing, type MatchListing } from './matching'
import { isRateType, NOTE_RULES, TEAM_LIST_STALE_DAYS, type FrozenTeamNote, type NoteRule, type RateRow, type ShotsRow, type TeamList } from './types'

// Admin kartındaki "Takım notları": yalnızca olgu (ham sayı önce, yüzde ikinci plan). Bahis ya da tavsiye
// dili kullanılmaz; çelişki işareti renk, simge ve metinle birlikte verilir (renk tek başına anlam taşımaz).

/** conflict: öneriyle ters yönde bilgi. support: aynı yönde bilgi (nötr gösterilir). neutral: yalnızca bilgi. */
export type NoteSignal = FrozenTeamNote['signal']

/** Notların çıktığı kartlar (yalnızca beş büyük lig maçlarında) */
export const TEAM_NOTE_CATEGORIES: readonly CategoryId[] = ['over25', 'btts', 'over25btts', 'ht05']

export interface TeamNote extends FrozenTeamNote {
  /** Maçtaki (CSV) takım adı: kartta HER ZAMAN bu yazım gösterilir (team listedeki yazımdır, yalnızca kayıt için) */
  csvTeam: string
}

export const TEAM_LIST_LABELS = {
  cleanSheet: 'Kalesini gole kapattığı maç',
  over25: '2.5 ÜST biten maç',
  shots: 'Maç başı şut',
} as const

/** Kartta notun etiketi: 2.5 ALT, 2.5 ÜST listesinden türetilir (O − 2.5 ÜST) */
export const RULE_LABELS: Record<NoteRule, string> = {
  cleanSheetHigh: TEAM_LIST_LABELS.cleanSheet,
  overHigh: TEAM_LIST_LABELS.over25,
  overLow: '2.5 ALT biten maç',
  shots: TEAM_LIST_LABELS.shots,
}

export const TEAM_NOTES_TITLE = 'Takım notları'
export const TEAM_NOTES_DISCLAIMER = 'bilgi notu, tahmin değildir'
export const TEAM_NOTE_STALE_TEXT = 'güncel olmayabilir'
export const SIDE_LABEL: Record<TeamNote['side'], string> = { home: 'Ev', away: 'Dep' }
/** Satırın başındaki metin; nötr notta yok */
export const SIGNAL_PREFIX: Record<NoteSignal, string> = { conflict: 'Çelişki', support: 'Aynı yönde', neutral: '' }
/** Kartta açık görünen en fazla satır; kalanlar "+N not daha" ile açılır */
export const TEAM_NOTES_VISIBLE = 3

/** Bir oran satırının tetiklediği kural (eşikler sabit, O ≥ 8); eşik altındaysa null */
export function rateRule(type: 'cleanSheet' | 'over25', row: RateRow): Exclude<NoteRule, 'shots'> | null {
  if (row.played < NOTE_RULES.minPlayed) return null
  if (type === 'cleanSheet') return row.percent >= NOTE_RULES.cleanSheetHigh ? 'cleanSheetHigh' : null
  if (row.percent <= NOTE_RULES.overLow) return 'overLow'
  if (row.percent >= NOTE_RULES.overHigh) return 'overHigh'
  return null
}

/**
 * Bir kuralın bir kategori kartındaki işareti; null: bu kartta not çıkmaz.
 * - Kalesini kapatma ≥ %50: KG VAR, 2.5 ÜST, 2.5 ÜST & KG VAR'da çelişki
 * - 2.5 ÜST ≤ %40: 2.5 ÜST ve 2.5 ÜST & KG VAR'da çelişki
 * - 2.5 ÜST ≥ %60: 2.5 ÜST ve 2.5 ÜST & KG VAR'da aynı yönde
 * - İY 0.5 ÜST: aynı bilgiler nötr. Şut: dört kartta nötr.
 */
export function signalFor(categoryId: CategoryId, rule: NoteRule): NoteSignal | null {
  if (!TEAM_NOTE_CATEGORIES.includes(categoryId)) return null
  if (rule === 'shots' || categoryId === 'ht05') return 'neutral'
  if (rule === 'cleanSheetHigh') return 'conflict'
  if (categoryId === 'btts') return null
  return rule === 'overLow' ? 'conflict' : 'support'
}

const SIGNAL_ORDER: Record<NoteSignal, number> = { conflict: 0, support: 1, neutral: 2 }
const RULE_ORDER: Record<NoteRule, number> = { cleanSheetHigh: 0, overLow: 1, overHigh: 2, shots: 3 }
const SIDE_ORDER = { home: 0, away: 1 } as const
const DAY_MS = 86_400_000

/**
 * Bir kategori kartındaki notlar, gösterim sırasıyla: çelişki, aynı yönde, (İY 0.5 ÜST'te nötr bilgiler),
 * şut; aynı düzeyde ev takımı önce. Kategori kapsam dışındaysa boş.
 * now: listenin eskiliği bu ana göre (maç başlamışsa başlama anı).
 */
export function teamNotes(categoryId: CategoryId, listing: MatchListing, now: Date): TeamNote[] {
  const notes: TeamNote[] = []
  for (const { side, csvTeam, list, row } of listing.listed) {
    const rule: NoteRule | null = isRateType(list.type) ? rateRule(list.type, row as RateRow) : 'shots'
    if (!rule) continue
    const signal = signalFor(categoryId, rule)
    if (!signal) continue
    const stale = (now.getTime() - Date.parse(list.pastedAt)) / DAY_MS > TEAM_LIST_STALE_DAYS
    const base = { rule, side, team: row.team, csvTeam, played: row.played, listPastedAt: list.pastedAt, signal, ...(stale && { stale: true }) }
    notes.push(rule === 'shots' ? { ...base, shots: (row as ShotsRow).shots } : { ...base, hits: (row as RateRow).hits, percent: (row as RateRow).percent })
  }
  return notes.sort(
    (a, b) =>
      SIGNAL_ORDER[a.signal] - SIGNAL_ORDER[b.signal] || RULE_ORDER[a.rule] - RULE_ORDER[b.rule] || SIDE_ORDER[a.side] - SIDE_ORDER[b.side],
  )
}

export interface MatchTeamNotes {
  listing: MatchListing
  notes: TeamNote[]
}

/**
 * Kartın ve dondurmanın ortak kuralı: maçın başlama anından ÖNCE yapıştırılmış son listeler (saat
 * bilinmiyorsa en son listeler). Eskilik, maç başlamışsa başlama anına göre ölçülür.
 * Kategori kapsam dışındaysa ya da maç beş büyük ligde değilse boş.
 */
export function matchTeamNotes(categoryId: CategoryId, match: Match, dayMatches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], now: Date): MatchTeamNotes {
  if (!TEAM_NOTE_CATEGORIES.includes(categoryId)) return { listing: { lists: [], listed: [] }, notes: [] }
  const cutoff = listCutoff(match)
  const listing = matchListing(match, dayMatches, lists, aliases, cutoff ?? undefined)
  const at = cutoff && cutoff.getTime() < now.getTime() ? cutoff : now
  return { listing, notes: teamNotes(categoryId, listing, at) }
}

const decimal = (n: number): string => n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Notun parçaları: etiket, ham değer (önce) ve ikinci plandaki bilgi */
export function noteParts(note: FrozenTeamNote): { label: string; value: string; detail: string } {
  const label = RULE_LABELS[note.rule]
  if (note.rule === 'shots') return { label, value: decimal(Math.round((note.shots! / note.played) * 10) / 10), detail: `${note.played} maç` }
  // 2.5 ALT: O − 2.5 ÜST; yüzde de kaynağın 2.5 ÜST yüzdesinden türetilir.
  if (note.rule === 'overLow') return { label, value: `${note.played - note.hits!}/${note.played}`, detail: `%${100 - note.percent!}` }
  return { label, value: `${note.hits}/${note.played}`, detail: `%${note.percent}` }
}

/**
 * Satırın tam metni (ekran okuyucu ve testler için): "Çelişki: Ev Arsenal · Kalesini gole kapattığı maç: 7/13 (%54)".
 * Takım adı maç verisindeki (CSV) yazımdır; kaynak listenin yazımı ("Bayern München") kartta görünmez.
 */
export function noteLine(note: TeamNote): string {
  const prefix = SIGNAL_PREFIX[note.signal]
  const { label, value, detail } = noteParts(note)
  return [`${prefix ? `${prefix}: ` : ''}${SIDE_LABEL[note.side]} ${note.csvTeam} · ${label}: ${value} (${detail})`, note.stale ? TEAM_NOTE_STALE_TEXT : null].filter(Boolean).join(' · ')
}
