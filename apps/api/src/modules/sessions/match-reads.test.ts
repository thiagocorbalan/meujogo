import { playedSeconds } from "@meujogo/engines"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { ReadSnapshot } from "../../kernel/read-snapshot.js"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { DescribeSession } from "./application/describe-session.js"
import { GetMatch } from "./application/get-match.js"
import { toClock } from "./application/match-clock.js"

const session = { groupId: "racha", sessionId: TONIGHT }
const END = new Date(NOON.getTime() + 600_000)
const now = () => END
/** Lets a write in between two reads. */
const unisolated: ReadSnapshot = { inSnapshot: (work) => work() }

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
      await store.endMatch(ref, {
        status: "finished",
        endedAt: END,
        endedBy: "mila",
      })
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
    [4, "finished", 1],
    [5, "in_progress", 1],
    [6, "in_progress", 0],
  ])(
    "never shows an ended match without its last goal (%i)",
    async (moment, status, goals) => {
      const { ref, store, countReads, readStatus } = await endingAt(moment)

      const match = await new GetMatch(
        unisolated,
        store,
        store,
        store,
        store,
        store,
        now
      ).execute(ref, "mila")

      expect(countReads()).toBe(7)
      await expect(readStatus()).resolves.toBe("finished")
      expect(match.status).toBe(status)
      expect(match.score).toEqual({ a: goals, b: 0 })
      expect(match.events).toHaveLength(goals)
      expect(match.teams.a.players).toHaveLength(1)
    }
  )

  it("tells the hour from before its first read, so that a read that missed the goal is older than the answer of the goal", async () => {
    const { ref, store, countReads } = await endingAt(6)
    const hourOfRead = () => new Date(NOON.getTime() + countReads() * 1000)

    const match = await new GetMatch(
      unisolated,
      store,
      store,
      store,
      store,
      store,
      hourOfRead
    ).execute(ref, "mila")

    expect(match.events).toEqual([])
    expect(match.serverNow).toEqual(NOON)
  })

  it.each([
    ["ends", 3, 300],
    ["starts", 0, 0],
  ])(
    "keeps the clock right when the match %s after that hour",
    async (_what, moment, playedS) => {
      const { ref, store } = await endingAt(moment)
      const before = new Date(NOON.getTime() + (playedS || -1) * 1000)

      const match = await new GetMatch(
        unisolated,
        store,
        store,
        store,
        store,
        store,
        () => before
      ).execute(ref, "mila")

      expect(match.status).toBe("finished")
      expect(playedSeconds(toClock(match), before.getTime())).toBe(playedS)
      expect(playedSeconds(toClock(match), END.getTime() + 5000)).toBe(600)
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
