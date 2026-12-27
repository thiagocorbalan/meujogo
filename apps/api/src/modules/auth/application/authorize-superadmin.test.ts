import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { AccessWindow } from "../domain/access-window.js"
import type { AuthSession } from "../domain/auth-session.js"
import { AuthorizeSuperadmin } from "./authorize-superadmin.js"

const NOW = Date.parse("2026-12-26T12:00:00Z")
const LIMIT = 15 * 60_000

const ago = (milliseconds: number) => new Date(NOW - milliseconds)

const superadmin: AuthSession = {
  user: {
    id: "founder",
    name: null,
    email: "founder@example.com",
    image: null,
    platformRole: "superadmin",
    twoFactorEnabled: true,
  },
  signedInAt: ago(0),
  totpVerifiedAt: ago(0),
}

function authorizerOf(session: AuthSession | null) {
  return new AuthorizeSuperadmin(
    { read: async () => session },
    new AccessWindow(900, () => NOW)
  )
}

const enter = (session: AuthSession | null) =>
  authorizerOf(session).execute(new Headers())

describe("AuthorizeSuperadmin (RN-191)", () => {
  it("lets in the superadmin with a recent code", async () => {
    await expect(enter(superadmin)).resolves.toMatchObject({
      user: superadmin.user,
    })
  })

  it.each<[string, AuthSession | null]>([
    ["no session", null],
    [
      "a player",
      { ...superadmin, user: { ...superadmin.user, platformRole: "user" } },
    ],
    [
      "a superadmin without 2FA",
      { ...superadmin, user: { ...superadmin.user, twoFactorEnabled: false } },
    ],
    [
      "a superadmin who did not type the code",
      { ...superadmin, totpVerifiedAt: null },
    ],
    [
      "a code from exactly 15 minutes ago",
      { ...superadmin, totpVerifiedAt: ago(LIMIT) },
    ],
    ["a code from the future", { ...superadmin, totpVerifiedAt: ago(-1) }],
  ])("refuses %s as not found", async (_name, session) => {
    await expect(enter(session)).rejects.toBeInstanceOf(NotFoundError)
  })

  it("lets in with a code from almost 15 minutes ago", async () => {
    await expect(
      enter({ ...superadmin, totpVerifiedAt: ago(LIMIT - 1) })
    ).resolves.toBeDefined()
  })

  it("accepts a login from almost 15 minutes ago as recent", async () => {
    await expect(
      enter({ ...superadmin, signedInAt: ago(LIMIT - 1) })
    ).resolves.toMatchObject({ hasRecentSignIn: true })
  })

  it.each([LIMIT, -1])(
    "does not take as recent a login from %i ms ago",
    async (age) => {
      await expect(
        enter({ ...superadmin, signedInAt: ago(age) })
      ).resolves.toMatchObject({ hasRecentSignIn: false })
    }
  )
})
