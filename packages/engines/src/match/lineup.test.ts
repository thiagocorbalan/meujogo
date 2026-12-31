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
  stay,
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
      expect(undo(state, "hurt")).toEqual(refusedAs("place_taken"))
      const emptied = stateOf(undo(state, "taken"))
      expect(undo(emptied, "hurt").accepted).toBe(true)
    }
  )

  describe("when somebody took the place that an injury left", () => {
    /** Ana is in the goal, with the others in the line. */
    const start = (...line: string[]) =>
      stateWith({
        stays: [
          stay("ana", "A", { role: "goalkeeper" }),
          ...line.map((id) => stay(id, "A")),
        ],
      })
    const hurt: MatchCommand = {
      ...{ ...at("hurt"), type: "injury", outPlayerId: "bia" },
    }
    const backToTheLine = toGoal("ana", "kai", "ana")

    it.each([
      ["with teams of the usual size", ["bia", "gil"]],
      ["with one more since the start", ["bia", "gil", "hugo"]],
    ])("is refused until that is undone too, %s", (_what, line) => {
      const taken = [hurt, backToTheLine].reduce<MatchState>(
        (state, command) => stateOf(apply(state, command)),
        start(...line)
      )
      expect(undo(taken, "hurt")).toEqual(refusedAs("place_taken"))
      const free = stateOf(undo(taken, "ana-kai"))
      expect(stateOf(undo(free, "hurt")).stays).toEqual(start(...line).stays)
    })

    it("is not refused when the line still has room", () => {
      const state = [hurt, backToTheLine].reduce<MatchState>(
        (current, command) => stateOf(apply(current, command)),
        { ...start("bia", "gil"), playersPerTeam: 3 }
      )
      expect(undo(state, "hurt").accepted).toBe(true)
    })
  })

  describe("tells that the place was taken only of an injury", () => {
    const gone = { clientEventId: "gone", relatedPlayerId: "gil" }

    it.each([
      ["an injury", injury({ ...gone, playerId: "kai" }), "place_taken"],
      [
        "a substitution",
        substitution({ ...gone, playerId: "kai" }),
        "not_last_event",
      ],
      [
        "a change of goalkeeper",
        goalkeeperChange({
          ...{ clientEventId: "gone", playerId: "gil", relatedPlayerId: "kai" },
        }),
        "not_last_event",
      ],
    ])("in the goal, by %s", (_what, event, refusal) => {
      const state = stateWith({
        stays: [
          stay("kai", "A", { role: "goalkeeper", leftAtS: 60 }),
          stay("gil", "A", { enteredAtS: 60 }),
          stay("kim", "A", { role: "goalkeeper", enteredAtS: 60 }),
        ],
        events: [event],
      })
      expect(undo(state, "gone")).toEqual(refusedAs(refusal))
    })

    it.each([
      ["an injury", injury({ ...gone, playerId: "bia" }), "place_taken"],
      [
        "a substitution",
        substitution({ ...gone, playerId: "bia" }),
        "not_last_event",
      ],
    ])("in the line, by %s", (_what, event, refusal) => {
      const wentToTheLine = goalkeeperChange({
        ...{ relatedPlayerId: "ana", replacementPlayerId: "ana" },
      })
      const state = stateWith({
        stays: [
          stay("ana", "A", { role: "goalkeeper", leftAtS: 60 }),
          stay("hugo", "A"),
          stay("bia", "A", { leftAtS: 60 }),
          stay("gil", "A", { enteredAtS: 60 }),
          stay("kim", "A", { role: "goalkeeper", enteredAtS: 60 }),
          stay("ana", "A", { enteredAtS: 60 }),
        ],
        events: [event, wentToTheLine],
      })
      expect(undo(state, "gone")).toEqual(refusedAs(refusal))
    })

    it("and not when who came in was moved again", () => {
      const state = after(
        ...[
          {
            ...{ ...at("hurt"), type: "injury" as const },
            ...{ outPlayerId: "bia", inPlayerId: "gil" },
          },
          change("gil", "hugo"),
        ]
      )
      expect(undo(state, "hurt")).toEqual(refusedAs("not_last_event"))
    })
  })

  it("does not hold a team that already had more people than it should", () => {
    const hurt = injury({ playerId: "bia" })
    const wentToTheLine = goalkeeperChange({
      ...{ relatedPlayerId: "gil", replacementPlayerId: "gil", minuteS: 50 },
    })
    const crowded = stateWith({
      stays: [
        stay("gil", "A", { role: "goalkeeper", leftAtS: 50 }),
        stay("ana", "A"),
        stay("bia", "A", { leftAtS: 60 }),
        stay("kim", "A", { role: "goalkeeper", enteredAtS: 50 }),
        stay("gil", "A", { enteredAtS: 50 }),
      ],
      events: [wentToTheLine, hurt],
    })
    expect(undo(crowded, hurt.clientEventId).accepted).toBe(true)
  })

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
