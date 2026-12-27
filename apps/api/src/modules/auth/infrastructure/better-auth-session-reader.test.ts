import { APIError } from "better-auth/api"
import { describe, expect, it } from "vitest"
import {
  BetterAuthSessionReader,
  type SessionApi,
} from "./better-auth-session-reader.js"
import type { SessionUser } from "./auth-session-mapper.js"

const session = { createdAt: new Date("2026-12-26T12:00:00Z") }

function apiReturning(session: Awaited<ReturnType<SessionApi["getSession"]>>) {
  const received: Headers[] = []
  const api: SessionApi = {
    async getSession({ headers }) {
      received.push(headers)
      return session
    },
  }
  return { api, received }
}

describe("BetterAuthSessionReader", () => {
  it("maps the session user to the authenticated user", async () => {
    const { api, received } = apiReturning({
      session,
      user: <SessionUser>{
        id: "user_1",
        name: "Thiago",
        email: "thiago@example.com",
        image: "https://lh3.googleusercontent.com/a/photo",
        emailVerified: true,
        role: "superadmin",
        twoFactorEnabled: true,
      },
    })
    const headers = new Headers({ cookie: "session=abc" })

    await expect(
      new BetterAuthSessionReader(api).read(headers)
    ).resolves.toMatchObject({
      user: {
        id: "user_1",
        name: "Thiago",
        email: "thiago@example.com",
        image: "https://lh3.googleusercontent.com/a/photo",
        platformRole: "superadmin",
        twoFactorEnabled: true,
      },
    })
    expect(received).toEqual([headers])
  })

  it("gives a null image when the user has no photo", async () => {
    const { api } = apiReturning({
      session,
      user: { id: "u", name: "N", email: "n@example.com" },
    })

    const read = await new BetterAuthSessionReader(api).read(new Headers())

    expect(read?.user.image).toBeNull()
  })

  it.each(["", "  ", "\u200b\u2060"])(
    "gives a null name when nothing of %j shows (RN-230)",
    async (name) => {
      const { api } = apiReturning({
        session,
        user: { id: "u", name, email: "n@example.com" },
      })

      const read = await new BetterAuthSessionReader(api).read(new Headers())

      expect(read?.user.name).toBeNull()
    }
  )

  it("reads an account from before the platform role as a user without 2FA", async () => {
    const { api } = apiReturning({
      session,
      user: {
        id: "u",
        name: "N",
        email: "n@example.com",
        role: null,
        twoFactorEnabled: null,
      },
    })

    const read = await new BetterAuthSessionReader(api).read(new Headers())

    expect(read?.user).toMatchObject({
      platformRole: "user",
      twoFactorEnabled: false,
    })
  })

  it("reads when the login and the code happened", async () => {
    const totpVerifiedAt = new Date("2026-12-26T12:05:00Z")
    const user = { id: "u", name: "N", email: "n@example.com" }
    const verified = apiReturning({
      user,
      session: { ...session, totpVerifiedAt },
    })
    const unverified = apiReturning({ user, session })

    await expect(
      new BetterAuthSessionReader(verified.api).read(new Headers())
    ).resolves.toMatchObject({ signedInAt: session.createdAt, totpVerifiedAt })
    await expect(
      new BetterAuthSessionReader(unverified.api).read(new Headers())
    ).resolves.toMatchObject({ totpVerifiedAt: null })
  })

  it.each([
    [new APIError("UNAUTHORIZED"), null],
    [new APIError("INTERNAL_SERVER_ERROR"), "error"],
    [new Error("refused"), "error"],
  ])(
    "has no session when it ends while it is being renewed, and hides no other failure: %o",
    async (failure, expected) => {
      const api: SessionApi = { getSession: () => Promise.reject(failure) }

      const read = new BetterAuthSessionReader(api).read(new Headers())

      await expect(read.catch(() => "error")).resolves.toBe(expected)
    }
  )

  it("returns null without a session", async () => {
    const { api } = apiReturning(null)

    await expect(
      new BetterAuthSessionReader(api).read(new Headers())
    ).resolves.toBeNull()
  })
})
