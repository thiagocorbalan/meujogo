import { describe, expect, it } from "vitest"
import { applyMatchCommand, type MatchCommand } from "./apply-match-command.ts"
import { withinPlayedTime } from "./late-pause.ts"
import { scoreOf } from "./score-of.ts"
import {
  PAUSE_1,
  PAUSE_2,
  PAUSE_3,
  clockWith,
  pause,
  second,
} from "./testing/clocks.ts"
import { EXAMPLE_MATCH } from "./testing/example-match.ts"
import {
  goal,
  missedPenalty,
  ownGoal,
  refusedAs,
  stateOf,
  stateWith,
  stay,
} from "./testing/states.ts"
import type { MatchClock, MatchState } from "./types.ts"

const GOAL = {
  type: "goal",
  clientEventId: "goal-1",
  playedS: 60,
  seenPauses: [],
  playerId: "ana",
  isPenalty: false,
} as const
const OWN_GOAL = {
  type: "own_goal",
  clientEventId: "own-goal-1",
  playedS: 60,
  seenPauses: [],
  playerId: "ana",
} as const
const PENALTY = {
  type: "missed_penalty",
  clientEventId: "penalty-1",
  playedS: 60,
  seenPauses: [],
  playerId: "ana",
  result: "saved",
} as const
const ASSIST = {
  type: "assist",
  goalEventId: "goal-1",
  assistPlayerId: "bia",
} as const

const apply = (state: MatchState, command: MatchCommand, elapsed = 60) =>
  applyMatchCommand(state, command, second(elapsed))
const eventsAfter = (state: MatchState, command: MatchCommand, elapsed = 60) =>
  stateOf(apply(state, command, elapsed)).events

/** As somebody reads them, with the time stopped by an open pause. */
const shownAfter = (state: MatchState, command: MatchCommand, elapsed = 60) =>
  withinPlayedTime(stateOf(apply(state, command, elapsed))).events

const ended = (at: number) => ({ ...clockWith([]), endedAt: second(at) })

describe("recording an event", () => {
  it("adds a goal for the team of who scored, after what was there", () => {
    const state = stateWith({ events: [ownGoal()] })
    expect(eventsAfter(state, GOAL)).toEqual([ownGoal(), goal()])
    expect(state.events).toHaveLength(1)
  })

  it("adds an own goal to the team of who did it", () => {
    expect(eventsAfter(stateWith(), OWN_GOAL)).toEqual([ownGoal()])
  })

  it("adds a penalty that was scored, without an assist", () => {
    expect(eventsAfter(stateWith(), { ...GOAL, isPenalty: true })).toEqual([
      goal({ isPenalty: true }),
    ])
  })

  it.each([GOAL, OWN_GOAL, PENALTY])(
    "changes nothing when a $type is repeated, whatever it says now",
    (command) => {
      const recorded = stateOf(apply(stateWith(), command))
      const again = {
        ...command,
        playerId: "nobody",
        playedS: 9_999,
        seenPauses: [PAUSE_1],
      }
      const over = { ...recorded, clock: ended(100) }
      const voided = {
        ...recorded,
        events: recorded.events.map((event) => ({ ...event, isVoided: true })),
      }
      for (const state of [recorded, over, voided]) {
        expect(stateOf(apply(state, again))).toBe(state)
      }
    }
  )

  it.each([GOAL, OWN_GOAL, PENALTY])(
    "refuses a $type in a match that ended",
    (command) => {
      const state = stateWith({ clock: ended(100) })
      expect(apply(state, command, 200)).toEqual(refusedAs("match_not_running"))
    }
  )

  it.each([-1, 1.5, 66, Number.NaN])("refuses %s as the second", (playedS) => {
    for (const command of [GOAL, OWN_GOAL, PENALTY]) {
      expect(apply(stateWith(), { ...command, playedS })).toEqual(
        refusedAs("impossible_played_second")
      )
    }
  })

  it("keeps the second of the server when the device is ahead of it", () => {
    const [recorded] = eventsAfter(stateWith(), { ...GOAL, playedS: 65 })
    expect(recorded?.minuteS).toBe(60)
  })

  it("keeps the second of the device when the event comes late", () => {
    const [recorded] = eventsAfter(stateWith(), GOAL, 900)
    expect(recorded?.minuteS).toBe(60)
  })

  it("accepts an event while the match is paused, in the second it stopped", () => {
    const state = stateWith({ clock: clockWith([pause(PAUSE_1, 60, null)]) })
    expect(eventsAfter(state, GOAL, 300)).toEqual([goal()])
  })
})

describe("the second of an event, from a device that missed a pause", () => {
  const STOPPED = clockWith([pause(PAUSE_1, 60, null)])
  const RESUMED = clockWith([pause(PAUSE_1, 60, 660)])
  const TWICE = clockWith([pause(PAUSE_1, 60, 100), pause(PAUSE_2, 160, 360)])

  const secondOf = (
    clock: MatchClock,
    playedS: number,
    seenPauses: readonly string[],
    elapsed: number
  ) => {
    const command = { ...GOAL, playedS, seenPauses }
    return shownAfter(stateWith({ clock }), command, elapsed)[0]?.minuteS
  }

  it.each([GOAL, OWN_GOAL, PENALTY])(
    "is where the time stopped, for a $type 10 minutes into the pause",
    (command) => {
      const state = stateWith({ clock: STOPPED })
      const late = { ...command, playedS: 660 }
      expect(shownAfter(state, late, 660)).toMatchObject([
        { type: command.type, minuteS: 60 },
      ])
    }
  )

  it("is where the time stopped, also when the event comes after the resume", () => {
    expect(secondOf(RESUMED, 300, [], 900)).toBe(60)
  })

  it("is the time really played, for an event after the resume", () => {
    expect(secondOf(RESUMED, 700, [], 700)).toBe(100)
    expect(secondOf(RESUMED, 700, [], 2_000)).toBe(100)
  })

  it("leaves out only the pauses that the device did not know", () => {
    expect(secondOf(TWICE, 200, [PAUSE_1], 1_000)).toBe(120)
    expect(secondOf(TWICE, 340, [PAUSE_1], 1_000)).toBe(140)
    expect(secondOf(TWICE, 200, [PAUSE_2], 1_000)).toBe(160)
    expect(secondOf(TWICE, 200, [], 1_000)).toBe(120)
    expect(secondOf(TWICE, 140, [PAUSE_1, PAUSE_2], 1_000)).toBe(140)
  })

  it("stays where the device saw it stop, when it knew of the pause and not of the resume", () => {
    expect(secondOf(RESUMED, 60, [PAUSE_1], 800)).toBe(60)
  })

  it("ignores a pause that the match does not have, and one said twice", () => {
    expect(secondOf(STOPPED, 62, [PAUSE_2], 300)).toBe(60)
    expect(secondOf(RESUMED, 62, [PAUSE_2], 900)).toBe(60)
    expect(secondOf(TWICE, 200, [PAUSE_1, PAUSE_1, PAUSE_3], 1_000)).toBe(120)
  })

  it("never comes after the played time, for a device up to 5 seconds ahead", () => {
    expect(secondOf(STOPPED, 65, [PAUSE_1], 300)).toBe(60)
    expect(secondOf(STOPPED, 305, [], 300)).toBe(60)
    expect(secondOf(RESUMED, 705, [], 700)).toBe(100)
  })

  it("holds when the pauses do not start and end in whole seconds", () => {
    const clock = clockWith([pause(PAUSE_1, 60.4, 100.7)])
    expect(secondOf(clock, 60, [], 200)).toBe(60)
    expect(secondOf(clock, 80, [], 200)).toBe(60)
    expect(secondOf(clock, 101, [], 200)).toBe(60)
    expect(secondOf(clock, 102, [], 200)).toBe(61)
    for (let playedS = 0; playedS <= 159; playedS += 1) {
      expect(secondOf(clock, playedS, [PAUSE_1], 200)).toBe(playedS)
    }
  })

  it("refuses a second that the device cannot have seen", () => {
    for (const [clock, playedS, seenPauses, elapsed] of [
      [STOPPED, 66, [PAUSE_1], 300],
      [STOPPED, 306, [], 300],
      [STOPPED, 306, [PAUSE_2], 300],
      [RESUMED, 106, [PAUSE_1], 700],
      [RESUMED, 706, [], 700],
      [STOPPED, -1, [], 300],
      [STOPPED, 1.5, [], 300],
    ] as const) {
      const command = { ...GOAL, playedS, seenPauses }
      expect(apply(stateWith({ clock }), command, elapsed)).toEqual(
        refusedAs("impossible_played_second")
      )
    }
  })

  it("refuses the event when the match ended, whatever pauses it knew", () => {
    const state = stateWith({ clock: { ...RESUMED, endedAt: second(700) } })
    for (const seenPauses of [[], [PAUSE_1]]) {
      expect(apply(state, { ...GOAL, seenPauses }, 800)).toEqual(
        refusedAs("match_not_running")
      )
    }
  })

  it("is the one in which the players and the goalkeeper have to be there", () => {
    const state = stateWith({
      clock: RESUMED,
      stays: [
        stay("ana", "A", { leftAtS: 60 }),
        stay("bia", "A", { leftAtS: 60 }),
        stay("late", "A", { enteredAtS: 61 }),
        stay("keo", "B", { role: "goalkeeper", leftAtS: 60 }),
      ],
    })
    const late = { ...GOAL, playedS: 300 }
    expect(eventsAfter(state, { ...late, assistPlayerId: "bia" }, 700)).toEqual(
      [goal({ relatedPlayerId: "bia" })]
    )
    expect(eventsAfter(state, { ...PENALTY, playedS: 300 }, 700)).toEqual([
      missedPenalty({ result: "saved", relatedPlayerId: "keo" }),
    ])
    for (const wrong of [{ playerId: "late" }, { assistPlayerId: "late" }]) {
      expect(apply(state, { ...late, ...wrong }, 700)).toEqual(
        refusedAs("player_not_on_field")
      )
    }
  })
})

describe("who is on the field", () => {
  const stays = [
    stay("bia", "A", { enteredAtS: 100 }),
    stay("ana", "A", { leftAtS: 100 }),
  ]

  it.each([
    ["ana", 0],
    ["ana", 100],
    ["bia", 100],
    ["bia", 101],
  ])("%s is there at %i", (playerId, playedS) => {
    const command = { ...GOAL, playerId, playedS }
    expect(eventsAfter(stateWith({ stays }), command, 200)).toHaveLength(1)
  })

  it.each([
    ["ana", 101],
    ["bia", 99],
    ["nobody", 50],
  ])("%s is not there at %i", (playerId, playedS) => {
    for (const command of [GOAL, OWN_GOAL, PENALTY]) {
      expect(
        apply(stateWith({ stays }), { ...command, playerId, playedS }, 200)
      ).toEqual(refusedAs("player_not_on_field"))
    }
  })

  it("counts for the team of the stay that started last, in any order", () => {
    const changed = [
      stay("ana", "B", { enteredAtS: 100 }),
      stay("ana", "A", { leftAtS: 100 }),
    ]
    for (const both of [changed, changed.toReversed()]) {
      const teamAt = (playedS: number) =>
        eventsAfter(stateWith({ stays: both }), { ...GOAL, playedS }, 200)[0]
          ?.teamId
      expect([teamAt(99), teamAt(100), teamAt(101)]).toEqual(["A", "B", "B"])
    }
  })

  it("takes the stay that goes on over one that ended in the second it started", () => {
    const both = [
      stay("ana", "B", { enteredAtS: 60 }),
      stay("ana", "A", { enteredAtS: 60, leftAtS: 60 }),
    ]
    for (const stays of [both, both.toReversed()]) {
      expect(eventsAfter(stateWith({ stays }), GOAL)[0]?.teamId).toBe("B")
    }
  })

  it("counts the goal of a goalkeeper for the team of that side", () => {
    const state = stateWith({
      stays: [stay("kai", "B", { role: "goalkeeper" }), stay("ana", "A")],
    })
    const { events, teams } = stateOf(
      apply(state, { ...GOAL, playerId: "kai" })
    )
    expect(events[0]?.teamId).toBe("B")
    expect(scoreOf(events, teams)).toEqual({ a: 0, b: 1 })
  })
})

describe("a missed penalty", () => {
  it("is credited to the goalkeeper of the other team when saved", () => {
    expect(eventsAfter(stateWith(), PENALTY)).toEqual([
      missedPenalty({ result: "saved", relatedPlayerId: "keo" }),
    ])
  })

  it("is credited to nobody when it goes out", () => {
    const out = { ...PENALTY, result: "off_target" } as const
    expect(eventsAfter(stateWith(), out)).toEqual([missedPenalty()])
  })

  it("is credited to nobody when the other team has no goalkeeper", () => {
    const stays = [stay("kai", "A", { role: "goalkeeper" }), stay("ana", "A")]
    expect(eventsAfter(stateWith({ stays }), PENALTY)).toEqual([
      missedPenalty({ result: "saved" }),
    ])
  })

  it("is credited to who was in the goal in that second", () => {
    const keeper = (id: string, change: object) =>
      stay(id, "B", { role: "goalkeeper", ...change })
    const stays = [
      stay("ana", "A"),
      keeper("new", { enteredAtS: 100 }),
      keeper("old", { leftAtS: 100 }),
      stay("old", "B", { enteredAtS: 100 }),
    ]
    const savedBy = (playedS: number) =>
      eventsAfter(stateWith({ stays }), { ...PENALTY, playedS }, 200)[0]
        ?.relatedPlayerId
    expect([savedBy(99), savedBy(100), savedBy(101)]).toEqual([
      "old",
      "new",
      "new",
    ])
  })
})

/** The same for the assist that comes with the goal and for the one that comes later. */
describe.each([
  [
    "with the goal",
    (state: MatchState, assistPlayerId: string) =>
      apply(state, { ...GOAL, assistPlayerId }),
  ],
  [
    "after the goal",
    (state: MatchState, assistPlayerId: string) =>
      apply({ ...state, events: [goal()] }, { ...ASSIST, assistPlayerId }, 300),
  ],
])("an assist %s", (_when, assistBy) => {
  it("is of a teammate on the field", () => {
    expect(stateOf(assistBy(stateWith(), "bia")).events).toEqual([
      goal({ relatedPlayerId: "bia" }),
    ])
  })

  it("is of the goalkeeper too", () => {
    expect(stateOf(assistBy(stateWith(), "kai")).events).toEqual([
      goal({ relatedPlayerId: "kai" }),
    ])
  })

  it.each([
    ["who scored", "ana", "assist_not_allowed"],
    ["an opponent", "caio", "assist_not_allowed"],
    ["who is not in the match", "nobody", "player_not_on_field"],
    ["who had left", "early", "player_not_on_field"],
    ["who had not entered", "late", "player_not_on_field"],
  ])("is not of %s", (_who, playerId, refusal) => {
    const { stays } = stateWith()
    const state = stateWith({
      stays: [
        ...stays,
        stay("early", "A", { leftAtS: 59 }),
        stay("late", "A", { enteredAtS: 61 }),
      ],
    })
    expect(assistBy(state, playerId)).toEqual(refusedAs(refusal))
  })

  it("is refused when the group does not mark assists", () => {
    expect(assistBy(stateWith({ assistsEnabled: false }), "bia")).toEqual(
      refusedAs("assist_not_allowed")
    )
  })
})

describe("completing an assist", () => {
  const withGoal = (change = {}) => stateWith({ events: [goal(change)] })

  it("changes only the cited goal", () => {
    const other = goal({ clientEventId: "goal-2" })
    const state = stateWith({ events: [goal(), other, ownGoal()] })
    expect(eventsAfter(state, ASSIST)).toEqual([
      goal({ relatedPlayerId: "bia" }),
      other,
      ownGoal(),
    ])
  })

  it("changes nothing when repeated, and refuses another one", () => {
    const state = withGoal({ relatedPlayerId: "bia" })
    expect(stateOf(apply(state, ASSIST))).toBe(state)
    expect(apply(state, { ...ASSIST, assistPlayerId: "kai" })).toEqual(
      refusedAs("assist_already_set")
    )
  })

  it.each([
    ["an own goal", ownGoal({ clientEventId: "goal-1" })],
    ["a missed penalty", missedPenalty({ clientEventId: "goal-1" })],
    ["a goal of a penalty", goal({ isPenalty: true })],
  ])("is refused for %s", (_what, event) => {
    expect(apply(stateWith({ events: [event] }), ASSIST)).toEqual(
      refusedAs("assist_not_allowed")
    )
  })

  it("does not know an event that nobody recorded, nor a voided one", () => {
    for (const state of [stateWith(), withGoal({ isVoided: true })]) {
      expect(apply(state, ASSIST)).toEqual(refusedAs("unknown_event"))
    }
  })

  it("is accepted after the end, for who was there until then", () => {
    const state = stateWith({
      events: [goal({ minuteS: 100 })],
      clock: ended(100),
      stays: [
        stay("ana", "A", { leftAtS: 100 }),
        stay("bia", "A", { leftAtS: 100 }),
      ],
    })
    expect(eventsAfter(state, ASSIST, 500)[0]?.relatedPlayerId).toBe("bia")
  })

  it("is accepted when a late pause left the goal after the end of the played time", () => {
    const state = stateWith({
      events: [goal({ minuteS: 300 })],
      clock: { ...clockWith([pause(PAUSE_1, 60, null)]), endedAt: second(400) },
      stays: [
        stay("ana", "A", { leftAtS: 60 }),
        stay("bia", "A", { leftAtS: 60 }),
      ],
    })
    expect(eventsAfter(state, ASSIST, 500)[0]?.relatedPlayerId).toBe("bia")
  })

  it("is accepted for a goal without a minute, from who played", () => {
    const state = withGoal({ minuteS: null })
    expect(eventsAfter(state, ASSIST)[0]?.relatedPlayerId).toBe("bia")
    expect(apply(state, { ...ASSIST, assistPlayerId: "nobody" })).toEqual(
      refusedAs("player_not_on_field")
    )
  })
})

describe("pausing and resuming", () => {
  const PAUSE = { type: "pause", clientEventId: PAUSE_1, playedS: 60 } as const
  const RESUME = { ...PAUSE, type: "resume", pausedForS: 40 } as const

  it("changes only the clock", () => {
    const state = stateWith({ events: [goal()] })
    const paused = stateOf(apply(state, PAUSE))
    expect(paused).toEqual({
      ...state,
      clock: clockWith([pause(PAUSE_1, 60, null)]),
    })
    expect(stateOf(apply(paused, RESUME, 100))).toEqual({
      ...state,
      clock: clockWith([pause(PAUSE_1, 60, 100)]),
    })
  })

  it("gives back the same state when there is nothing to change", () => {
    const state = stateWith({ clock: clockWith([pause(PAUSE_1, 60, 100)]) })
    expect(stateOf(apply(state, PAUSE, 200))).toBe(state)
    expect(stateOf(apply(state, RESUME, 200))).toBe(state)
  })

  it("is refused as the clock refuses it", () => {
    const paused = stateWith({ clock: clockWith([pause(PAUSE_1, 60, null)]) })
    expect(apply(stateWith({ clock: ended(100) }), PAUSE, 200)).toEqual(
      refusedAs("match_not_running")
    )
    expect(apply(stateWith(), { ...PAUSE, playedS: 500 })).toEqual(
      refusedAs("impossible_played_second")
    )
    expect(apply(paused, { ...RESUME, pausedForS: 500 }, 100)).toEqual(
      refusedAs("impossible_pause_length")
    )
    expect(apply(paused, { ...RESUME, clientEventId: PAUSE_2 }, 100)).toEqual(
      refusedAs("unknown_pause")
    )
  })
})

describe("the example match", () => {
  it("ends with its score, and each goal has a stay of who scored it", () => {
    const { teams, stays, commands, score } = EXAMPLE_MATCH
    const start = stateWith({ teams, stays })

    const { events } = commands.reduce(
      (state, { at, command }) => stateOf(apply(state, command, at)),
      start
    )

    expect(scoreOf(events, teams)).toEqual(score)
    expect(events).toHaveLength(9)
    for (const { playerId, teamId } of events) {
      expect(stays).toContainEqual(
        expect.objectContaining({ playerId, teamId })
      )
    }
  })
})
