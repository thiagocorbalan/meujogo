import { beforeEach, describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { MemberAuditEntry } from "../domain/member-audit.js"
import {
  AlreadyOwnsGroupError,
  OnlyOwnerManagesAdminsError,
  OwnerIsProtectedError,
} from "../domain/member-errors.js"
import type { LinkedPlayer, Membership } from "../domain/member.js"
import { ChangeMemberRole } from "./change-member-role.js"
import { ListMembers } from "./list-members.js"
import type {
  MemberActionRef,
  MemberRecord,
  MemberRepository,
  MembersInAction,
  MembersInTransfer,
} from "./ports/member-repository.js"
import { RemoveMember } from "./remove-member.js"
import { TransferOwnership } from "./transfer-ownership.js"
import { UnlinkMemberPlayer } from "./unlink-member-player.js"

interface Player extends LinkedPlayer {
  userId: string | null
}

/** One group, "group_1"; any other group is empty. */
class FakeMembers implements MemberRepository {
  rows: Membership[] = []
  players: Player[] = []
  log: MemberAuditEntry[] = []
  /** What the target owns besides this group. */
  targetOwnership = { ownedGroups: 0, maxGroupsOwned: 1 }

  given(id: string, role: GroupRole, { withPlayer = false } = {}) {
    const userId = `user_${id}`
    this.rows.push({ id, userId, role })
    if (withPlayer) {
      this.players.push({
        id: `player_${id}`,
        name: id,
        nickname: null,
        avatarKey: null,
        userId,
      })
    }
  }

  async list(groupId: string): Promise<MemberRecord[]> {
    return groupId === "group_1" ? this.rows.map((row) => this.view(row)) : []
  }

  async act<Result>(
    { groupId, actorId, targetId }: MemberActionRef,
    work: (members: MembersInAction) => Promise<Result>
  ) {
    const find = (memberId: string) =>
      (groupId === "group_1" && this.rows.find(({ id }) => id === memberId)) ||
      null
    return work({
      actor: find(actorId),
      target: find(targetId),
      find: async (memberId) => this.view(this.row(memberId)),
      changeRole: async (memberId, role) => {
        if (role === "owner" && this.owners.length > 0) {
          throw new Error("Two owners")
        }
        const changed = { ...this.row(memberId), role }
        this.rows = this.rows.map((row) =>
          row.id === memberId ? changed : row
        )
      },
      delete: async (memberId) => {
        this.rows = this.rows.filter(({ id }) => id !== memberId)
      },
      unlinkPlayer: async (userId) => {
        const player = this.players.find((row) => row.userId === userId)
        if (!player) return null
        player.userId = null
        return player.id
      },
      record: async (entry) => {
        this.log.push(entry)
      },
    })
  }

  transfer<Result>(
    ref: MemberActionRef,
    work: (members: MembersInTransfer) => Promise<Result>
  ) {
    return this.act(ref, (members) =>
      work({
        ...members,
        readTargetOwnership: async () => this.targetOwnership,
      })
    )
  }

  get owners() {
    return this.rows.filter(({ role }) => role === "owner")
  }

  roleOf(memberId: string) {
    return this.rows.find(({ id }) => id === memberId)?.role
  }

  snapshot() {
    return structuredClone([this.rows, this.players, this.log])
  }

  private row(memberId: string): Membership {
    const row = this.rows.find(({ id }) => id === memberId)
    if (!row) throw new Error("No such member")
    return row
  }

  private view({ id, role, userId }: Membership): MemberRecord {
    const player = this.players.find((row) => row.userId === userId)
    if (!player) return { id, accountName: id, role, player: null }
    const { id: playerId, name, nickname, avatarKey } = player
    return {
      id,
      accountName: id,
      role,
      player: { id: playerId, name, nickname, avatarKey },
    }
  }
}

const ref = (actorId: string, targetId: string, groupId = "group_1") => ({
  groupId,
  actorId,
  targetId,
})

let members: FakeMembers

beforeEach(() => {
  members = new FakeMembers()
  members.given("olga", "owner", { withPlayer: true })
  members.given("ana", "admin", { withPlayer: true })
  members.given("mila", "moderator")
  members.given("igor", "player", { withPlayer: true })
})

const changeRole = (
  target: MemberActionRef,
  role: "admin" | "moderator" | "player"
) => new ChangeMemberRole(members).execute(target, role)
const remove = (target: MemberActionRef) =>
  new RemoveMember(members).execute(target)
const unlink = (target: MemberActionRef) =>
  new UnlinkMemberPlayer(members).execute(target)
const transfer = (target: MemberActionRef) =>
  new TransferOwnership(members).execute(target)

describe("ListMembers", () => {
  it("lists the members of the group, from the owner to the players", async () => {
    members.rows.reverse()
    const list = new ListMembers(members)

    const listed = await list.execute("group_1")

    expect(listed.map(({ id }) => id)).toEqual(["olga", "ana", "mila", "igor"])
    await expect(list.execute("group_2")).resolves.toEqual([])
  })
})

describe("ListMembers with accounts that show no name", () => {
  it("orders them by the player, and the ones without it last", async () => {
    const row = (id: string, accountName: string, playerName?: string) => ({
      id,
      accountName,
      role: "player" as const,
      player: playerName
        ? { id, name: playerName, nickname: null, avatarKey: null }
        : null,
    })
    const list = new ListMembers({
      list: async () => [row("1", " "), row("2", "Caio"), row("3", "", "Bia")],
    })

    const listed = await list.execute("group_1")

    expect(listed.map(({ id, name }) => [id, name])).toEqual([
      ["3", null],
      ["2", "Caio"],
      ["1", null],
    ])
  })
})

describe("ChangeMemberRole (UC-03)", () => {
  it("changes the role and logs it", async () => {
    await expect(
      changeRole(ref("ana", "igor"), "moderator")
    ).resolves.toMatchObject({ id: "igor", role: "moderator" })
    expect(members.roleOf("igor")).toBe("moderator")
    expect(members.log).toEqual([
      {
        action: "member_role_changed",
        targetId: "igor",
        data: { userId: "user_igor", from: "player", to: "moderator" },
      },
    ])
  })

  it("lets only the owner promote to admin", async () => {
    const before = members.snapshot()
    await expect(
      changeRole(ref("ana", "igor"), "admin")
    ).rejects.toBeInstanceOf(OnlyOwnerManagesAdminsError)
    expect(members.snapshot()).toEqual(before)

    await changeRole(ref("olga", "igor"), "admin")
    expect(members.roleOf("igor")).toBe("admin")
  })

  it("answers the member and logs nothing when the role is the same", async () => {
    const before = members.snapshot()

    await expect(
      changeRole(ref("ana", "igor"), "player")
    ).resolves.toMatchObject({ id: "igor", role: "player" })
    expect(members.snapshot()).toEqual(before)
  })
})

describe("RemoveMember (RN-154)", () => {
  it("deletes the member, keeps the player without account and logs both", async () => {
    await remove(ref("ana", "igor"))

    expect(members.roleOf("igor")).toBeUndefined()
    expect(members.players.map(({ id, userId }) => [id, userId])).toEqual([
      ["player_olga", "user_olga"],
      ["player_ana", "user_ana"],
      ["player_igor", null],
    ])
    expect(members.log).toEqual([
      {
        action: "member_removed",
        targetId: "igor",
        data: { userId: "user_igor", role: "player", playerId: "player_igor" },
      },
    ])
  })

  it("logs that the member had no player", async () => {
    await remove(ref("olga", "mila"))

    expect(members.log).toMatchObject([{ data: { playerId: null } }])
  })
})

describe("UnlinkMemberPlayer (UC-03)", () => {
  it("empties the link, keeps the role and logs it", async () => {
    await expect(unlink(ref("ana", "igor"))).resolves.toEqual({
      id: "igor",
      name: "igor",
      role: "player",
      player: null,
    })
    expect(members.log).toEqual([
      {
        action: "player_unlinked",
        targetId: "igor",
        data: { userId: "user_igor", playerId: "player_igor" },
      },
    ])
  })

  it("logs nothing when there is no player", async () => {
    const before = members.snapshot()

    await expect(unlink(ref("ana", "mila"))).resolves.toMatchObject({
      id: "mila",
      player: null,
    })
    expect(members.snapshot()).toEqual(before)
  })
})

describe("TransferOwnership (RN-233)", () => {
  it.each(["ana", "mila", "igor"])(
    "makes %s the owner and the previous one an admin, with one line in the log",
    async (target) => {
      await expect(transfer(ref("olga", target))).resolves.toMatchObject({
        id: target,
        role: "owner",
      })
      expect(members.owners.map(({ id }) => id)).toEqual([target])
      expect(members.roleOf("olga")).toBe("admin")
      expect(members.log).toEqual([
        {
          action: "ownership_transferred",
          targetId: target,
          data: { userId: `user_${target}` },
        },
      ])
    }
  )

  it("changes nothing when the owner is the target", async () => {
    const before = members.snapshot()

    await expect(transfer(ref("olga", "olga"))).resolves.toMatchObject({
      id: "olga",
      role: "owner",
    })
    expect(members.snapshot()).toEqual(before)
  })

  it.each(["ana", "mila", "igor"])(
    "refuses %s, who is not the owner",
    async (actor) => {
      const before = members.snapshot()

      await expect(transfer(ref(actor, "igor"))).rejects.toBeInstanceOf(
        ForbiddenError
      )
      expect(members.snapshot()).toEqual(before)
    }
  )
})

describe("TransferOwnership to who already owns groups (RN-175, RN-233)", () => {
  it.each([
    [1, 1],
    [2, 2],
    [0, 0],
  ])(
    "refuses who owns %i with a limit of %i and changes nothing",
    async (ownedGroups, maxGroupsOwned) => {
      members.targetOwnership = { ownedGroups, maxGroupsOwned }
      const before = members.snapshot()

      await expect(transfer(ref("olga", "igor"))).rejects.toBeInstanceOf(
        AlreadyOwnsGroupError
      )
      expect(members.snapshot()).toEqual(before)
    }
  )

  it("accepts who has a higher limit", async () => {
    members.targetOwnership = { ownedGroups: 1, maxGroupsOwned: 2 }

    await transfer(ref("olga", "igor"))

    expect(members.owners.map(({ id }) => id)).toEqual(["igor"])
  })

  it("does not give the group back to who created another meanwhile", async () => {
    await transfer(ref("olga", "igor"))
    members.targetOwnership = { ownedGroups: 1, maxGroupsOwned: 1 }

    await expect(transfer(ref("igor", "olga"))).rejects.toBeInstanceOf(
      AlreadyOwnsGroupError
    )
    expect(members.owners.map(({ id }) => id)).toEqual(["igor"])
  })

  it("gives the group back to who owns no other", async () => {
    await transfer(ref("olga", "igor"))
    await transfer(ref("igor", "olga"))

    expect(members.owners.map(({ id }) => id)).toEqual(["olga"])
  })

  it("lets the owner be the target, who owns this very group", async () => {
    members.targetOwnership = { ownedGroups: 1, maxGroupsOwned: 1 }

    await expect(transfer(ref("olga", "olga"))).resolves.toMatchObject({
      role: "owner",
    })
  })

  it("tells who is not the owner nothing about the groups of the target", async () => {
    members.targetOwnership = { ownedGroups: 1, maxGroupsOwned: 1 }

    await expect(transfer(ref("ana", "igor"))).rejects.toBeInstanceOf(
      ForbiddenError
    )
  })
})

const ACTIONS: [string, (target: MemberActionRef) => Promise<unknown>][] = [
  ["change the role", (target) => changeRole(target, "moderator")],
  ["remove", remove],
  ["unlink", unlink],
]

describe.each(ACTIONS)("to %s", (_name, act) => {
  it.each([
    ["the owner, by an admin", "ana", "olga", OwnerIsProtectedError],
    ["the owner, by themselves", "olga", "olga", OwnerIsProtectedError],
    ["an admin, by themselves", "ana", "ana", OnlyOwnerManagesAdminsError],
    ["a member, by a moderator", "mila", "igor", ForbiddenError],
    ["a member, by a player", "igor", "mila", ForbiddenError],
  ])("is refused on %s", async (_case, actor, target, refusal) => {
    const before = members.snapshot()

    await expect(act(ref(actor, target))).rejects.toBeInstanceOf(refusal)
    expect(members.snapshot()).toEqual(before)
  })
})

describe.each([...ACTIONS, ["transfer", transfer] as (typeof ACTIONS)[number]])(
  "what the locked rows say, to %s",
  (_name, act) => {
    it("does not find an actor who left the group", async () => {
      const before = members.snapshot()

      await expect(act(ref("gone", "igor"))).rejects.toBeInstanceOf(
        NotFoundError
      )
      expect(members.snapshot()).toEqual(before)
    })

    it("does not find a target who left, or is of another group", async () => {
      const before = members.snapshot()

      await expect(act(ref("olga", "gone"))).rejects.toBeInstanceOf(
        NotFoundError
      )
      await expect(act(ref("olga", "igor", "group_2"))).rejects.toBeInstanceOf(
        NotFoundError
      )
      expect(members.snapshot()).toEqual(before)
    })

    it("tells an actor without the role nothing about the target", async () => {
      await expect(act(ref("mila", "gone"))).rejects.toBeInstanceOf(
        ForbiddenError
      )
    })
  }
)
