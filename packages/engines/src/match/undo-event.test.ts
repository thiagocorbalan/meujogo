import { describe, expect, it } from "vitest"
import { applyMatchCommand, type MatchCommand } from "./apply-match-command.ts"
import { scoreOf } from "./score-of.ts"
import { clockWith, second } from "./testing/clocks.ts"
import {
  goal,
  ownGoal,
  refusedAs,
  stateOf,
  stateWith,
} from "./testing/states.ts"
import type { MatchState } from "./types.ts"

const GOAL = {
  type: "goal",
  clientEventId: "goal-1",
  playedS: 60,
  seenPauses: [],
  playerId: "ana",
  isPenalty: false,
  assistPlayerId: "bia",
} as const
const OWN_GOAL = {
  type: "own_goal",
  clientEventId: "own-goal-1",
  playedS: 60,
  seenPauses: [],
  playerId: "ana",
} as const
const UNDO = { type: "undo", targetId: "goal-1" } as const

const apply = (state: MatchState, command: MatchCommand) =>
  applyMatchCommand(state, command, second(100))
const after = (state: MatchState, ...commands: MatchCommand[]) =>
  commands.reduce((last, command) => stateOf(apply(last, command)), state)

describe("the event that can be undone", () => {
  it("is the last one to be recorded, and not one that is repeated", () => {
    const recorded = after(stateWith(), GOAL)
    expect(recorded.undoableEventId).toBe("goal-1")
    const both = after(recorded, OWN_GOAL, GOAL)
    expect(both.undoableEventId).toBe("own-goal-1")
  })

  it("stays the same with an assist or a pause", () => {
    const state = after(
      stateWith(),
      { ...GOAL, assistPlayerId: undefined },
      { type: "assist", goalEventId: "goal-1", assistPlayerId: "bia" },
      { type: "pause", clientEventId: "pause-1", playedS: 100 }
    )
    expect(state.undoableEventId).toBe("goal-1")
  })
})

describe("undoing", () => {
  it("voids the event with its assist, and gives the score back", () => {
    const before = after(
      stateWith({ events: [ownGoal({ clientEventId: "earlier" })] }),
      GOAL
    )
    expect(scoreOf(before.events, before.teams)).toEqual({ a: 1, b: 1 })

    const undone = after(before, UNDO)

    expect(undone.events).toEqual([
      ownGoal({ clientEventId: "earlier" }),
      goal({ relatedPlayerId: "bia", isVoided: true }),
    ])
    expect(scoreOf(undone.events, undone.teams)).toEqual({ a: 0, b: 1 })
  })

  it("leaves nothing else to undo until another event is recorded", () => {
    const undone = after(stateWith(), OWN_GOAL, GOAL, UNDO)
    expect(undone.undoableEventId).toBeNull()
    expect(apply(undone, { ...UNDO, targetId: "own-goal-1" })).toEqual(
      refusedAs("not_last_event")
    )
    expect(
      after(undone, { ...GOAL, clientEventId: "goal-2" }).undoableEventId
    ).toBe("goal-2")
  })

  it("changes nothing when it is repeated, also after another event", () => {
    const undone = after(stateWith(), GOAL, UNDO)
    expect(after(undone, UNDO)).toBe(undone)
    const another = after(undone, OWN_GOAL)
    expect(after(another, UNDO)).toBe(another)
  })

  it("changes nothing when the match does not have the event any more", () => {
    const state = stateWith({ events: [ownGoal()] })
    expect(after(state, UNDO)).toBe(state)
  })

  it("is not brought back by the event that arrives again", () => {
    const undone = after(stateWith(), GOAL, UNDO)
    expect(after(undone, GOAL)).toBe(undone)
  })

  it.each([
    ["an older event", "own-goal-1"],
    ["any event of somebody without one", null],
  ])("is refused for %s", (_what, undoableEventId) => {
    const state = stateWith({ events: [goal(), ownGoal()], undoableEventId })
    expect(apply(state, UNDO)).toEqual(refusedAs("not_last_event"))
  })

  it("is refused in a match that ended", () => {
    const state = stateWith({
      events: [goal()],
      undoableEventId: "goal-1",
      clock: { ...clockWith([]), endedAt: second(90) },
    })
    expect(apply(state, UNDO)).toEqual(refusedAs("not_last_event"))
  })
})
