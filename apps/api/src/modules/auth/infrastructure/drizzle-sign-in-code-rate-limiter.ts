import { createHash, randomUUID } from "node:crypto"
import { lte, or, lt, sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { rateLimit } from "../../../db/schema/index.js"
import type { SignInCodeRateLimiter } from "../application/ports/sign-in-code-rate-limiter.js"
import type { EmailAddress } from "../domain/email-address.js"
import type { RateLimitRule } from "./better-auth/create-auth.js"

export class DrizzleSignInCodeRateLimiter implements SignInCodeRateLimiter {
  constructor(
    private readonly db: Database,
    private readonly rule: RateLimitRule,
    private readonly now: () => number = Date.now
  ) {}

  async consume(email: EmailAddress): Promise<boolean> {
    const now = this.now()
    const windowStart = now - this.rule.window * 1000
    const windowExpired = lte(rateLimit.lastRequest, windowStart)

    // One upsert keeps concurrent requests from all passing a stale count.
    const counted = await this.db
      .insert(rateLimit)
      .values({
        id: randomUUID(),
        key: keyFor(email),
        count: 1,
        lastRequest: now,
      })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${windowExpired} then 1 else ${rateLimit.count} + 1 end`,
          lastRequest: now,
        },
        setWhere: or(windowExpired, lt(rateLimit.count, this.rule.max)),
      })
      .returning({ count: rateLimit.count })

    return counted.length > 0
  }
}

function keyFor(email: EmailAddress): string {
  const digest = createHash("sha256").update(email.value).digest("hex")
  return `otp-email:${digest}`
}
