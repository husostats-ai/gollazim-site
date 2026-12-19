import { matchesRepo } from '../data'
import type { UyariFreezeUpdate } from './freeze'

/** Dondurma güncellemelerini maç kayıtlarına yazar (undefined alanı kaldırır). Yazılan kayıt sayısını döndürür. */
export async function applyUyariFreeze(updates: readonly UyariFreezeUpdate[]): Promise<number> {
  for (const u of updates) await matchesRepo.update(u.matchId, { uyariAtFreeze: u.value })
  return updates.length
}
