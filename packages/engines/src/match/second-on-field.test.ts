import { describe, expect, it } from "vitest"
import { addLateGoal } from "./add-late-goal.ts"
import { completeAssist } from "./assist.ts"
import { correctEvent } from "./correct-event.ts"
import { stayOnClock, withExitsOnClock } from "./second-on-field.ts"
import { PAUSE_1, clockWith, pause, second } from "./testing/clocks.ts"
import { goal, pausedUntil, stateWith, stay } from "./testing/states.ts"

const PEOPLE = ["ana", "bia", "davi", "caio"]

/** Davi came in for Ana at 119, and then a pause arrived that had started at 30. */
const paused = (resumedAt: number | null = null) =>
  stateWith({
    clock: clockWith([pause(PAUSE_1, 30, resumedAt)]),
    stays: [
      stay("ana", "A", { leftAtS: 119 }),
      stay("bia", "A"),
      stay("davi", "A", { enteredAtS: 119 }),
      stay("caio", "B"),
    ],
    events: [goal({ playerId: "bia", minuteS: 30 })],
  })

describe("stayOnClock", () => {
  const at = second(125)
  const there = (state = paused(), minuteS: number | null = 30, now = at) =>
    PEOPLE.filter((id) => stayOnClock(state, id, minuteS, now))

  it("finds who came in beyond the time that is left", () => {
    expect(there()).toEqual(PEOPLE)
    expect(stayOnClock(paused(), "davi", 30, at)).toMatchObject({
      ...{ playerId: "davi", teamId: "A" },
    })
  })

  it("leaves out of a new event who had left by then", () => {
    expect(there(withExitsOnClock(paused(120), at), 33)).toEqual([
      ...["bia", "davi", "caio"],
    ])
  })

  it("goes by the minute alone when no pause took time back", () => {
    const state = { ...paused(), clock: clockWith([]) }
    expect(there(state, 30, second(200))).toEqual(["ana", "bia", "caio"])
    expect(there(state, 150, second(200))).toEqual(["bia", "davi", "caio"])
  })

  it("finds who scored in a second that the pause took back", () => {
    expect(there(paused(), 119)).toEqual(PEOPLE)
  })

  it("finds everybody who played when nobody knows the minute", () => {
    expect(there(paused(), null)).toEqual(PEOPLE)
  })

  describe("says the same as the commands", () => {
    const author = (playerId: string) => ({
      ...{ type: "goal" as const, clientEventId: "new", playerId },
      isPenalty: false,
    })

    it.each([null, 120])("with the pause until %s", (resumedAt) => {
      const state =
        resumedAt === null ? paused() : pausedUntil(paused(), resumedAt)
      const corrects = (id: string) =>
        correctEvent(state, { eventId: "goal-1", corrected: author(id) })
      const completes = (assistPlayerId: string) =>
        completeAssist(state, { goalEventId: "goal-1", assistPlayerId })
      const adds = (id: string) =>
        addLateGoal(state, { ...author(id), minuteS: 30 }, at)

      const recorded = there(state)
      expect(PEOPLE.filter((id) => corrects(id).accepted)).toEqual(recorded)
      expect(PEOPLE.filter((id) => completes(id).accepted)).toEqual(
        recorded.filter((id) => id === "ana" || id === "davi")
      )
      expect(PEOPLE.filter((id) => adds(id).accepted)).toEqual(
        there(withExitsOnClock(state, at))
      )
    })
  })
})
