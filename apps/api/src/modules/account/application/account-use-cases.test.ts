import { beforeEach, describe, expect, it } from "vitest"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { OwnedGroup } from "../domain/account-deletion.js"
import {
  AccountBusyError,
  OwnerMustTransferGroupError,
  SuperadminIsProtectedError,
} from "../domain/account-errors.js"
import { DeleteAccount } from "./delete-account.js"
import { GetAccount } from "./get-account.js"
import type {
  AccountInDeletion,
  AccountRecord,
  AccountRepository,
} from "./ports/account-repository.js"

const RACHA: OwnedGroup = {
  id: "group_1",
  slug: "racha",
  name: "Racha",
  isSuspended: false,
  otherActiveMembers: 0,
}
const SHARED = { ...RACHA, otherActiveMembers: 1 }
const SUSPENDED = { ...SHARED, isSuspended: true }
const RACHA_REF = { id: "group_1", slug: "racha", name: "Racha" }

describe("GetAccount (UC-04)", () => {
  const ANA: AccountRecord = {
    email: "ana@example.com",
    signInMethod: "google",
    players: [],
    isProtected: false,
    ownedGroups: [SHARED],
  }
  const getAccount = new GetAccount({
    find: async (userId) => (userId === "ana" ? ANA : null),
  })

  it("tells what deleting would do, without the reasons behind it", async () => {
    await expect(getAccount.execute("ana")).resolves.toEqual({
      email: "ana@example.com",
      signInMethod: "google",
      players: [],
      deletion: { outcome: "must_transfer", groups: [RACHA_REF] },
    })
  })

  it("has no answer for an account that is gone", async () => {
    await expect(getAccount.execute("bia")).rejects.toThrow(
      UnauthenticatedError
    )
  })
})

/** Writes down, in order, what the use case asks for. */
class RecordingAccounts implements Pick<AccountRepository, "delete"> {
  isProtected = false
  ownedGroups: OwnedGroup[] = []
  failure: Error | null = null
  failsToCommit = false

  constructor(private readonly steps: string[]) {}

  async delete<Result>(
    userId: string,
    work: (account: AccountInDeletion) => Promise<Result>
  ): Promise<Result> {
    if (this.failure && !this.failsToCommit) throw this.failure
    const { steps, isProtected, ownedGroups } = this
    const result = await work({
      isProtected,
      ownedGroups,
      closeGroups: async (ids) => void steps.push(`close ${ids.join()}`),
      removePlayers: async () => {
        steps.push("remove players")
        return ["a.webp", "b.webp"]
      },
      erase: async () => void steps.push(`erase ${userId}`),
    })
    if (this.failure) throw this.failure
    steps.push("commit")
    return result
  }
}

describe("DeleteAccount (UC-40)", () => {
  let steps: string[]
  let accounts: RecordingAccounts
  let deleteAccount: DeleteAccount

  beforeEach(() => {
    steps = []
    accounts = new RecordingAccounts(steps)
    deleteAccount = new DeleteAccount(accounts, {
      delete: async (key) => void steps.push(`file ${key}`),
    })
  })

  const DELETED = [
    "remove players",
    "erase ana",
    "commit",
    "file a.webp",
    "file b.webp",
  ]

  it.each([
    ["who owns no group", [], DELETED],
    ["the owner of a suspended group", [SUSPENDED], DELETED],
    [
      "the owner who is alone, closing only the group that runs",
      [RACHA, { ...SUSPENDED, id: "group_2" }],
      ["close group_1", ...DELETED],
    ],
  ])(
    "deletes %s, and the files only after the commit",
    async (_who, ownedGroups, expected) => {
      accounts.ownedGroups = ownedGroups

      await deleteAccount.execute("ana")

      expect(steps).toEqual(expected)
    }
  )

  it("refuses who has to pass a group on, naming it, and changes nothing", async () => {
    accounts.ownedGroups = [SHARED]

    const error = await deleteAccount
      .execute("ana")
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(OwnerMustTransferGroupError)
    expect(error).toMatchObject({ details: { groups: [RACHA_REF] } })
    expect(steps).toEqual([])
  })

  it("refuses a protected account and changes nothing", async () => {
    accounts.isProtected = true

    await expect(deleteAccount.execute("ana")).rejects.toThrow(
      SuperadminIsProtectedError
    )
    expect(steps).toEqual([])
  })

  it.each([false, true])(
    "keeps the files when the deletion fails, even in the commit: %s",
    async (failsToCommit) => {
      accounts.failure = new AccountBusyError()
      accounts.failsToCommit = failsToCommit

      await expect(deleteAccount.execute("ana")).rejects.toThrow(
        AccountBusyError
      )
      expect(steps.filter((step) => step.startsWith("file"))).toEqual([])
    }
  )
})
