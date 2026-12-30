import { beforeEach, describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { NewcomerPlayer } from "../domain/claimable-player.js"
import type { InviteAuditEntry } from "../domain/invite-audit.js"
import {
  InviteBusyError,
  PlayerAlreadyClaimedError,
  RequestAlreadyAnsweredError,
} from "../domain/invite-errors.js"
import type { StoredRequest } from "../domain/join-request.js"
import { ApproveJoinRequest } from "./approve-join-request.js"
import { DeclineJoinRequest } from "./decline-join-request.js"
import type {
  AnsweredPerson,
  JoinAnswerNotice,
} from "./ports/join-answer-notice.js"
import type {
  AnswerInProgress,
  AnswerRef,
  JoinRequestRepository,
} from "./ports/join-request-repository.js"

const REF = {
  groupId: "group_1",
  memberId: "ana",
  userId: "user_ana",
  requestId: "request_1",
}
const FOR_IGOR: StoredRequest = {
  id: "request_1",
  userId: "nina",
  status: "pending",
  choice: { kind: "existing", playerId: "igor" },
}
const AS_NEW: StoredRequest = {
  ...FOR_IGOR,
  choice: { kind: "new", name: "Nina", position: "goalkeeper" },
}
const NINA: AnsweredPerson = {
  email: "nina@example.com",
  group: { name: "Racha", slug: "racha" },
}

class FakeRequests implements Pick<JoinRequestRepository, "answer"> {
  actorRole: GroupRole | null = "admin"
  request: StoredRequest | null = FOR_IGOR
  playerIsFree = true
  commitFails = false
  saved = {
    linked: [] as string[],
    created: [] as [string, NewcomerPlayer][],
    closed: [] as [string, string][],
    log: [] as InviteAuditEntry[],
  }

  async answer<Result>(
    _ref: AnswerRef,
    work: (answer: AnswerInProgress) => Promise<Result>
  ): Promise<Result> {
    const result = await work({
      actorRole: this.actorRole,
      request: this.request,
      findInitialElo: async () => 1500,
      linkPlayer: async (playerId, userId) => {
        if (this.playerIsFree) this.saved.linked.push(`${playerId} ${userId}`)
        return this.playerIsFree
      },
      createPlayer: async (userId, player) => {
        this.saved.created.push([userId, player])
        return "new_player"
      },
      close: async (requestId, status) => {
        this.saved.closed.push([requestId, status])
      },
      findPerson: async () => NINA,
      record: async (entry) => {
        this.saved.log.push(entry)
      },
    })
    if (this.commitFails) throw new InviteBusyError()
    return result
  }
}

class FakeNotice implements JoinAnswerNotice {
  sent: [string, AnsweredPerson][] = []

  approved(person: AnsweredPerson) {
    this.sent.push(["approved", person])
  }

  declined(person: AnsweredPerson) {
    this.sent.push(["declined", person])
  }
}

const NOTHING = new FakeRequests().saved
let requests: FakeRequests
let notice: FakeNotice
/** The group of each time that the open games were told. */
let told: string[]
const openGames = {
  playersChanged: (groupId: string) => void told.push(groupId),
}

beforeEach(() => {
  requests = new FakeRequests()
  notice = new FakeNotice()
  told = []
})

const approve = () =>
  new ApproveJoinRequest(requests, notice, openGames).execute(REF)
const decline = () => new DeclineJoinRequest(requests, notice).execute(REF)

describe("ApproveJoinRequest", () => {
  it("links the requested player and tells the person", async () => {
    await approve()

    expect(requests.saved).toEqual({
      linked: ["igor nina"],
      created: [],
      closed: [["request_1", "active"]],
      log: [
        {
          action: "join_approved",
          targetId: "request_1",
          data: { userId: "nina", playerId: "igor" },
        },
      ],
    })
    expect(notice.sent).toEqual([["approved", NINA]])
    expect(told).toEqual([])
  })

  it("creates who is new as the request says, with the ELO of the group", async () => {
    requests.request = AS_NEW

    await approve()

    expect(requests.saved.created).toEqual([
      [
        "nina",
        expect.objectContaining({
          name: "Nina",
          position: "goalkeeper",
          elo: 1500,
        }),
      ],
    ])
    expect(requests.saved.log).toMatchObject([
      { data: { playerId: "new_player" } },
    ])
    expect(told).toEqual(["group_1"])
  })

  it("is refused when the player already has an account", async () => {
    requests.playerIsFree = false

    await expect(approve()).rejects.toThrow(PlayerAlreadyClaimedError)
    expect(requests.saved).toEqual(NOTHING)
    expect(notice.sent).toEqual([])
  })
})

describe("DeclineJoinRequest", () => {
  it.each([
    [FOR_IGOR, "igor"],
    [AS_NEW, null],
  ])(
    "closes the request, gives no player and tells the person",
    async (request, playerId) => {
      requests.request = request

      await decline()

      expect(requests.saved).toEqual({
        ...NOTHING,
        closed: [["request_1", "declined"]],
        log: [
          {
            action: "join_declined",
            targetId: "request_1",
            data: { userId: "nina", playerId },
          },
        ],
      })
      expect(notice.sent).toEqual([["declined", NINA]])
    }
  )
})

describe.each([
  ["approve", approve],
  ["decline", decline],
])("to %s", (_name, answer) => {
  it.each([
    [null, NotFoundError],
    ["player", ForbiddenError],
    ["moderator", ForbiddenError],
  ] as const)(
    "is refused to who is now %s, whatever the request",
    async (role, error) => {
      requests.actorRole = role
      requests.request = null

      await expect(answer()).rejects.toThrow(error)
    }
  )

  it("needs a request of the group", async () => {
    requests.request = null

    await expect(answer()).rejects.toThrow(NotFoundError)
  })

  it.each(["active", "declined"] as const)(
    "is refused when the request is already %s",
    async (status) => {
      requests.request = { ...FOR_IGOR, status, choice: null }

      await expect(answer()).rejects.toThrow(RequestAlreadyAnsweredError)
      expect(requests.saved).toEqual(NOTHING)
      expect(notice.sent).toEqual([])
    }
  )

  it("tells nobody when nothing was saved", async () => {
    requests.request = AS_NEW
    requests.commitFails = true

    await expect(answer()).rejects.toThrow(InviteBusyError)
    expect(notice.sent).toEqual([])
    expect(told).toEqual([])
  })
})
