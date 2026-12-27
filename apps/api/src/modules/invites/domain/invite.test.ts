import { describe, expect, it } from "vitest"
import { byName, type ClaimablePlayer } from "./claimable-player.js"
import { GroupUnavailableError, InviteExpiredError } from "./invite-errors.js"
import { isValid, newInvite, requireOpen } from "./invite.js"
import type { InvitedGroup } from "./invited-group.js"
import { situationOf } from "./participation.js"

const NOW = new Date("2026-12-27T12:00:00Z")
const LATER = new Date("2026-12-27T12:00:00.001Z")
const RACHA: InvitedGroup = {
  id: "group_1",
  slug: "racha",
  name: "Racha",
  emblemKey: null,
  accentColor: null,
  suspendedAt: null,
  closedAt: null,
}

describe("the invite", () => {
  it("is valid for exactly 7 days", () => {
    const invite = newInvite("token", NOW)

    expect(invite.expiresAt).toEqual(new Date("2027-01-03T12:00:00Z"))
    expect(isValid(invite, new Date("2027-01-03T11:59:59.999Z"))).toBe(true)
    expect(isValid(invite, new Date("2027-01-03T12:00:00Z"))).toBe(false)
  })

  it("opens a group that takes people in", () => {
    expect(requireOpen({ expiresAt: LATER, group: RACHA }, NOW)).toBe(RACHA)
  })

  it("is unavailable to everyone once the group was closed (RN-238)", () => {
    const group = { ...RACHA, closedAt: NOW }

    expect(() => requireOpen({ expiresAt: LATER, group }, NOW)).toThrow(
      GroupUnavailableError
    )
  })

  it("says that it expired before anything about the group", () => {
    const group = { ...RACHA, suspendedAt: NOW }

    expect(() => requireOpen(null, NOW)).toThrow(InviteExpiredError)
    expect(() => requireOpen({ expiresAt: NOW, group }, NOW)).toThrow(
      InviteExpiredError
    )
    expect(() => requireOpen({ expiresAt: LATER, group }, NOW)).toThrow(
      GroupUnavailableError
    )
  })
})

describe("situationOf", () => {
  it.each([
    [null, { kind: "visitor" }],
    [["declined", false], { kind: "visitor" }],
    [["declined", true], { kind: "visitor" }],
    [["pending", false], { kind: "pending" }],
    [["active", true], { kind: "member" }],
    [["active", false], { kind: "member_without_player", memberId: "m" }],
  ] as const)("%j is %j", (row, situation) => {
    expect(
      situationOf(row && { memberId: "m", status: row[0], hasPlayer: row[1] })
    ).toEqual(situation)
  })
})

describe("byName", () => {
  it("sorts in Portuguese, with a fixed order for the same name", () => {
    const player = (id: string, name: string): ClaimablePlayer => ({
      id,
      name,
      nickname: null,
      position: "outfield",
      avatarKey: null,
    })
    const players = [
      player("2", "Zeca"),
      player("4", "Igor"),
      player("3", "Igor"),
      player("1", "Átila"),
    ]

    expect(byName(players).map(({ id }) => id)).toEqual(["1", "3", "4", "2"])
  })
})
