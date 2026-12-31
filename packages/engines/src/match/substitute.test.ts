import { describe, expect, it } from "vitest"
import { addLateGoal } from "./add-late-goal.ts"
import { applyMatchCommand } from "./apply-match-command.ts"
import { correctEvent } from "./correct-event.ts"
import type { Injure, Substitute } from "./substitute.ts"
import { PAUSE_1, clockWith, pause, second } from "./testing/clocks.ts"
import {
  SQUAD,
  goal,
  injury,
  refusedAs,
  stateOf,
  stateWith,
  stay,
  substitution,
} from "./testing/states.ts"
import type { MatchState } from "./types.ts"

const CHANGE: Substitute = {
  type: "substitution",
  clientEventId: "substitution-1",
  playedS: 60,
  seenPauses: [],
  outPlayerId: "bia",
  inPlayerId: "gil",
  reason: "fatigue",
  isTemporary: true,
  squad: SQUAD,
}
const INJURY: Injure = {
  type: "injury",
  clientEventId: "injury-1",
  playedS: 60,
  seenPauses: [],
  outPlayerId: "bia",
  squad: SQUAD,
}

const apply = (
  command: Partial<Substitute> = {},
  state: MatchState = stateWith(),
  now = 100
) => applyMatchCommand(state, { ...CHANGE, ...command }, second(now))
const injure = (command: Partial<Injure> = {}) =>
  applyMatchCommand(stateWith(), { ...INJURY, ...command }, second(100))

const staysOf = ({ stays }: MatchState, playerId: string) =>
  stays.filter((one) => one.playerId === playerId)

describe("substitution", () => {
  it("closes one stay, opens the other and records why", () => {
    const state = stateOf(apply())

    expect(staysOf(state, "bia")).toEqual([stay("bia", "A", { leftAtS: 60 })])
    expect(staysOf(state, "gil")).toEqual([
      stay("gil", "A", { enteredAtS: 60 }),
    ])
    expect(state.stays).toHaveLength(7)
    expect(state.events).toEqual([substitution({ reason: "fatigue" })])
    expect(state.undoableEventId).toBe("substitution-1")
  })

  it.each(["gil", "eva", "ivo"])("takes %s for good", (inPlayerId) => {
    const state = stateOf(apply({ inPlayerId, isTemporary: false }))
    expect(state.events).toMatchObject([
      { relatedPlayerId: inPlayerId, isTemporary: false },
    ])
  })

  it("changes nothing when it is repeated, also after it was undone", () => {
    const once = stateOf(apply())
    expect(stateOf(apply({}, once))).toBe(once)
    const undone = stateOf(
      applyMatchCommand(
        once,
        { type: "undo", targetId: "substitution-1" },
        second(100)
      )
    )
    expect(stateOf(apply({}, undone))).toBe(undone)
  })

  it.each([
    ["who is not on the field", { outPlayerId: "eva" }, "player_not_on_field"],
    ["the goalkeeper", { outPlayerId: "kai" }, "second_goalkeeper"],
    ["for a goalkeeper", { inPlayerId: "kim" }, "second_goalkeeper"],
    ["for who is on the field", { inPlayerId: "caio" }, "player_not_available"],
    ["for the same player", { inPlayerId: "bia" }, "player_not_available"],
    ["for who is injured", { inPlayerId: "leo" }, "player_not_available"],
    ["for who does not come", { inPlayerId: "mel" }, "player_not_available"],
    ["for a stranger", { inPlayerId: "zoe" }, "player_not_available"],
    ["in the future", { playedS: 200 }, "impossible_played_second"],
  ])("refuses to change %s", (_who, command, refusal) => {
    expect(apply(command)).toEqual(refusedAs(refusal))
  })

  it("refuses a goalkeeper in the line with one per team, and takes one without goalkeepers", () => {
    const using = (goalkeeperMode: "per_team" | "none") => {
      const squad = { ...SQUAD, goalkeeperMode }
      return apply({ inPlayerId: "kim", squad })
    }
    expect(using("per_team")).toEqual(refusedAs("second_goalkeeper"))
    const players = SQUAD.players.map((player) =>
      player.playerId === "kim"
        ? { ...player, status: "queued" as const }
        : player
    )
    const squad = { ...SQUAD, goalkeeperMode: "none", players } as const
    expect(apply({ inPlayerId: "kim", squad }).accepted).toBe(true)
  })

  it("refuses to bring back who left and still is of the team", () => {
    const changed = stateOf(apply())
    const back = {
      ...{ clientEventId: "another", outPlayerId: "ana", inPlayerId: "bia" },
    }
    expect(apply(back, changed)).toEqual(refusedAs("player_not_available"))
  })

  it("refuses to give for good the place that a guest does not have", () => {
    const changed = stateOf(apply())
    const next = {
      ...{ clientEventId: "another", outPlayerId: "gil", inPlayerId: "hugo" },
    }
    expect(apply({ ...next, isTemporary: false }, changed)).toEqual(
      refusedAs("guest_only_for_the_match")
    )
    expect(apply(next, changed).accepted).toBe(true)
  })

  it("is refused in a match that ended", () => {
    const clock = { ...clockWith([]), endedAt: second(90) }
    expect(apply({}, stateWith({ clock }))).toEqual(
      refusedAs("match_not_running")
    )
  })
})

describe("a pause that arrives after the change and takes back played time", () => {
  const paused = (resumedAt: number | null) => {
    const changed = stateOf(apply({ playedS: 100 }))
    const clock = clockWith([pause(PAUSE_1, 40, resumedAt)])
    return { ...changed, clock }
  }

  it("never makes somebody leave before entering", () => {
    const next = {
      ...{ clientEventId: "another", outPlayerId: "gil", inPlayerId: "hugo" },
      ...{ playedS: 40, seenPauses: [PAUSE_1] },
    }
    const state = stateOf(apply(next, paused(null)))
    expect(staysOf(state, "gil")).toEqual([
      stay("gil", "A", { enteredAtS: 100, leftAtS: 100 }),
    ])
    expect(staysOf(state, "hugo")).toEqual([
      stay("hugo", "A", { enteredAtS: 40 }),
    ])
  })

  it.each([
    ["while it lasts", null, 40],
    ["and goes on", 105, 45],
  ])("does not refuse the goal of who came in, %s", (_when, to, playedS) => {
    const scored = applyMatchCommand(
      paused(to),
      {
        ...{ type: "goal", clientEventId: "goal-1", playerId: "gil" },
        ...{ isPenalty: false, playedS, seenPauses: [PAUSE_1] },
      },
      second(112)
    )
    expect(stateOf(scored).events.at(-1)).toEqual(
      goal({ playerId: "gil", minuteS: playedS })
    )
  })

  describe("for who had left", () => {
    /** Bia left at 100, and the time stopped from 40 to 105. */
    const scores = (playerId: string, playedS: number) => ({
      ...{ type: "goal" as const, clientEventId: "goal-2", playerId, playedS },
      ...{ isPenalty: false, seenPauses: [PAUSE_1] },
    })

    it("refuses a new goal, or one that the admin adds", () => {
      const state = paused(105)
      const refusal = refusedAs("player_not_on_field")
      expect(applyMatchCommand(state, scores("bia", 45), second(112))).toEqual(
        refusal
      )
      const assisted = { ...scores("ana", 45), assistPlayerId: "bia" }
      expect(applyMatchCommand(state, assisted, second(112))).toEqual(refusal)
      const late = { ...scores("bia", 45), minuteS: 45, assistPlayerId: null }
      expect(addLateGoal(state, late, second(112))).toEqual(refusal)
    })

    it("keeps correcting the goals from before the pause arrived", () => {
      const recorded = goal({ playerId: "bia", minuteS: 95 })
      const state = { ...paused(105), events: [recorded] }
      const corrected = {
        ...{ type: "goal" as const, clientEventId: "goal-2" },
        ...{ playerId: "bia", isPenalty: true },
      }
      const correction = { eventId: recorded.clientEventId, corrected }
      const { events } = stateOf(correctEvent(state, correction, second(112)))
      expect(events.at(-1)).toMatchObject({ playerId: "bia", minuteS: 95 })
    })
  })

  it("lets the admin add a goal of who came in and was there at the end", () => {
    const state = paused(105)
    const ended = {
      ...state,
      clock: { ...state.clock, endedAt: second(112) },
      stays: state.stays.map((one) => ({
        ...one,
        leftAtS: one.leftAtS ?? Math.max(one.enteredAtS, 47),
      })),
    }
    const late = {
      ...{ type: "goal" as const, clientEventId: "goal-2", playerId: "gil" },
      ...{ minuteS: 45, isPenalty: false },
    }
    expect(addLateGoal(ended, late, second(200)).accepted).toBe(true)
  })

  it("can still be undone", () => {
    const undone = applyMatchCommand(
      paused(null),
      { type: "undo", targetId: "substitution-1" },
      second(110)
    )
    expect(stateOf(undone).stays).toEqual(stateWith().stays)
  })
})

describe("injury", () => {
  it("leaves the team one short when nobody comes in", () => {
    const state = stateOf(injure())
    expect(staysOf(state, "bia")).toEqual([stay("bia", "A", { leftAtS: 60 })])
    expect(state.stays).toHaveLength(6)
    expect(state.events).toEqual([injury()])
  })

  it("records who came in", () => {
    const state = stateOf(injure({ inPlayerId: "gil" }))
    expect(staysOf(state, "gil")).toEqual([
      stay("gil", "A", { enteredAtS: 60 }),
    ])
    expect(state.events).toEqual([injury({ relatedPlayerId: "gil" })])
  })

  it("empties the goal, which then has a change of its own", () => {
    expect(stateOf(injure({ outPlayerId: "kai" })).stays).toContainEqual(
      stay("kai", "A", { role: "goalkeeper", leftAtS: 60 })
    )
    expect(injure({ outPlayerId: "kai", inPlayerId: "gil" })).toEqual(
      refusedAs("second_goalkeeper")
    )
  })
})
