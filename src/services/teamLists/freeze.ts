import type { CategoryId } from '../../config/categories'
import type { Match, TeamAlias } from '../../types'
import { listCutoff } from './matching'
import { matchTeamNotes } from './notes'
import type { FrozenTeamListsFields, TeamList } from './types'

// Dondurma anında kartta çıkan takım notlarının ham kaydı (yalnızca sonradan ölçüm için, admin verisi).
// Davranışı etkilemez: yüzde, eşik, yıldız ve sıra bu alanlardan bağımsızdır.

/**
 * Öneriye yazılacak alanlar ya da null (hiç yazılmaz). null: beş büyük lig dışı, kapsam dışı kategori,
 * maçın saati bilinmiyor (maçtan önceki liste seçilemez; sızıntı olmasın diye yazılmaz) ya da maçtan
 * önce yapıştırılmış hiç liste yok. Liste var ama takım listede değilse notlar boş dizi olur.
 */
export function frozenTeamNotes(categoryId: CategoryId, match: Match, dayMatches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], now: Date): FrozenTeamListsFields | null {
  if (!listCutoff(match)) return null
  const { listing, notes } = matchTeamNotes(categoryId, match, dayMatches, lists, aliases, now)
  if (listing.lists.length === 0) return null
  return {
    teamListsAtFreeze: listing.lists.map((l) => ({ type: l.type, pastedAt: l.pastedAt })),
    teamNotesAtFreeze: notes.map(({ csvTeam: _csvTeam, ...note }) => note),
    teamNoteConflict: notes.some((n) => n.signal === 'conflict'),
  }
}
