import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { RunningMatch, eventIdOf } from "../../testing/running-match.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
} from "../../testing/sessions-night.js"

let night: SessionsNight
let store: InMemoryAttendance

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

interface Write {
  readonly method: string
  readonly path: string
  readonly body?: object
  readonly changes: readonly string[]
  readonly matchId?: string
}

/** Fails, then works, then is repeated: only the second one is told. */
async function expectToldOnce(
  failOn: InMemoryAttendance["failOn"],
  { method, path, body, changes, matchId }: Write
) {
  const send = async () => (await night.send("ana", method, path, body)).status
  store.published = []

  store.failOn = failOn
  expect(await send()).toBe(500)
  expect(store.published).toEqual([])

  store.failOn = null
  expect(await send()).toBe(200)
  const told = {
    ...{ groupId: "racha", sessionId: TONIGHT, changes },
    ...(matchId && { matchId }),
  }
  expect(store.published).toEqual([told])

  expect(await send()).toBe(200)
  expect(store.published).toEqual([told])
}

/** Who is told of an injury is told of every open game, after the commit. */
const gamesRead = () => new Promise((resolve) => setImmediate(resolve))

describe("who leaves and who comes in", () => {
  const exchanging = async (change: object) => {
    const match = await RunningMatch.start(night)
    return {
      method: "POST",
      path: `/matches/${match.id}/substitutions`,
      body: {
        ...{ clientEventId: eventIdOf(1), playedS: 0, seenPauses: [] },
        ...{ outPlayerId: match.player(0), inPlayerId: night.queue()[0] },
        ...{ reason: "none", type: "permanent", ...change },
      },
      matchId: match.id,
    }
  }

  it("for the match, tells only the match", async () => {
    const write = await exchanging({ type: "temporary" })
    await expectToldOnce("saveParticipations", { ...write, changes: ["match"] })
  })

  it("for good, tells also the queue and the teams, and so does the undoing", async () => {
    const changes = ["match", "attendance", "teams"]
    const write = await exchanging({})
    await expectToldOnce("joinTeam", { ...write, changes })
    const { matchId } = write
    await expectToldOnce("saveParticipations", {
      ...{ method: "DELETE", changes, matchId },
      path: `/matches/${matchId}/events/last?clientEventId=${eventIdOf(1)}`,
    })
  })

  it("hurt, tells every open game once, and so does the undoing", async () => {
    night.schedule(ANOTHER_SESSION)
    const { path, body, matchId } = await exchanging({ reason: "injury" })
    const undo = `/matches/${matchId}/events/last?clientEventId=${eventIdOf(1)}`
    for (const send of [
      () => night.send("ana", "POST", path, body),
      () => night.send("ana", "DELETE", undo),
    ]) {
      store.published = []
      store.failOn = "saveStatus"
      expect((await send()).status).toBe(500)
      await gamesRead()
      expect(store.published).toEqual([])

      store.failOn = null
      expect((await send()).status).toBe(200)
      await gamesRead()
      const told = store.published.map(({ sessionId }) => sessionId)
      expect(told.toSorted()).toEqual([TONIGHT, ANOTHER_SESSION])

      expect((await send()).status).toBe(200)
      await gamesRead()
      expect(store.published).toHaveLength(2)
    }
  })

  it("between two matches, tells the teams and the queue, unless it is refused", async () => {
    const { teamIds, queued } = night.drawTeams()
    await night.play(teamIds, teamIds[0])
    const [outPlayerId] = night.membersOf(String(teamIds[0]))
    const send = async () => {
      store.published = []
      const { status } = await night.send("ana", "POST", "/substitutions", {
        ...{ outPlayerId, inPlayerId: queued, teamId: teamIds[0] },
        reason: "none",
      })
      return [status, store.published.map(({ changes }) => changes)]
    }

    store.failOn = "joinTeam"
    await expect(send()).resolves.toEqual([500, []])
    store.failOn = null
    await expect(send()).resolves.toEqual([200, [["attendance", "teams"]]])
    await expect(send()).resolves.toEqual([409, []])
  })

  it("in the goal, tells the match, and between two of them also the teams", async () => {
    const { matchId } = await exchanging({})
    const [first, second] = night.store.tables.players
      .filter(({ position }) => position === "goalkeeper")
      .map(({ id }) => id)
    const [waiting] = night.membersOf(String(store.tables.teams[2]?.id))
    const spare = night.register("Spare", { position: "goalkeeper" })
    night.answered(spare, "confirmed")
    const change = {
      ...{ method: "POST", path: "/goalkeeper-changes", matchId },
      body: {
        ...{ clientEventId: eventIdOf(1), slot: { side: "a" } },
        ...{ outPlayerId: first, inPlayerId: waiting },
        match: { id: matchId, playedS: 0, seenPauses: [] },
      },
    }
    await expectToldOnce("saveParticipations", {
      ...change,
      changes: ["match"],
    })

    const { teamAId = "", teamBId = "" } = store.tables.matches[0] ?? {}
    night.score(matchId, teamAId)
    await night.send("ana", "POST", `/matches/${matchId}/finish`)
    await expectToldOnce("saveSetup", {
      ...change,
      body: {
        ...{ clientEventId: eventIdOf(2), slot: { side: "b" } },
        ...{ outPlayerId: second, inPlayerId: spare },
        nextMatch: { teamAId, teamBId },
      },
      changes: ["teams", "match"],
    })
  })
})

describe("what is chosen between two matches", () => {
  it.each(["advance", "cancel"] as const)(
    "tells the tiebreak (%s) with the match, and without who ended it",
    async (action) => {
      const { teamIds } = night.drawTeams()
      const matchId = await night.play(teamIds)
      await expectToldOnce(
        action === "advance" ? "settleMatch" : "reopenMatch",
        {
          method: "POST",
          path: `/matches/${matchId}/tiebreak`,
          body: {
            ...{ action, teamId: teamIds[0] },
            endedAt: NOON.toISOString(),
          },
          changes: ["session", "match"],
          matchId,
        }
      )
    }
  )

  it("tells the team that receives the queue", async () => {
    const { teamIds } = night.drawTeams({}, 2)
    const matchId = await night.play(teamIds)
    await expectToldOnce("saveQueueTeam", {
      method: "PUT",
      path: `/matches/${matchId}/queue-team`,
      body: { teamId: teamIds[0], currentTeamId: null },
      changes: ["session"],
    })
  })

  it("tells the rotation", async () => {
    const { teamIds } = night.drawTeams({}, 2)
    const matchId = await night.play(teamIds, teamIds[0])
    const leaving = night.membersOf(String(teamIds[1])).slice(0, 1)
    await expectToldOnce("saveMoves", {
      method: "POST",
      path: `/matches/${matchId}/rotation`,
      body: { leavingPlayerIds: leaving, enteringPlayerIds: night.queue() },
      changes: ["attendance", "teams"],
    })
  })

  it("tells the new team", async () => {
    const { teamIds } = night.drawTeams({}, 2)
    await night.play(teamIds, teamIds[0])
    night.enqueue(["Two", "Three"])
    await expectToldOnce("joinTeam", {
      method: "POST",
      path: "/teams",
      body: {
        vest: { name: "Azul", hex: "#2F6FD6" },
        position: 3,
        enteringPlayerIds: night.queue(),
      },
      changes: ["attendance", "teams"],
    })
  })
})

describe("closing the session", () => {
  it("tells that the session changed", async () => {
    const { teamIds } = night.drawTeams()
    await night.play(teamIds, teamIds[0])

    const preview = await night.send("ana", "GET", "/closing-preview")
    const { standings } = preview.body

    await expectToldOnce("closeSession", {
      ...{ method: "POST", path: "/close", body: { standings } },
      changes: ["session"],
    })
  })
})
