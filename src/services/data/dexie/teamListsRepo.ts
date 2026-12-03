import type { TeamListsRepo } from '../types'
import { db } from './db'

export const teamListsRepo: TeamListsRepo = {
  list: () => db.teamLists.toArray(),

  async save(list) {
    // Her yapıştırma ayrı kayıt (id = tür|lig|an): eskisi silinmez, geçmişte kalır.
    await db.teamLists.put(list)
  },

  listAliases: () => db.teamListAliases.toArray(),

  async saveAliases(aliases) {
    await db.teamListAliases.bulkPut(aliases)
  },

  async removeAlias(id) {
    await db.teamListAliases.delete(id)
  },
}
