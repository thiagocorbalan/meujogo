import { describe, expect, it } from "vitest"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { AccountNames } from "./ports/account-names.js"
import { RenameAccount } from "./rename-account.js"

const user: AuthenticatedUser = {
  id: "user_1",
  name: null,
  email: "guga@example.com",
  image: null,
  platformRole: "user",
  twoFactorEnabled: false,
}

class InMemoryAccountNames implements AccountNames {
  readonly names = new Map([["user_2", "Bia"]])

  async rename(userId: string, name: string) {
    if (!this.names.has(userId)) return false
    this.names.set(userId, name)
    return true
  }
}

describe("RenameAccount (RN-230)", () => {
  it("saves the name of the account and nothing of the others", async () => {
    const accounts = new InMemoryAccountNames()
    accounts.names.set("user_1", "")

    await expect(
      new RenameAccount(accounts).execute({ user, name: "Guga" })
    ).resolves.toEqual({ ...user, name: "Guga" })
    expect([...accounts.names]).toEqual([
      ["user_2", "Bia"],
      ["user_1", "Guga"],
    ])
  })

  it("fails as unauthenticated when the account is gone", async () => {
    await expect(
      new RenameAccount(new InMemoryAccountNames()).execute({
        user,
        name: "Guga",
      })
    ).rejects.toBeInstanceOf(UnauthenticatedError)
  })
})
