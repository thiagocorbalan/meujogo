import { eq } from "drizzle-orm"
import { readGroupOwnership } from "../../../db/account-ownership.js"
import type { Database } from "../../../db/database.js"
import { isForeignKeyViolation } from "../../../db/postgres-error.js"
import { proWaitlist } from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { GroupOwnership } from "../../../kernel/group-ownership.js"
import type { AccountPlanRepository } from "../application/ports/account-plan-repository.js"

export class DrizzleAccountPlanRepository implements AccountPlanRepository {
  constructor(private readonly db: Database) {}

  readOwnership(userId: string): Promise<GroupOwnership> {
    return readGroupOwnership(this.db, userId)
  }

  async isOnWaitlist(userId: string): Promise<boolean> {
    const found = await this.db
      .select({ userId: proWaitlist.userId })
      .from(proWaitlist)
      .where(eq(proWaitlist.userId, userId))
    return found.length > 0
  }

  async joinWaitlist(userId: string): Promise<void> {
    try {
      await this.db.insert(proWaitlist).values({ userId }).onConflictDoNothing()
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new UnauthenticatedError()
      throw error
    }
  }
}
