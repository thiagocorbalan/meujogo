import { beforeEach, describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import type { Invite } from "../domain/invite.js"
import { GetGroupInvite } from "./get-group-invite.js"
import type {
  ActorRef,
  InviteInReplacement,
  InviteRepository,
} from "./ports/invite-repository.js"
import { ReplaceGroupInvite } from "./replace-group-invite.js"

const NOW = new Date("2026-12-27T12:00:00Z")
const ANA = { groupId: "group_1", memberId: "ana", userId: "user_ana" }

class FakeInvites implements Pick<InviteRepository, "findOf" | "replace"> {
  actorRole: GroupRole | null = "admin"
  invite: Invite | null = null
  log: InviteAuditEntry[] = []

  async findOf() {
    return this.invite
  }

  replace<Result>(
    _actor: ActorRef,
    work: (invite: InviteInReplacement) => Promise<Result>
  ): Promise<Result> {
    return work({
      actorRole: this.actorRole,
      save: async (invite) => {
        this.invite = invite
      },
      record: async (entry) => {
        this.log.push(entry)
      },
    })
  }
}

let invites: FakeInvites

beforeEach(() => {
  invites = new FakeInvites()
})

describe("GetGroupInvite", () => {
  const get = () => new GetGroupInvite(invites, () => NOW).execute("group_1")

  it("has nothing in a group without a link", async () => {
    await expect(get()).resolves.toBeNull()
  })

  it("gives the link until the instant that it expires", async () => {
    const valid = { token: "old", expiresAt: new Date(NOW.getTime() + 1) }
    invites.invite = valid
    await expect(get()).resolves.toEqual(valid)

    invites.invite = { token: "old", expiresAt: NOW }
    await expect(get()).resolves.toBeNull()
  })
})

describe("ReplaceGroupInvite", () => {
  const replace = () =>
    new ReplaceGroupInvite(
      invites,
      () => "new",
      () => NOW
    ).execute(ANA)

  it("puts a link of 7 days in the place of the previous one", async () => {
    invites.invite = { token: "old", expiresAt: NOW }
    const expected = {
      token: "new",
      expiresAt: new Date("2027-01-03T12:00:00Z"),
    }

    await expect(replace()).resolves.toEqual(expected)
    expect(invites.invite).toEqual(expected)
    expect(invites.log).toEqual([
      { action: "invite_generated", targetId: "group_1", data: {} },
    ])
  })

  it.each([
    [null, NotFoundError],
    ["player", ForbiddenError],
    ["moderator", ForbiddenError],
  ] as const)("is refused to who is now %s", async (role, error) => {
    invites.actorRole = role

    await expect(replace()).rejects.toThrow(error)
    expect(invites.invite).toBeNull()
    expect(invites.log).toEqual([])
  })
})
