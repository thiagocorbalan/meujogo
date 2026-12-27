import { describe, expect, it } from "vitest"
import {
  BetterAuthSessionReader,
  type SessionApi,
  type SessionUser,
} from "./better-auth-session-reader.js"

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
    ).resolves.toEqual({
      id: "user_1",
      name: "Thiago",
      email: "thiago@example.com",
      image: "https://lh3.googleusercontent.com/a/photo",
      platformRole: "superadmin",
      twoFactorEnabled: true,
    })
    expect(received).toEqual([headers])
  })

  it("gives a null image when the user has no photo", async () => {
    const { api } = apiReturning({
      user: { id: "u", name: "N", email: "n@example.com" },
    })

    const user = await new BetterAuthSessionReader(api).read(new Headers())

    expect(user?.image).toBeNull()
  })

  it("gives a null name when the user signed up without one", async () => {
    const { api } = apiReturning({
      user: { id: "u", name: "", email: "n@example.com" },
    })

    const user = await new BetterAuthSessionReader(api).read(new Headers())

    expect(user?.name).toBeNull()
  })

  it("reads an account from before the platform role as a user without 2FA", async () => {
    const { api } = apiReturning({
      user: {
        id: "u",
        name: "N",
        email: "n@example.com",
        role: null,
        twoFactorEnabled: null,
      },
    })

    const user = await new BetterAuthSessionReader(api).read(new Headers())

    expect(user).toMatchObject({
      platformRole: "user",
      twoFactorEnabled: false,
    })
  })

  it("returns null without a session", async () => {
    const { api } = apiReturning(null)

    await expect(
      new BetterAuthSessionReader(api).read(new Headers())
    ).resolves.toBeNull()
  })
})
