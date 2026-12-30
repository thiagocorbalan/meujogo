import { afterEach, beforeEach, expect, it } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { BetweenMatchesReader } from "./application/between-matches.js"
import { GetNextMatch } from "./application/get-next-match.js"

let night: SessionsNight

beforeEach(async () => {
  night = await SessionsNight.open()
})
afterEach(() => night.close())

/** Notes the name of each method when it is called. */
function noting(store: InMemoryAttendance, steps: string[]) {
  return new Proxy(store, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name)
      if (typeof value !== "function") return value
      return (...args: unknown[]) => {
        steps.push(String(name))
        return Reflect.apply(value, target, args) as unknown
      }
    },
  })
}

it("reads everything in one snapshot, and the clock before it", async () => {
  const { teamIds } = night.drawTeams({}, 2)
  await night.play(teamIds, teamIds[0])
  night.enqueue(["Two", "Three"])
  const steps: string[] = []
  const store = noting(night.store, steps)
  const useCase = new GetNextMatch(
    {
      inSnapshot: async (work) => {
        steps.push("snapshot")
        const result = await work()
        steps.push("over")
        return result
      },
    },
    store,
    new BetweenMatchesReader(store, store, store, store),
    store,
    store,
    () => {
      steps.push("now")
      return NOON
    }
  )

  const view = await useCase.execute({
    ...{ groupId: "racha", sessionId: TONIGHT, role: "moderator" },
  })

  expect(view).toMatchObject({ step: "leaving", newTeam: { position: 3 } })
  expect(steps.slice(0, 3)).toEqual(["now", "snapshot", "find"])
  expect(steps.slice(3, -1).toSorted()).toEqual([
    "listMatches",
    "listMoves",
    "listScoringEvents",
    "read",
    "readSetup",
    "readVestSet",
  ])
  expect(steps.at(-1)).toBe("over")
})
