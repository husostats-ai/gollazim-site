import type { CategoryId } from '../../config/categories'
import type { Match, TeamAlias } from '../../types'
import { listCutoff } from './matching'
import { matchTeamNotes } from './notes'
import { isRateType, type FrozenListValue, type FrozenTeamListsFields, type RateRow, type ShotsRow, type TeamList } from './types'

// Dondurma anında kartta çıkan takım notlarının ham kaydı (yalnızca sonradan ölçüm için, admin verisi).
// Davranışı etkilemez: yüzde, eşik, yıldız ve sıra bu alanlardan bağımsızdır.

const value = (list: TeamList, row: RateRow | ShotsRow): FrozenListValue =>
  isRateType(list.type) ? { played: row.played, hits: (row as RateRow).hits, percent: (row as RateRow).percent } : { played: row.played, shots: (row as ShotsRow).shots }

/**
 * Öneriye yazılacak alanlar ya da null (hiç yazılmaz). null: beş büyük lig dışı, kapsam dışı kategori,
 * maçın saati bilinmiyor (maçtan önceki liste seçilemez; sızıntı olmasın diye yazılmaz) ya da maçtan
 * önce yapıştırılmış hiç liste yok. Listede takımın ham değerleri eşik altında kalsa da yazılır.
 */
export function frozenTeamNotes(categoryId: CategoryId, match: Match, dayMatches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], now: Date): FrozenTeamListsFields | null {
  if (!listCutoff(match)) return null
  const { listing, notes } = matchTeamNotes(categoryId, match, dayMatches, lists, aliases, now)
  if (listing.lists.length === 0) return null
  return {
    teamListsAtFreeze: listing.lists.map((list) => {
      const entry: FrozenTeamListsFields['teamListsAtFreeze'][number] = { type: list.type, pastedAt: list.pastedAt }
      for (const { side, list: l, row } of listing.listed) if (l === list) entry[side] = value(list, row)
      return entry
    }),
    teamNotesAtFreeze: notes.map(({ csvTeam: _csvTeam, ...note }) => note),
    teamNoteConflict: notes.some((n) => n.signal === 'conflict'),
  }
}
