import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"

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
  readonly body: object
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
