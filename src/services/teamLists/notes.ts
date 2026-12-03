import type { CategoryId } from '../../config/categories'
import type { Match, TeamAlias } from '../../types'
import { listCutoff, matchListing, type MatchListing } from './matching'
import { isRatioType, TEAM_LIST_STALE_DAYS, TEAM_LIST_TYPES, type RatioRow, type ShotsRow, type FrozenTeamNote, type TeamList, type TeamListType } from './types'

// Admin kartındaki "Takım notları": yalnızca olgu (sayı, yüzde, maç sayısı). Bahis ya da tavsiye dili
// kullanılmaz; çelişki işareti renk, simge ve metinle birlikte verilir (renk tek başına anlam taşımaz).

/** conflict: öneriyle ters yönde bilgi. support: aynı yönde bilgi (nötr gösterilir). neutral: yalnızca bilgi. */
export type NoteSignal = FrozenTeamNote['signal']

/** Notların çıktığı kartlar (yalnızca beş büyük lig maçlarında) */
export const TEAM_NOTE_CATEGORIES: readonly CategoryId[] = ['over25', 'btts', 'over25btts', 'ht05']

export interface TeamNote {
  type: TeamListType
  side: 'home' | 'away'
  /** Listedeki takım adı */
  team: string
  /** Maçtaki (CSV) takım adı */
  csvTeam: string
  listPastedAt: string
  signal: NoteSignal
  /** Oran listeleri */
  hits?: number
  total?: number
  percent?: number
  /** Şut listesi: maç başına kaleyi bulan şut (1 ondalık) ve maç sayısı */
  perGame?: number
  played?: number
  /** Şut listesi TEAM_LIST_STALE_DAYS günden eski */
  stale?: boolean
}

export const TEAM_LIST_LABELS: Record<TeamListType, string> = {
  cleanSheet: 'Kalesini gole kapattığı maç',
  over25: '2.5 ÜST biten maç',
  under25: '2.5 ALT biten maç',
  shotsOnTarget: 'Kaleyi bulan şut',
}

export const TEAM_NOTES_TITLE = 'Takım notları'
export const TEAM_NOTES_DISCLAIMER = 'bilgi notu, tahmin değildir'
export const TEAM_NOTE_STALE_TEXT = 'güncel olmayabilir'
export const SIDE_LABEL: Record<TeamNote['side'], string> = { home: 'Ev', away: 'Dep' }
/** Satırın başındaki metin; nötr notta yok */
export const SIGNAL_PREFIX: Record<NoteSignal, string> = { conflict: 'Çelişki', support: 'Aynı yönde', neutral: '' }
/** Kartta açık görünen en fazla satır; kalanlar "+N not daha" ile açılır */
export const TEAM_NOTES_VISIBLE = 3

/** Gol beklentisi olan öneriler: kalesini kapatma ya da 2.5 ALT listesi bunlarla ters yöndedir */
const GOAL_CATEGORIES: readonly CategoryId[] = ['over25', 'btts', 'over25btts']
/** 2.5 ÜST listesinin aynı yönde sayıldığı öneriler */
const OVER_CATEGORIES: readonly CategoryId[] = ['over25', 'over25btts']

/** Bir liste türünün bir öneri kategorisindeki işareti. İY 0.5 ÜST ve şut listesi her zaman nötr. */
export function signalFor(categoryId: CategoryId, type: TeamListType): NoteSignal {
  if (type === 'shotsOnTarget' || categoryId === 'ht05') return 'neutral'
  if ((type === 'cleanSheet' || type === 'under25') && GOAL_CATEGORIES.includes(categoryId)) return 'conflict'
  if (type === 'over25' && OVER_CATEGORIES.includes(categoryId)) return 'support'
  return 'neutral'
}

const SIGNAL_ORDER: Record<NoteSignal, number> = { conflict: 0, support: 1, neutral: 2 }
const SIDE_ORDER = { home: 0, away: 1 } as const

const DAY_MS = 86_400_000

/**
 * Bir kategori kartındaki notlar, gösterim sırasıyla: önce çelişki, sonra aynı yönde, sonra nötr;
 * aynı işarette ev takımı önce, sonra liste türü sırası. Kategori kapsam dışındaysa boş.
 * now: şut listesinin eskiliği bu ana göre (dondurmada maçın başlama anı).
 */
export function teamNotes(categoryId: CategoryId, listing: MatchListing, now: Date): TeamNote[] {
  if (!TEAM_NOTE_CATEGORIES.includes(categoryId)) return []
  const notes = listing.listed.map(({ side, csvTeam, list, row }): TeamNote => {
    const base = { type: list.type, side, team: row.team, csvTeam, listPastedAt: list.pastedAt, signal: signalFor(categoryId, list.type) }
    if (isRatioType(list.type)) {
      const r = row as RatioRow
      return { ...base, hits: r.hits, total: r.total, percent: r.percent }
    }
    const r = row as ShotsRow
    const age = (now.getTime() - Date.parse(list.pastedAt)) / DAY_MS
    return { ...base, perGame: Math.round((r.shots / r.played) * 10) / 10, played: r.played, ...(age > TEAM_LIST_STALE_DAYS && { stale: true }) }
  })
  return notes.sort(
    (a, b) =>
      SIGNAL_ORDER[a.signal] - SIGNAL_ORDER[b.signal] ||
      SIDE_ORDER[a.side] - SIDE_ORDER[b.side] ||
      TEAM_LIST_TYPES.indexOf(a.type) - TEAM_LIST_TYPES.indexOf(b.type),
  )
}

export interface MatchTeamNotes {
  listing: MatchListing
  notes: TeamNote[]
}

/**
 * Kartın ve dondurmanın ortak kuralı: maçın başlama anından ÖNCE yapıştırılmış son listeler (saat
 * bilinmiyorsa en son listeler). Şut listesinin eskiliği, maç başlamışsa başlama anına göre ölçülür.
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

/** "Kalesini gole kapattığı maç: 9/10 · %90" ya da "Kaleyi bulan şut: maç başı 5,2 · 14 maç" */
export function noteValueText(note: TeamNote): string {
  const label = TEAM_LIST_LABELS[note.type]
  if (note.type === 'shotsOnTarget') return `${label}: maç başı ${decimal(note.perGame!)} · ${note.played} maç`
  return `${label}: ${note.hits}/${note.total} · %${note.percent}`
}

/** Satırın tam metni (ekran okuyucu ve testler için): "Çelişki: Ev Arsenal · Kalesini … · güncel olmayabilir" */
export function noteLine(note: TeamNote): string {
  const prefix = SIGNAL_PREFIX[note.signal]
  return [`${prefix ? `${prefix}: ` : ''}${SIDE_LABEL[note.side]} ${note.team} · ${noteValueText(note)}`, note.stale ? TEAM_NOTE_STALE_TEXT : null].filter(Boolean).join(' · ')
}
