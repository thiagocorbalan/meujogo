import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const CHANGE = eventIdOf(1)
const REFUSED = { status: 409, body: { code: "invalid_transition" } }

let night: SessionsNight
let match: RunningMatch
let guest: string
let other: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  guest = String(night.queue()[0])
  ;[other = ""] = night.enqueue(["Other"], { userId: "rui" })
  vi.setSystemTime(at(60))
  const temporary = { type: "temporary" }
  await match.substitute(match.player(0, 0), guest, CHANGE, temporary)
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const answer = (playerId: string, status: string) =>
  night.send("mila", "PUT", `/attendance/${playerId}`, { status })

describe("who is on the field without a team", () => {
  it.each(["declined", "injured"])(
    "is not taken out by the attendance (%s), until the match ends",
    async (status) => {
      const before = structuredClone(night.store.tables)
      await expect(answer(guest, status)).resolves.toMatchObject(REFUSED)
      expect(night.store.tables).toEqual(before)

      expect((await match.finish()).body.status).toBe("awaiting_tiebreak")
      await expect(answer(guest, status)).resolves.toMatchObject(REFUSED)

      await match.send("mila", "POST", "/tiebreak", {
        ...{ action: "advance", teamId: match.teamIds[0] },
        endedAt: at(60).toISOString(),
      })
      expect((await answer(guest, status)).status).toBe(200)
    }
  )

  it("is not offered what would be refused", async () => {
    const { players } = night.store.tables
    night.store.tables.players = players.map((player) => ({
      ...player,
      userId: { [guest]: "mila", [other]: "ana" }[player.id] ?? null,
    }))
    const offeredTo = async (account: string) =>
      (await night.send(account, "GET", "/attendance")).body.me.answers
    expect(await offeredTo("ana")).toEqual(
      expect.arrayContaining(["not_going", "injured"])
    )
    expect(await offeredTo("mila")).not.toEqual(
      expect.arrayContaining(["not_going"])
    )
    expect(await offeredTo("mila")).not.toContain("injured")
  })

  it("also the goalkeeper", async () => {
    const [keeper = ""] = match.keepers
    await expect(answer(keeper, "declined")).resolves.toMatchObject(REFUSED)
  })

  it("does not stop who only waits in the queue", async () => {
    expect((await answer(other, "injured")).status).toBe(200)
  })

  it("keeps the turn: may still get a team, and goes on playing", async () => {
    const [, second = ""] = night.membersOf(String(match.teamIds[2]))
    await answer(second, "queued")
    const { members } = night.store.tables
    night.store.tables.members = members.filter(
      ({ playerId }) => playerId !== second
    )
    const teamId = match.teamIds[2]
    const { status } = await night.send("mila", "POST", "/queue/promote", {
      ...{ playerId: guest, teamId },
    })
    expect(status).toBe(200)
    expect(match.onField(0)).toContain(guest)
    expect(night.membersOf(String(teamId))).toContain(guest)
  })
})
