import { sameSpelling } from '../../teamLists/matching'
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
    // Takma ad bir yazım içindir: aynı ligde aynı yazımın eski kaydı (eski kimlik biçimi "lig|CSV takımı"
    // dahil) yeni seçimle değiştirilir; aynı yazım için iki farklı hedef kalmaz.
    await db.transaction('rw', db.teamListAliases, async () => {
      const existing = await db.teamListAliases.toArray()
      const replaced = existing.filter((old) => aliases.some((a) => a.league === old.league && a.id !== old.id && sameSpelling(a.tableTeam, old.tableTeam)))
      await db.teamListAliases.bulkDelete(replaced.map((a) => a.id))
      await db.teamListAliases.bulkPut(aliases)
    })
  },

  async removeAlias(id) {
    await db.teamListAliases.delete(id)
  },
}
