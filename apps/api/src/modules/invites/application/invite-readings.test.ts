import { describe, expect, it } from "vitest"
import type { ClaimablePlayer } from "../domain/claimable-player.js"
import {
  GroupUnavailableError,
  InviteExpiredError,
} from "../domain/invite-errors.js"
import type { InvitedGroup } from "../domain/invited-group.js"
import type { Participation } from "../domain/participation.js"
import { GetInviteOptions } from "./get-invite-options.js"
import { GetInvitedGroup } from "./get-invited-group.js"
import { ListGroupJoinRequests } from "./list-group-join-requests.js"
import { ListMyJoinRequests } from "./list-my-join-requests.js"

const NOW = new Date("2026-12-27T12:00:00Z")
const TOKEN = "a".repeat(43)
const RACHA: InvitedGroup = {
  id: "group_1",
  slug: "racha",
  name: "Racha",
  emblemKey: null,
  accentColor: null,
  suspendedAt: null,
  closedAt: null,
}
const RULES = { contentMd: "# Regras", version: 3 }

const player = (name: string): ClaimablePlayer => ({
  id: name,
  name,
  nickname: null,
  position: "outfield",
  avatarKey: null,
})

function invitedGroup(group = RACHA, expiresAt = new Date(NOW.getTime() + 1)) {
  const invites = {
    findByToken: async (token: string) =>
      token === TOKEN ? { expiresAt, group } : null,
  }
  return new GetInvitedGroup(invites, () => NOW)
}

describe("GetInvitedGroup", () => {
  it("gives the group of a valid link", async () => {
    await expect(invitedGroup().execute(TOKEN)).resolves.toEqual(RACHA)
  })

  it("refuses an unknown or expired link, and any link of a suspended group", async () => {
    const suspended = { ...RACHA, suspendedAt: NOW }

    await expect(invitedGroup().execute("b".repeat(43))).rejects.toThrow(
      InviteExpiredError
    )
    await expect(invitedGroup(RACHA, NOW).execute(TOKEN)).rejects.toThrow(
      InviteExpiredError
    )
    await expect(invitedGroup(suspended, NOW).execute(TOKEN)).rejects.toThrow(
      GroupUnavailableError
    )
  })
})

describe("GetInviteOptions", () => {
  const optionsOf = (participation: Participation | null) =>
    new GetInviteOptions(invitedGroup(), {
      findParticipation: async () => participation,
      listClaimablePlayers: async () => [player("Zeca"), player("Átila")],
      findRules: async () => RULES,
    }).execute({ token: TOKEN, userId: "nina" })
  const inGroup = (
    status: Participation["status"],
    hasPlayer = false
  ): Participation => ({ memberId: "member_1", status, hasPlayer })
  const players = [player("Átila"), player("Zeca")]

  it.each([
    ["a visitor", null, { situation: "visitor", players, rules: RULES }],
    [
      "someone declined",
      inGroup("declined"),
      { situation: "visitor", players, rules: RULES },
    ],
    [
      "a member without a player",
      inGroup("active"),
      { situation: "member_without_player", players },
    ],
    ["a member", inGroup("active", true), { situation: "member" }],
    ["who waits", inGroup("pending"), { situation: "pending" }],
  ])("gives %s only what they need", async (_who, participation, expected) => {
    await expect(optionsOf(participation)).resolves.toEqual({
      group: RACHA,
      ...expected,
    })
  })
})

describe("the lists of requests", () => {
  it("leave out the groups that take nobody in", async () => {
    const open = { status: "pending", group: RACHA } as const
    const suspended = {
      status: "declined",
      group: { ...RACHA, suspendedAt: NOW },
    } as const
    const closed = {
      status: "declined",
      group: { ...RACHA, closedAt: NOW },
    } as const

    await expect(
      new ListMyJoinRequests({
        listOf: async () => [open, suspended, closed],
      }).execute("nina")
    ).resolves.toEqual([open])
  })

  it.each([
    ["  Nina", "Nina"],
    ["a".repeat(61), "a".repeat(60)],
    [" \u200b", null],
  ])("show the name of the account %j as %j", async (accountName, shown) => {
    const request = {
      id: "request_1",
      choice: { kind: "existing", player: player("Igor") },
      requestedAt: NOW,
    } as const

    await expect(
      new ListGroupJoinRequests({
        listPending: async () => [{ ...request, accountName }],
      }).execute("group_1")
    ).resolves.toEqual([{ ...request, accountName: shown }])
  })
})
