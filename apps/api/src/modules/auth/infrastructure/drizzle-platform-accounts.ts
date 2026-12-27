import { eq, sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { session, user } from "../../../db/schema/index.js"
import type { PlatformRole } from "../../../kernel/platform-role.js"
import type {
  PlatformAccounts,
  PlatformAccountsLock,
} from "../application/ports/platform-accounts.js"
import type { EmailAddress } from "../domain/email-address.js"

const SUPERADMIN: PlatformRole = "superadmin"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

export class DrizzlePlatformAccountsLock implements PlatformAccountsLock {
  constructor(private readonly db: Database) {}

  exclusively<T>(run: (accounts: PlatformAccounts) => Promise<T>): Promise<T> {
    return this.db.transaction(async (transaction) => {
      await transaction.execute(
        sql`lock table ${user} in share row exclusive mode`
      )
      return run(new DrizzlePlatformAccounts(transaction))
    })
  }
}

class DrizzlePlatformAccounts implements PlatformAccounts {
  constructor(private readonly transaction: Transaction) {}

  async findIdByEmail(email: EmailAddress): Promise<string | null> {
    const [account] = await this.transaction
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email.value))
    return account?.id ?? null
  }

  async listSuperadminIds(): Promise<string[]> {
    const accounts = await this.transaction
      .select({ id: user.id })
      .from(user)
      .where(eq(user.role, SUPERADMIN))
    return accounts.map(({ id }) => id)
  }

  async makeSuperadmin(id: string): Promise<void> {
    await this.transaction
      .update(user)
      .set({ role: SUPERADMIN })
      .where(eq(user.id, id))
  }

  async endSessions(id: string): Promise<void> {
    await this.transaction.delete(session).where(eq(session.userId, id))
  }
}
