import type { LeagueRepo } from '../types'
import { db } from './db'
import { nextSnapshot } from '../../league/history'

export const leagueRepo: LeagueRepo = {
  listTables: () => db.leagueTables.toArray(),

  async saveTable(table) {
    await db.transaction('rw', db.leagueTables, db.leagueTableSnapshots, async () => {
      await db.leagueTables.put(table)
      const history = await db.leagueTableSnapshots.where('league').equals(table.league).toArray()
      await db.leagueTableSnapshots.put(nextSnapshot(history, table))
    })
  },

  async saveApiTables(tables, snapshots) {
    await db.transaction('rw', db.leagueTables, db.leagueTableSnapshots, async () => {
      await db.leagueTableSnapshots.bulkPut(snapshots)
      for (const table of tables) {
        const current = await db.leagueTables.get(table.league)
        if (!current || Date.parse(current.pastedAt) <= Date.parse(table.pastedAt)) await db.leagueTables.put(table)
      }
    })
  },

  listSnapshots: () => db.leagueTableSnapshots.toArray(),

  listAliases: () => db.teamAliases.toArray(),

  async saveAliases(aliases) {
    await db.teamAliases.bulkPut(aliases)
  },

  async removeAlias(id) {
    await db.teamAliases.delete(id)
  },
}
