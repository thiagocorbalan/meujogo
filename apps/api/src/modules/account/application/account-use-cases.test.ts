import { beforeEach, describe, expect, it } from "vitest"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { OwnedGroup } from "../domain/account-deletion.js"
import {
  AccountBusyError,
  AccountDeletionChangedError,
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
    id: "ana",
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
      id: "ana",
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

  wasOpened = false

  constructor(private readonly steps: string[]) {}

  async delete<Result>(
    userId: string,
    work: (account: AccountInDeletion) => Promise<Result>
  ): Promise<Result> {
    this.wasOpened = true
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

  it.each([
    ["no group", [], []],
    ["a suspended group, which does not close", [SUSPENDED], []],
    [
      "the same groups in another order",
      [RACHA, { ...RACHA, id: "group_2" }],
      ["group_2", "group_1"],
    ],
  ])(
    "deletes what was confirmed with %s",
    async (_what, ownedGroups, closingGroupIds) => {
      accounts.ownedGroups = ownedGroups

      await deleteAccount.execute("ana", { accountId: "ana", closingGroupIds })

      expect(steps).toContain("commit")
    }
  )

  it.each([
    ["a group was created", [RACHA], []],
    [
      "one more group was created",
      [RACHA, { ...RACHA, id: "group_2" }],
      ["group_1"],
    ],
    ["the group is no longer theirs", [], ["group_1"]],
    ["the group was suspended", [SUSPENDED], ["group_1"]],
    ["it was another group", [RACHA], ["group_2"]],
  ])(
    "changes nothing when, since the confirmation, %s",
    async (_what, ownedGroups, closingGroupIds) => {
      accounts.ownedGroups = ownedGroups

      await expect(
        deleteAccount.execute("ana", { accountId: "ana", closingGroupIds })
      ).rejects.toThrow(AccountDeletionChangedError)
      expect(steps).toEqual([])
    }
  )

  it("still names the group to pass on, when someone joined it meanwhile", async () => {
    accounts.ownedGroups = [SHARED]

    await expect(
      deleteAccount.execute("ana", {
        accountId: "ana",
        closingGroupIds: ["group_1"],
      })
    ).rejects.toThrow(OwnerMustTransferGroupError)
  })

  it.each([
    ["protected", true, []],
    ["the owner of a shared group", false, [SHARED]],
  ])(
    "does not even look at the account of the session, %s, when another one was confirmed",
    async (_who, isProtected, ownedGroups) => {
      Object.assign(accounts, { isProtected, ownedGroups })

      const error = await deleteAccount
        .execute("ana", { accountId: "bia", closingGroupIds: [] })
        .catch((reason: unknown) => reason)

      expect(error).toBeInstanceOf(AccountDeletionChangedError)
      expect(error).toMatchObject({ details: undefined })
      expect(accounts.wasOpened).toBe(false)
    }
  )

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
