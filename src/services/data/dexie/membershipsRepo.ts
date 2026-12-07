import type { MembershipsRepo } from '../types'
import { db } from './db'

export const membershipsRepo: MembershipsRepo = {
  listAll: () => db.memberships.toArray(),
  async put(record) {
    await db.memberships.put(record)
  },
}
