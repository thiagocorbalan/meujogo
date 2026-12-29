import { eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { user } from "../../../db/schema/index.js"
import type { AccountNames } from "../application/ports/account-names.js"

export class DrizzleAccountNames implements AccountNames {
  constructor(private readonly db: Database) {}

  async rename(userId: string, name: string): Promise<boolean> {
    const renamed = await this.db
      .update(user)
      .set({ name })
      .where(eq(user.id, userId))
      .returning({ id: user.id })
    return renamed.length > 0
  }
}
