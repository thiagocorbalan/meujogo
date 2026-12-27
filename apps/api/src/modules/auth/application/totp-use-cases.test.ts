import { beforeEach, describe, expect, it } from "vitest"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import {
  NotFoundError,
  ReauthRequiredError,
} from "../../../kernel/domain-error.js"
import { AccessWindow } from "../domain/access-window.js"
import type { AuthSession } from "../domain/auth-session.js"
import {
  InvalidTotpCodeError,
  TotpRateLimitedError,
} from "../domain/auth-errors.js"
import { AcceptTotpCode } from "./accept-totp-code.js"
import { AuthorizeTotpEnrollment } from "./authorize-totp-enrollment.js"
import { ConsumeTotpAttempt } from "./consume-totp-attempt.js"
import type { TotpAttemptLimiter } from "./ports/totp-attempt-limiter.js"
import type { UsedTotpCodes } from "./ports/used-totp-codes.js"

const NOW = Date.parse("2026-12-26T12:00:00Z")
const MINUTE = 60_000

function sessionWith(
  user: Partial<AuthenticatedUser> = {},
  session: Partial<AuthSession> = {}
): AuthSession {
  return {
    user: {
      id: "founder",
      name: null,
      email: "founder@example.com",
      image: null,
      platformRole: "superadmin",
      twoFactorEnabled: false,
      ...user,
    },
    signedInAt: new Date(NOW - MINUTE),
    totpVerifiedAt: null,
    ...session,
  }
}

const player = sessionWith({ platformRole: "user" })
const oldLogin = { signedInAt: new Date(NOW - 15 * MINUTE) }

class FakeAttemptLimiter implements TotpAttemptLimiter {
  readonly attempts = new Map<string, number>()
  readonly max = 2

  async consume(userId: string) {
    const count = (this.attempts.get(userId) ?? 0) + 1
    if (count > this.max) return false
    this.attempts.set(userId, count)
    return true
  }

  async reset(userId: string) {
    this.attempts.delete(userId)
  }
}

class FakeUsedCodes implements UsedTotpCodes {
  readonly claimed = new Set<string>()

  async claim(userId: string, code: string) {
    const key = `${userId}:${code}`
    if (this.claimed.has(key)) return false
    this.claimed.add(key)
    return true
  }
}

let limiter: FakeAttemptLimiter

beforeEach(() => {
  limiter = new FakeAttemptLimiter()
})

describe("AuthorizeTotpEnrollment", () => {
  const authorize = new AuthorizeTotpEnrollment(
    new AccessWindow(900, () => NOW)
  )

  it("lets the superadmin with a recent login enroll", () => {
    expect(() => authorize.execute(sessionWith())).not.toThrow()
  })

  it.each([
    ["signed out", null],
    ["a player", player],
    ["a player with an old login", { ...player, ...oldLogin }],
  ])("hides the enrollment from %s", (_name, session) => {
    expect(() => authorize.execute(session)).toThrow(NotFoundError)
  })

  it("asks the superadmin for a new login after 15 minutes", () => {
    expect(() => authorize.execute(sessionWith({}, oldLogin))).toThrow(
      ReauthRequiredError
    )
  })
})

describe("ConsumeTotpAttempt", () => {
  it("counts per account and refuses above the limit", async () => {
    const consume = new ConsumeTotpAttempt(limiter)
    await consume.execute(sessionWith())
    await consume.execute(sessionWith())

    await expect(consume.execute(sessionWith())).rejects.toBeInstanceOf(
      TotpRateLimitedError
    )
    await expect(
      consume.execute(sessionWith({ id: "other" }))
    ).resolves.toBeUndefined()
  })

  it.each([
    ["signed out", null],
    ["a player", player],
  ])("hides the check from %s without counting", async (_name, session) => {
    await expect(
      new ConsumeTotpAttempt(limiter).execute(session)
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(limiter.attempts.size).toBe(0)
  })
})

describe("AcceptTotpCode", () => {
  it("clears the failed attempts of the account", async () => {
    await limiter.consume("founder")

    await new AcceptTotpCode(limiter, new FakeUsedCodes()).execute(
      "founder",
      "123456"
    )

    expect(limiter.attempts.size).toBe(0)
  })

  it("refuses a code already used, keeping the count (RFC 6238 §5.2)", async () => {
    const accept = new AcceptTotpCode(limiter, new FakeUsedCodes())
    await accept.execute("founder", "123456")
    await limiter.consume("founder")

    await expect(accept.execute("founder", "123456")).rejects.toBeInstanceOf(
      InvalidTotpCodeError
    )
    expect(limiter.attempts.get("founder")).toBe(1)
  })
})
