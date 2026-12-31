import { describe, expect, test } from "vitest"
import { isStillThere, readsFirst, standingOf, type AskedChange, type EventChange } from "./event-change"
import type { CorrectableEvent } from "./event-draft"
import { exampleMatch, idOf, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS
const match = exampleMatch()
const recorded = { id: idOf(50), minuteS: 60, teamId: match.teams.a.id, playerId: ANA, recordedByMe: true }
const goal: CorrectableEvent = { ...recorded, type: "goal", isPenalty: false, relatedPlayerId: BIA }
const saved: CorrectableEvent = { ...recorded, type: "missed_penalty", result: "saved", relatedPlayerId: CAIO }

test.each<[string, CorrectableEvent, CorrectableEvent[], boolean]>([
  ["as it was seen", goal, [{ ...goal, recordedByMe: false }], true],
  ["without its assist", goal, [{ ...goal, relatedPlayerId: null }], false],
  ["with an assist that it did not have", { ...goal, relatedPlayerId: null }, [goal], false],
  ["as a penalty", goal, [{ ...goal, isPenalty: true }], false],
  ["with another result", saved, [{ ...saved, result: "off_target" }], false],
  ["nowhere", goal, [], false],
])("an event that is now %s", (_, seen, events, expected) => {
  expect(isStillThere({ events }, seen)).toBe(expected)
})

describe("what became of a change, by the match read right before it is sent", () => {
  const CORRECT: EventChange = { type: "correct", event: goal, correction: { type: "own_goal", playerId: ANA } }
  const DELETE: EventChange = { type: "delete", event: goal }
  const LATE: EventChange = { type: "late", goal: { playerId: ANA, assistPlayerId: null, isPenalty: false, isOwnGoal: false } }
  const ask = (change: EventChange, asked: Partial<AskedChange["asked"]> = {}): AskedChange => ({
    change,
    asked: { id: idOf(60), isRepeated: false, earlierIds: [], ...asked },
  })
  const before = { events: [goal], voidedEventIds: [] }
  const corrected = { events: [{ ...goal, id: idOf(60) }], voidedEventIds: [goal.id] }
  const REPEATED = { isRepeated: true }
  const CHANGED = { id: idOf(61), earlierIds: [idOf(60)] }

  test.each([
    ["to be sent", CORRECT, {}, before, "to_send"],
    ["to be sent again", CORRECT, REPEATED, before, "to_send"],
    ["written by the try that got no answer", CORRECT, REPEATED, corrected, "landed"],
    ["deleted by the try that got no answer", DELETE, REPEATED, corrected, "landed"],
    ["about an event that somebody else deleted", DELETE, {}, corrected, "changed_elsewhere"],
    ["not what was written by an earlier one", CORRECT, CHANGED, corrected, "earlier_landed"],
    ["a late goal that an earlier one already added", LATE, CHANGED, corrected, "earlier_landed"],
    ["a late goal after one that was never added", LATE, CHANGED, before, "to_send"],
  ] as const)("%s", (_, change, asked, current, standing) => {
    expect(standingOf(current, ask(change, asked))).toBe(standing)
  })

  test("only a first late goal has nothing to compare", () => {
    expect([ask(LATE), ask(LATE, CHANGED), ask(DELETE), ask(CORRECT)].map(readsFirst)).toEqual([false, true, true, true])
  })
})
