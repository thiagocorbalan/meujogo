import { sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isDeadlock, isLockTimeout } from "../../../db/postgres-error.js"
import { InviteBusyError } from "../domain/invite-errors.js"

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

/**
 * Every work locks in the same order, so that none waits for another in a circle:
 * the accounts, the members, the invite, the rules, the settings and the player.
 */
export async function inviteTransaction<Result>(
  db: Database,
  work: (tx: Transaction) => Promise<Result>
): Promise<Result> {
  try {
    return await db.transaction(async (tx) => {
      // Whoever waits holds a connection that the other groups need.
      await tx.execute(sql`set local lock_timeout = '1s'`)
      return work(tx)
    })
  } catch (error) {
    if (isLockTimeout(error) || isDeadlock(error)) throw new InviteBusyError()
    throw error
  }
}
