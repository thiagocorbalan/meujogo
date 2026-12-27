import { describe, expect, it } from "vitest"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { AuthSession } from "../domain/auth-session.js"
import { GetCurrentUser } from "./get-current-user.js"
import type { SessionReader } from "./ports/session-reader.js"

const user: AuthenticatedUser = {
  id: "user_1",
  name: "Thiago",
  email: "thiago@example.com",
  image: null,
  platformRole: "user",
  twoFactorEnabled: false,
}

const session: AuthSession = {
  user,
  signedInAt: new Date(),
  totpVerifiedAt: null,
}

class FakeSessionReader implements SessionReader {
  readonly received: Headers[] = []
  constructor(private readonly session: AuthSession | null) {}

  async read(headers: Headers) {
    this.received.push(headers)
    return this.session
  }
}

describe("GetCurrentUser", () => {
  it("returns the user of the session", async () => {
    const sessions = new FakeSessionReader(session)
    const headers = new Headers({ cookie: "session=abc" })

    await expect(
      new GetCurrentUser(sessions).execute(headers)
    ).resolves.toEqual(user)
    expect(sessions.received).toEqual([headers])
  })

  it("fails as unauthenticated without a session", async () => {
    const getCurrentUser = new GetCurrentUser(new FakeSessionReader(null))

    await expect(getCurrentUser.execute(new Headers())).rejects.toBeInstanceOf(
      UnauthenticatedError
    )
  })
})
