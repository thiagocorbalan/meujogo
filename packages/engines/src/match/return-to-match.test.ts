import { describe, expect, it } from "vitest"
import { addLateGoal } from "./add-late-goal.ts"
import { applyMatchCommand, type MatchCommand } from "./apply-match-command.ts"
import { correctEvent } from "./correct-event.ts"
import { onField } from "./lineup.ts"
import type { RecordGoal } from "./record-event.ts"
import type { Squad } from "./squad.ts"
import type { Substitute } from "./substitute.ts"
import { PAUSE_1, second } from "./testing/clocks.ts"
import {
  SQUAD,
  injury,
  refusedAs,
  stateOf,
  stateWith,
} from "./testing/states.ts"
import type { MatchState } from "./types.ts"

/** Recorded in the second that it happened, by whoever can undo it. */
const apply = (state: MatchState, command: MatchCommand, now = 0) =>
  applyMatchCommand(
    state,
    command,
    second(Math.max(now, "playedS" in command ? command.playedS : now))
  )

const change = (
  playedS: number,
  outPlayerId: string,
  inPlayerId: string,
  more: Partial<Substitute> = {}
): Substitute => ({
  ...{ type: "substitution", clientEventId: `at ${String(playedS)}`, playedS },
  ...{ seenPauses: [], outPlayerId, inPlayerId, reason: "none" },
  ...{ isTemporary: true, squad: SQUAD, ...more },
})
const goalAt = (
  playedS: number,
  playerId: string,
  assistPlayerId?: string
): RecordGoal => ({
  ...{ type: "goal", clientEventId: `goal ${String(playedS)}`, playedS },
  ...{ seenPauses: [], playerId, isPenalty: false, assistPlayerId },
})
const toGoal = (
  inPlayerId: string,
  replacementPlayerId: string,
  squad = SQUAD
): MatchCommand => ({
  ...{ type: "goalkeeper_change", clientEventId: "goal of A", playedS: 80 },
  ...{ seenPauses: [], slot: { side: "a" }, outPlayerId: "kai" },
  ...{ inPlayerId, replacementPlayerId, squad },
})

const after = (...commands: MatchCommand[]) =>
  commands.reduce(
    (state, command) => stateOf(apply(state, command)),
    stateWith()
  )
const staysOf = ({ stays }: MatchState, playerId: string) =>
  stays
    .filter((one) => one.playerId === playerId)
    .map(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS])

const withPlayer = (
  playerId: string,
  change: Partial<Squad["players"][number]>
): Squad => ({
  ...SQUAD,
  players: SQUAD.players.map((player) =>
    player.playerId === playerId ? { ...player, ...change } : player
  ),
})

const LEFT = change(60, "bia", "gil")
const BACK = change(80, "ana", "bia")
const LEFT_AGAIN = change(90, "bia", "ana")
const BACK_AGAIN = change(95, "gil", "bia")
const STEPS = [LEFT, BACK, LEFT_AGAIN, BACK_AGAIN]

describe("coming back in the same match", () => {
  it("opens a new stay each time, and none over another", () => {
    const state = after(...STEPS)
    expect(staysOf(state, "bia")).toEqual([
      ...[
        [0, 60],
        [80, 90],
      ],
      [95, null],
    ])
    expect(onField(state).map(({ playerId }) => playerId)).toEqual(
      expect.arrayContaining(["kai", "ana", "bia"])
    )
    expect(onField(state)).toHaveLength(6)
  })

  it("is in the place of who got hurt too", () => {
    const hurt: MatchCommand = {
      ...{ type: "injury", clientEventId: "hurt", playedS: 80 },
      ...{ seenPauses: [], squad: SQUAD },
      ...{ outPlayerId: "ana", inPlayerId: "bia" },
    }
    const state = after(LEFT, hurt)
    expect(staysOf(state, "bia")).toEqual([
      [0, 60],
      [80, null],
    ])
    expect(state.events.at(-1)).toEqual(
      injury({
        ...{ clientEventId: "hurt", minuteS: 80 },
        ...{ playerId: "ana", relatedPlayerId: "bia" },
      })
    )
  })

  it("takes the line of who goes to the goal", () => {
    const state = after(LEFT, toGoal("ana", "bia"))
    expect(staysOf(state, "bia")).toEqual([
      [0, 60],
      [80, null],
    ])
    expect(onField(state).at(-1)).toMatchObject({
      ...{ playerId: "bia", role: "outfield" },
    })
  })

  it.each([
    ["the other team", change(80, "caio", "bia"), "player_not_available"],
    [
      "the team for good",
      change(80, "ana", "bia", { isTemporary: false }),
      "returns_only_for_the_match",
    ],
    [
      "the team for good, in the place of a guest",
      change(80, "gil", "bia", { isTemporary: false }),
      "returns_only_for_the_match",
    ],
    [
      "the team while hurt",
      change(80, "ana", "bia", {
        squad: withPlayer("bia", { status: "injured" }),
      }),
      "player_not_available",
    ],
  ])("is refused for %s", (_what, command, refusal) => {
    expect(apply(after(LEFT), command)).toEqual(refusedAs(refusal))
  })

  it.each([
    ["the line of the other team", toGoal("caio", "bia")],
    ["the goal", toGoal("bia", "gil")],
  ])("is refused for %s when the goalkeeper changes", (_what, command) => {
    expect(apply(after(LEFT), command)).toEqual(
      refusedAs("player_not_available")
    )
  })

  it("does not put who is of the other team in the line", () => {
    const state = after(change(60, "caio", "gil"))
    expect(apply(state, toGoal("ana", "caio"))).toEqual(
      refusedAs("player_not_available")
    )
  })
})

describe("what who came back does", () => {
  const state = after(...STEPS)

  it.each([
    [30, true],
    [70, false],
    [85, true],
    [92, false],
    [95, true],
  ])("in the second %i counts: %s", (playedS, isThere) => {
    const accepts = (command: MatchCommand) =>
      apply(state, command, 100).accepted
    const late = {
      ...{ type: "goal" as const, clientEventId: "late", playerId: "bia" },
      ...{ isPenalty: false, minuteS: playedS },
    }
    expect(accepts(goalAt(playedS, "bia"))).toBe(isThere)
    expect(addLateGoal(state, late, second(100)).accepted).toBe(isThere)
    const passer = playedS === 85 || playedS === 95 ? "gil" : "ana"
    expect(accepts(goalAt(playedS, passer, "bia"))).toBe(isThere)
  })

  it("is corrected after the end only in the seconds on the field", () => {
    const scored = after(...STEPS, goalAt(95, "bia"))
    const at70 = { ...scored.events.at(-1), minuteS: 70, playerId: "gil" }
    const ended = {
      ...scored,
      clock: { ...scored.clock, endedAt: second(100) },
      stays: scored.stays.map((one) => ({
        ...one,
        leftAtS: one.leftAtS ?? 100,
      })),
    }
    const corrected = {
      ...{ type: "goal" as const, clientEventId: "new", playerId: "bia" },
      isPenalty: true,
    }
    const correct = (from: MatchState) =>
      correctEvent(from, { eventId: "goal 95", corrected }, second(200))
    expect(correct(ended).accepted).toBe(true)
    const events = [...ended.events.slice(0, -1), at70] as MatchState["events"]
    expect(correct({ ...ended, events })).toEqual(
      refusedAs("player_not_on_field")
    )
  })
})

describe("undoing who came back", () => {
  /** By whoever recorded it, whatever came later. */
  const undo = (state: MatchState, targetId: string) =>
    applyMatchCommand(
      { ...state, undoableEventId: targetId },
      { type: "undo", targetId },
      second(100)
    )

  it("gives each step back, from the last one", () => {
    const states = STEPS.map((_, index) => after(...STEPS.slice(0, index)))
    let state = after(...STEPS)
    for (const { clientEventId } of STEPS.toReversed()) {
      state = stateOf(undo(state, clientEventId))
      expect(state.stays).toEqual(states.pop()?.stays)
    }
  })

  it.each([
    ["left again", LEFT_AGAIN],
    ["scored", goalAt(85, "bia")],
    ["gave the pass", goalAt(85, "gil", "bia")],
  ])("is refused when that player already %s", (_what, later) => {
    expect(undo(after(LEFT, BACK, later), BACK.clientEventId)).toEqual(
      refusedAs("not_last_event")
    )
  })

  it("is refused for the exit that came before", () => {
    expect(undo(after(LEFT, BACK), LEFT.clientEventId)).toEqual(
      refusedAs("not_last_event")
    )
  })
})

describe("a pause that arrives after somebody came back", () => {
  /** Stopped at 40 and going on 55 seconds later, both known only after the change at 80. */
  const pause = { clientEventId: PAUSE_1, playedS: 40 }
  const paused = [
    { type: "pause" as const, ...pause },
    { type: "resume" as const, ...pause, pausedForS: 55 },
  ].reduce(
    (state, command) => stateOf(applyMatchCommand(state, command, second(100))),
    after(LEFT, BACK)
  )
  const seenPauses = [PAUSE_1]

  it("lets that player score, and not who gave the place", () => {
    const scoredBy = (playerId: string) =>
      apply(paused, { ...goalAt(45, playerId), seenPauses }, 110)
    expect(scoredBy("bia").accepted).toBe(true)
    expect(scoredBy("ana")).toEqual(refusedAs("player_not_on_field"))
  })

  it("never puts one stay over another", () => {
    const next = [
      change(45, "bia", "ana", { seenPauses }),
      change(50, "gil", "bia", { seenPauses }),
    ]
    const state = next.reduce(
      (current, command) => stateOf(apply(current, command, 110)),
      paused
    )
    expect(staysOf(state, "bia")).toEqual([
      ...[
        [0, 40],
        [40, 45],
      ],
      [50, null],
    ])
    const undone = applyMatchCommand(
      state,
      { type: "undo", targetId: "at 50" },
      second(110)
    )
    expect(staysOf(stateOf(undone), "bia")).toEqual([
      [0, 40],
      [40, 45],
    ])
  })
})
