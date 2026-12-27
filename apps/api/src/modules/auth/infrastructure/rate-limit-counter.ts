import { randomUUID } from "node:crypto"
import { eq, lt, lte, or, sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { rateLimit } from "../../../db/schema/index.js"
import type { RateLimitRule } from "../domain/rate-limit-rule.js"

export class RateLimitCounter {
  constructor(
    private readonly db: Database,
    private readonly now: () => number = Date.now
  ) {}

  /** Counts one more hit on the key; false once the rule is spent. */
  async consume(key: string, rule: RateLimitRule): Promise<boolean> {
    const now = this.now()
    const windowStart = now - rule.window * 1000
    const windowExpired = lte(rateLimit.lastRequest, windowStart)

    // One upsert keeps concurrent requests from all passing a stale count.
    const counted = await this.db
      .insert(rateLimit)
      .values({ id: randomUUID(), key, count: 1, lastRequest: now })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${windowExpired} then 1 else ${rateLimit.count} + 1 end`,
          lastRequest: now,
        },
        setWhere: or(windowExpired, lt(rateLimit.count, rule.max)),
      })
      .returning({ count: rateLimit.count })

    return counted.length > 0
  }

  async reset(key: string): Promise<void> {
    await this.db.delete(rateLimit).where(eq(rateLimit.key, key))
  }
}
