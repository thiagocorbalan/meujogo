import { describe, expect, it } from "vitest"
import { applyMatchCommand, type MatchCommand } from "./apply-match-command.ts"
import { correctEvent, deleteEvent } from "./correct-event.ts"
import { onField } from "./lineup.ts"
import type { NewEvent } from "./new-event.ts"
import { clockWith, second } from "./testing/clocks.ts"
import {
  SQUAD,
  TEAMS,
  goalkeeperChange,
  injury,
  refusedAs,
  stateOf,
  stateWith,
  substitution,
} from "./testing/states.ts"
import type { MatchState } from "./types.ts"

const at = (clientEventId: string, playedS = 60) => ({
  ...{ clientEventId, playedS, seenPauses: [], squad: SQUAD },
})
const change = (
  outPlayerId: string,
  inPlayerId: string,
  playedS?: number
): MatchCommand => ({
  ...at(`${outPlayerId}-${inPlayerId}`, playedS),
  ...{ type: "substitution", outPlayerId, inPlayerId },
  ...{ reason: "none", isTemporary: true },
})
const toGoal = (
  outPlayerId: string,
  inPlayerId: string,
  replacementPlayerId?: string
): MatchCommand => ({
  ...at(`${outPlayerId}-${inPlayerId}`),
  ...{ type: "goalkeeper_change", slot: { side: "a" }, outPlayerId },
  ...{ inPlayerId, replacementPlayerId },
})
const goalBy = (playerId: string, assistPlayerId?: string): MatchCommand => ({
  ...{ type: "goal", clientEventId: `goal-${playerId}`, playedS: 70 },
  ...{ seenPauses: [], playerId, isPenalty: false, assistPlayerId },
})

const apply = (state: MatchState, command: MatchCommand) =>
  applyMatchCommand(state, command, second(100))
const after = (...commands: MatchCommand[]) =>
  commands.reduce(
    (state, command) => stateOf(apply(state, command)),
    stateWith()
  )
/** By whoever recorded it, whatever came later. */
const undo = (state: MatchState, targetId: string) =>
  apply({ ...state, undoableEventId: targetId }, { type: "undo", targetId })

describe("undoing a change of who is on the field", () => {
  it.each([
    ["a substitution", [], change("bia", "gil")],
    [
      "an injury",
      [],
      { ...at("injury"), type: "injury", outPlayerId: "bia" } as const,
    ],
    ["a goalkeeper for another", [], toGoal("kai", "kim")],
    ["a goalkeeper of the line", [], toGoal("kai", "bia", "gil")],
    [
      "a goalkeeper who goes back to the line",
      [toGoal("kai", "bia")],
      toGoal("bia", "ana", "bia"),
    ],
    [
      "a goalkeeper who had already been there",
      [toGoal("kai", "kim")],
      toGoal("kim", "kai"),
    ],
  ])("puts everybody back after %s", (_what, before, command) => {
    const state = after(...before)
    const changed = stateOf(apply(state, command))
    const id = String(changed.undoableEventId)
    const undone = stateOf(undo(changed, id))
    expect(undone.stays).toEqual(state.stays)
    expect(undone.events.at(-1)).toMatchObject({ isVoided: true })
  })

  it.each([
    ["scored", [change("bia", "gil"), goalBy("gil")]],
    ["gave the pass", [change("bia", "gil"), goalBy("ana", "gil")]],
    ["left", [change("bia", "gil"), change("gil", "hugo")]],
  ])("is refused when who came in already %s", (_what, commands) => {
    expect(undo(after(...commands), "bia-gil")).toEqual(
      refusedAs("not_last_event")
    )
  })

  it.each(["fixed", "per_team"] as const)(
    "is refused when somebody else is in the goal by now (%s)",
    (goalkeeperMode) => {
      const squad = { ...SQUAD, goalkeeperMode }
      const slot =
        goalkeeperMode === "fixed"
          ? { side: "a" as const }
          : { teamId: TEAMS.teamAId }
      const state = after(
        { ...at("hurt"), type: "injury", outPlayerId: "kai" },
        {
          ...{ ...at("taken"), type: "goalkeeper_change", squad, slot },
          ...{ inPlayerId: "kim" },
        }
      )
      expect(undo(state, "hurt")).toEqual(refusedAs("not_last_event"))
      const emptied = stateOf(undo(state, "taken"))
      expect(undo(emptied, "hurt").accepted).toBe(true)
    }
  )

  it("is not stopped by who has nothing to do with it, nor by what was undone", () => {
    const state = after(change("bia", "gil"), goalBy("gil"), goalBy("caio"))
    const undone = stateOf(undo(state, "goal-gil"))
    expect(undo(undone, "bia-gil").accepted).toBe(true)
  })
})

describe("onField", () => {
  const atTheEnd = (...commands: MatchCommand[]) => {
    const { stays, events } = after(...commands)
    return onField({
      stays: stays.map((stay) => ({
        ...stay,
        leftAtS: stay.leftAtS ?? 60,
      })),
      events,
      clock: { ...clockWith([]), endedAt: second(60) },
    }).map(({ playerId, role }) => `${playerId} ${role}`)
  }

  it("has only who came in by a change of the last second", () => {
    const names = atTheEnd(change("bia", "gil"))
    expect(names).toContain("gil outfield")
    expect(names).not.toContain("bia outfield")
    expect(names).toHaveLength(6)
  })

  it("has once who left the line for the goal in the last second", () => {
    const names = atTheEnd(toGoal("kai", "bia"))
    expect(names.filter((name) => name.startsWith("bia"))).toEqual([
      "bia goalkeeper",
    ])
    expect(names).not.toContain("kai goalkeeper")
  })

  it("does not look at the goalkeeper of the next match, nor at what was undone", () => {
    const { stays } = stateWith()
    const events = [
      goalkeeperChange({ minuteS: null, isBetweenMatches: true }),
      substitution({ isVoided: true }),
    ]
    const clock = { endedAt: second(60) }
    expect(onField({ stays, events, clock })).toEqual(stays)
  })

  it("has the open stays while the match is played", () => {
    const state = after(change("bia", "gil"))
    expect(onField(state)).toHaveLength(6)
  })
})

describe("the admin", () => {
  it.each([substitution(), injury(), goalkeeperChange()])(
    "neither corrects nor deletes a $type",
    (event) => {
      const state = stateWith({ events: [event] })
      const eventId = event.clientEventId
      const corrected: NewEvent = {
        type: "own_goal",
        clientEventId: "new",
        playerId: "ana",
      }
      const refusal = refusedAs("event_not_correctable")
      expect(deleteEvent(state, eventId)).toEqual(refusal)
      expect(correctEvent(state, { eventId, corrected }, second(100))).toEqual(
        refusal
      )
    }
  )
})
