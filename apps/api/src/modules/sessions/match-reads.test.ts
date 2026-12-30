import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { DescribeSession } from "./application/describe-session.js"
import { GetMatch } from "./application/get-match.js"

const session = { groupId: "racha", sessionId: TONIGHT }
const END = new Date(NOON.getTime() + 600_000)
const now = () => END

let night: SessionsNight

beforeEach(async () => {
  night = await SessionsNight.open()
})
afterEach(() => night.close())

/** A running match, whose last goal and end come just before the read number `moment`. */
async function endingAt(moment: number) {
  const { store } = night
  const { teamIds } = night.drawTeams({}, 2)
  const [teamAId = "", teamBId = ""] = teamIds
  const playerId = String(store.tables.members[0]?.playerId)
  const matchId = await store.run(async () => {
    await store.lock(session)
    await store.startSession(session)
    return store.startMatch(session, {
      ...{ teamAId, teamBId, number: 1, startedAt: NOON },
      participants: [{ playerId, teamId: teamAId, role: "outfield" }],
    })
  })
  const ref = { ...session, matchId }
  const end = () =>
    store.run(async () => {
      await store.lock(session)
      const event = {
        ...({ type: "goal", clientEventId: "goal", minuteS: 599 } as const),
        ...{ teamId: teamAId, playerId, relatedPlayerId: null },
        ...{ isPenalty: false, isVoided: false },
      }
      await store.recordEvent(ref, event, {
        recordedBy: "mila",
        recordedAt: END,
      })
      await store.endMatch(ref, { status: "finished", endedAt: END })
      await store.closeParticipations(ref, 600)
    })

  let reads = 0
  const watched = new Proxy(store, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name)
      if (typeof value !== "function") return value
      return async (...args: unknown[]) => {
        if (reads++ === moment) await end()
        return value.apply(target, args)
      }
    },
  })
  return {
    ref,
    store: watched,
    found: await store.find(session),
    countReads: () => reads,
    readStatus: async () => (await store.findMatch(ref))?.status,
  }
}

describe("reading while the match ends", () => {
  it.each([
    [0, "finished", 1],
    [1, "finished", 1],
    [2, "finished", 1],
    [3, "finished", 1],
    [4, "in_progress", 1],
    [5, "in_progress", 0],
  ])(
    "never shows an ended match without its last goal (%i)",
    async (moment, status, goals) => {
      const { ref, store, countReads, readStatus } = await endingAt(moment)

      const match = await new GetMatch(store, store, store, store, now).execute(
        ref
      )

      expect(countReads()).toBe(6)
      await expect(readStatus()).resolves.toBe("finished")
      expect(match.status).toBe(status)
      expect(match.score).toEqual({ a: goals, b: 0 })
      expect(match.events).toHaveLength(goals)
      expect(match.teams.a.players).toHaveLength(1)
    }
  )

  it.each([
    [0, "finished", 1],
    [1, "finished", 1],
    [2, "in_progress", 1],
  ])(
    "never lists an ended match without its last goal (%i)",
    async (moment, status, goals) => {
      const { store, found, countReads, readStatus } = await endingAt(moment)
      if (!found) throw new Error("No session")

      const { matches } = await new DescribeSession(
        store,
        store,
        store,
        store,
        store,
        now
      ).execute("racha", found)

      expect(countReads()).toBe(3)
      await expect(readStatus()).resolves.toBe("finished")
      expect(matches).toMatchObject([{ status, score: { a: goals, b: 0 } }])
    }
  )
})
