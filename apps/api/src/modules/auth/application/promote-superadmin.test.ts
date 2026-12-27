import { beforeEach, describe, expect, it } from "vitest"
import type { PlatformRole } from "../../../kernel/platform-role.js"
import {
  AccountNotFoundError,
  AnotherSuperadminError,
  InvalidEmailAddressError,
} from "../domain/auth-errors.js"
import type { EmailAddress } from "../domain/email-address.js"
import type {
  PlatformAccounts,
  PlatformAccountsLock,
} from "./ports/platform-accounts.js"
import { PromoteSuperadmin } from "./promote-superadmin.js"

interface Account {
  id: string
  email: string
  role: PlatformRole
}

class FakeAccounts implements PlatformAccounts, PlatformAccountsLock {
  accounts: Account[] = []
  writes = 0
  readonly signedIn = new Set(["founder", "player"])

  async exclusively<T>(run: (accounts: PlatformAccounts) => Promise<T>) {
    return run(this)
  }

  async findIdByEmail(email: EmailAddress) {
    return this.accounts.find((a) => a.email === email.value)?.id ?? null
  }

  async listSuperadminIds() {
    return this.accounts
      .filter(({ role }) => role === "superadmin")
      .map(({ id }) => id)
  }

  async endSessions(id: string) {
    this.signedIn.delete(id)
  }

  async makeSuperadmin(id: string) {
    this.writes += 1
    for (const account of this.accounts) {
      if (account.id === id) account.role = "superadmin"
    }
  }
}

let accounts: FakeAccounts

beforeEach(() => {
  accounts = new FakeAccounts()
  accounts.accounts = [
    { id: "founder", email: "founder@example.com", role: "user" },
    { id: "player", email: "player@example.com", role: "user" },
  ]
})

const promote = (email: string) =>
  new PromoteSuperadmin(accounts).execute(email)

describe("PromoteSuperadmin (RN-190)", () => {
  it("promotes the account, whatever the case of the address", async () => {
    await expect(promote(" Founder@Example.com ")).resolves.toBe("promoted")
    await expect(accounts.listSuperadminIds()).resolves.toEqual(["founder"])
  })

  it("ends the sessions from before the promotion, only of that account", async () => {
    await promote("founder@example.com")

    expect([...accounts.signedIn]).toEqual(["player"])
  })

  it("changes nothing when repeated for the same account", async () => {
    await promote("founder@example.com")
    accounts.signedIn.add("founder")

    await expect(promote("founder@example.com")).resolves.toBe(
      "already_superadmin"
    )
    expect(accounts.writes).toBe(1)
    expect(accounts.signedIn).toContain("founder")
  })

  it("refuses an account that does not exist", async () => {
    await expect(promote("nobody@example.com")).rejects.toBeInstanceOf(
      AccountNotFoundError
    )
  })

  it("refuses a second superadmin (RN-194)", async () => {
    await promote("founder@example.com")

    await expect(promote("player@example.com")).rejects.toBeInstanceOf(
      AnotherSuperadminError
    )
    await expect(accounts.listSuperadminIds()).resolves.toEqual(["founder"])
    expect(accounts.signedIn).toContain("player")
  })

  it("refuses an invalid address", async () => {
    await expect(promote("founder")).rejects.toBeInstanceOf(
      InvalidEmailAddressError
    )
  })
})
