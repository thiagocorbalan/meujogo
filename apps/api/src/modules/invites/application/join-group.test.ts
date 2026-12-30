import { beforeEach, describe, expect, it } from "vitest"
import { AccountNameRequiredError } from "../../../kernel/account-name-required.error.js"
import type { NewcomerPlayer } from "../domain/claimable-player.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import {
  GroupUnavailableError,
  InviteBusyError,
  InviteExpiredError,
  PlayerAlreadyClaimedError,
  RulesChangedError,
} from "../domain/invite-errors.js"
import type { JoinChoice, RequestedChoice } from "../domain/join-choice.js"
import type { Participation } from "../domain/participation.js"
import { JoinGroup, type JoinGroupInput } from "./join-group.js"
import type {
  EntryInProgress,
  EntryRef,
  EntryRepository,
} from "./ports/entry-repository.js"

const NOW = new Date("2026-12-27T12:00:00Z")
const TOKEN = "a".repeat(43)
const IGOR: JoinChoice = { kind: "existing", playerId: "igor" }
const AS_NEW: JoinChoice = { kind: "new", position: "goalkeeper" }

/** One group and one account; `saved` has what the entry wrote. */
class FakeEntries implements EntryRepository {
  accountName = "Nina"
  requiresApproval = false
  rulesVersion: number | null = null
  participation: Participation | null = null
  expiresAt = new Date("2026-12-28T12:00:00Z")
  suspendedAt: Date | null = null
  freePlayers = ["igor"]
  isOpen = false
  opened = 0
  commitFails = false
  saved = {
    linked: [] as string[],
    created: [] as NewcomerPlayer[],
    members: [] as string[],
    requests: [] as RequestedChoice[],
    acks: [] as { memberId: string; version: number }[],
    log: [] as InviteAuditEntry[],
  }

  async enter<Result>(
    { token }: EntryRef,
    work: (entry: EntryInProgress | null) => Promise<Result>
  ): Promise<Result> {
    this.opened += 1
    this.isOpen = true
    if (token !== TOKEN) return work(null)
    let playerIsHeld = false
    const beforeThePlayer = <Value>(value: Value): Value => {
      if (playerIsHeld) throw new Error("Read after the player was held")
      return value
    }
    const result = await work({
      accountName: this.accountName,
      participation: this.participation,
      invite: {
        expiresAt: this.expiresAt,
        group: {
          id: "group_1",
          slug: "racha",
          name: "Racha",
          emblemKey: null,
          accentColor: null,
          suspendedAt: this.suspendedAt,
          closedAt: null,
        },
      },
      findSettings: async () =>
        beforeThePlayer({
          requiresApproval: this.requiresApproval,
          initialElo: 1500,
        }),
      findRulesVersion: async () => beforeThePlayer(this.rulesVersion),
      holdPlayer: async (playerId) => {
        playerIsHeld = true
        return this.freePlayers.includes(playerId)
      },
      linkPlayer: async (playerId) => {
        if (!playerIsHeld) throw new Error("Linked without holding")
        this.saved.linked.push(playerId)
      },
      createPlayer: async (player) => {
        this.saved.created.push(player)
        return "new_player"
      },
      addMember: async () => {
        this.saved.members.push("new_member")
        return "new_member"
      },
      addRequest: async (choice) => {
        this.saved.requests.push(choice)
        return "new_request"
      },
      acceptRules: async (memberId, version) => {
        this.saved.acks.push({ memberId, version })
      },
      record: async (entry) => {
        this.saved.log.push(entry)
      },
    })
    if (this.commitFails) throw new InviteBusyError()
    this.isOpen = false
    return result
  }
}

let entries: FakeEntries
/** The group of each time that the open games were told. */
let told: string[]
const openGames = {
  playersChanged: (groupId: string) => {
    if (entries.isOpen) throw new Error("Told before the end of the entry")
    told.push(groupId)
  },
}

beforeEach(() => {
  entries = new FakeEntries()
  told = []
})

const join = (choice: JoinChoice, input: Partial<JoinGroupInput> = {}) =>
  new JoinGroup(entries, openGames, () => NOW).execute({
    token: TOKEN,
    userId: "nina",
    choice,
    ...input,
  })

const NOTHING = new FakeEntries().saved
const ACTIVE = { status: "active", slug: "racha" }
const PENDING = { status: "pending", groupId: "group_1" }

describe("the link", () => {
  it("is not even looked up when malformed", async () => {
    await expect(join(IGOR, { token: "x" })).rejects.toThrow(InviteExpiredError)
    expect(entries.opened).toBe(0)
  })

  it("is refused when unknown", async () => {
    await expect(join(IGOR, { token: "b".repeat(43) })).rejects.toThrow(
      InviteExpiredError
    )
  })

  it("is refused from the very instant that it expires", async () => {
    entries.expiresAt = NOW

    await expect(join(IGOR)).rejects.toThrow(InviteExpiredError)
    expect(entries.saved).toEqual(NOTHING)
  })

  it("is refused in a suspended group", async () => {
    entries.suspendedAt = NOW

    await expect(join(IGOR)).rejects.toThrow(GroupUnavailableError)
    expect(entries.saved).toEqual(NOTHING)
  })
})

describe.each([
  ["a visitor", null],
  [
    "someone declined",
    { memberId: "old", status: "declined", hasPlayer: false },
  ],
] as const)("the entry of %s", (_who, participation) => {
  beforeEach(() => {
    entries.participation = participation
  })

  it("links the chosen player", async () => {
    await expect(join(IGOR)).resolves.toEqual(ACTIVE)
    expect(entries.saved).toEqual({
      ...NOTHING,
      linked: ["igor"],
      members: ["new_member"],
      log: [
        {
          action: "member_joined",
          targetId: "new_member",
          data: { userId: "nina", playerId: "igor" },
        },
      ],
    })
  })

  it("creates the player of who is new, with the ELO of the group", async () => {
    await expect(join(AS_NEW)).resolves.toEqual(ACTIVE)
    expect(entries.saved.created).toEqual([
      {
        name: "Nina",
        nickname: null,
        position: "goalkeeper",
        type: "regular",
        status: "active",
        skill: "medium",
        fieldPosition: "midfield",
        pace: "medium",
        attributesRatedAt: null,
        elo: 1500,
      },
    ])
    expect(entries.saved.log).toMatchObject([
      { data: { userId: "nina", playerId: "new_player" } },
    ])
  })

  it.each([
    [IGOR, IGOR],
    [AS_NEW, { kind: "new", name: "Nina", position: "goalkeeper" }],
  ] as const)(
    "becomes a request when the group approves: %j",
    async (choice, kept) => {
      entries.requiresApproval = true

      await expect(join(choice)).resolves.toEqual(PENDING)
      expect(entries.saved).toEqual({ ...NOTHING, requests: [kept] })
    }
  )

  it.each([
    [false, ACTIVE, "new_member"],
    [true, PENDING, "new_request"],
  ])(
    "keeps the acceptance of the rules (approval: %s)",
    async (requiresApproval, result, memberId) => {
      entries.requiresApproval = requiresApproval
      entries.rulesVersion = 3

      await expect(join(IGOR, { acceptedRulesVersion: 3 })).resolves.toEqual(
        result
      )
      expect(entries.saved.acks).toEqual([{ memberId, version: 3 }])
    }
  )

  it.each([undefined, 2, 4])(
    "needs the current rules, not the version %s",
    async (acceptedRulesVersion) => {
      entries.rulesVersion = 3

      await expect(join(IGOR, { acceptedRulesVersion })).rejects.toThrow(
        RulesChangedError
      )
      expect(entries.saved).toEqual(NOTHING)
    }
  )

  it("ignores a version when the group wrote no rules", async () => {
    await expect(join(IGOR, { acceptedRulesVersion: 3 })).resolves.toEqual(
      ACTIVE
    )
    expect(entries.saved.acks).toEqual([])
  })

  it.each([false, true])(
    "is refused when the player is not free (approval: %s)",
    async (requiresApproval) => {
      entries.requiresApproval = requiresApproval
      entries.freePlayers = []

      await expect(join(IGOR)).rejects.toThrow(PlayerAlreadyClaimedError)
      expect(entries.saved).toEqual(NOTHING)
    }
  )

  it.each([IGOR, AS_NEW])("needs a name in the account: %j", async (choice) => {
    entries.accountName = " \u200b "

    await expect(join(choice)).rejects.toThrow(AccountNameRequiredError)
    expect(entries.saved).toEqual(NOTHING)
  })
})

describe("the member without a player", () => {
  beforeEach(() => {
    entries.participation = {
      memberId: "member_1",
      status: "active",
      hasPlayer: false,
    }
    entries.rulesVersion = 3
    entries.requiresApproval = true
  })

  it.each([
    [IGOR, "igor"],
    [AS_NEW, "new_player"],
  ])(
    "takes one without the rules and the approval: %j",
    async (choice, playerId) => {
      await expect(join(choice)).resolves.toEqual(ACTIVE)
      expect(entries.saved).toMatchObject({
        members: [],
        requests: [],
        acks: [],
        log: [
          {
            action: "player_claimed",
            targetId: "member_1",
            data: { userId: "nina", playerId },
          },
        ],
      })
    }
  )

  it("is refused when the player is not free", async () => {
    entries.freePlayers = []

    await expect(join(IGOR)).rejects.toThrow(PlayerAlreadyClaimedError)
    expect(entries.saved).toEqual(NOTHING)
  })
})

describe("what the open games are told", () => {
  const WITHOUT_PLAYER = {
    memberId: "member_1",
    status: "active",
    hasPlayer: false,
  } as const

  it.each([
    ["the player of who is new", null, AS_NEW],
    ["the new player of a member", WITHOUT_PLAYER, AS_NEW],
    ["the player that a member takes", WITHOUT_PLAYER, IGOR],
  ])("is %s, once", async (_what, participation, choice) => {
    entries.participation = participation

    await join(choice)

    expect(told).toEqual(["group_1"])
  })

  it.each([
    ["a visitor takes a player of the list", { participation: null }, IGOR],
    ["the entry waits for approval", { requiresApproval: true }, AS_NEW],
    [
      "the member already has a player",
      { participation: { ...WITHOUT_PLAYER, hasPlayer: true } },
      AS_NEW,
    ],
  ])("is nothing when %s", async (_what, situation, choice) => {
    Object.assign(entries, situation)

    await join(choice)

    expect(told).toEqual([])
  })

  it("is nothing when the entry fails", async () => {
    entries.commitFails = true

    await expect(join(AS_NEW)).rejects.toThrow(InviteBusyError)

    expect(told).toEqual([])
  })
})

describe("who has nothing left to do", () => {
  it.each([
    ["is a member", "active", true, ACTIVE],
    ["waits for an answer", "pending", false, PENDING],
  ] as const)(
    "gets the current situation when %s, and nothing changes",
    async (_what, status, hasPlayer, result) => {
      entries.participation = { memberId: "member_1", status, hasPlayer }
      entries.rulesVersion = 3
      entries.accountName = ""

      await expect(join(IGOR)).resolves.toEqual(result)
      expect(entries.saved).toEqual(NOTHING)
    }
  )
})
