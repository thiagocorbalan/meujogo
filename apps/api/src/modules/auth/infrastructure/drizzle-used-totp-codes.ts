import { createHash } from "node:crypto"
import type { Database } from "../../../db/database.js"
import type { UsedTotpCodes } from "../application/ports/used-totp-codes.js"
import { TOTP_CODE_USE_LIMIT } from "../domain/totp.js"
import { RateLimitCounter } from "./rate-limit-counter.js"

export class DrizzleUsedTotpCodes implements UsedTotpCodes {
  private readonly counter: RateLimitCounter

  constructor(db: Database, now?: () => number) {
    this.counter = new RateLimitCounter(db, now)
  }

  claim(userId: string, code: string): Promise<boolean> {
    return this.counter.consume(keyFor(userId, code), TOTP_CODE_USE_LIMIT)
  }
}

function keyFor(userId: string, code: string): string {
  const digest = createHash("sha256").update(`${userId}:${code}`).digest("hex")
  return `totp-used:${digest}`
}
