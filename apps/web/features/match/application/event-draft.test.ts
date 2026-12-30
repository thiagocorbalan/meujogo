import type { MatchEvent } from "@meujogo/shared"
import { expect, test } from "vitest"
import { correctionOf, draftOf, isSameEvent, lateGoalOf, minuteDigits, withAuthor, type EventDraft } from "./event-draft"
import { exampleMatch, idOf, PLAYERS } from "./testing/example"

const { KEEPER_A, ANA, BIA, CAIO } = PLAYERS
const match = exampleMatch()
const recorded = { id: idOf(50), minuteS: 60, teamId: match.teams.a.id, playerId: ANA, recordedByMe: true }
const goal: MatchEvent = { ...recorded, type: "goal", isPenalty: false, relatedPlayerId: BIA }
const saved: MatchEvent = { ...recorded, type: "missed_penalty", result: "saved", relatedPlayerId: CAIO }

test.each<[EventDraft["kind"], object]>([
  ["goal", { type: "goal", isPenalty: false, assistPlayerId: BIA }],
  ["penalty_goal", { type: "goal", isPenalty: true, assistPlayerId: null }],
  ["own_goal", { type: "own_goal" }],
  ["saved", { type: "missed_penalty", result: "saved" }],
  ["off_target", { type: "missed_penalty", result: "off_target" }],
])("a goal corrected to %s keeps the assist only when it can have one", (kind, expected) => {
  expect(correctionOf({ ...draftOf(goal), kind }, true)).toEqual({ playerId: ANA, ...expected })
})

test("without assists in the session, sends none", () => {
  expect(correctionOf(draftOf(goal), false)).toMatchObject({ assistPlayerId: null })
})

test("the assist stays only with a teammate of the new author", () => {
  const draft = draftOf(goal)

  expect(withAuthor(match, draft, KEEPER_A).assistPlayerId).toBe(BIA)
  expect(withAuthor(match, draft, BIA).assistPlayerId).toBeNull()
  expect(withAuthor(match, draft, CAIO).assistPlayerId).toBeNull()
})

test("a missed penalty starts from its own result", () => {
  expect(draftOf(saved)).toEqual({ kind: "saved", playerId: ANA, assistPlayerId: null })
})

test("is another event once somebody changed anything that can be corrected", () => {
  expect(isSameEvent(goal, { ...goal, recordedByMe: false })).toBe(true)
  expect(isSameEvent(goal, { ...goal, relatedPlayerId: null })).toBe(false)
  expect(isSameEvent(goal, { ...goal, isPenalty: true })).toBe(false)
  expect(isSameEvent(saved, { ...saved, result: "off_target" })).toBe(false)
  expect(isSameEvent(goal, undefined)).toBe(false)
})

test("a late goal in the minute 7 is at the start of what the timeline calls 7'", () => {
  const draft: EventDraft = { kind: "own_goal", playerId: ANA, assistPlayerId: BIA }

  expect(lateGoalOf(draft, "7", true)).toEqual({
    playerId: ANA,
    assistPlayerId: null,
    isPenalty: false,
    isOwnGoal: true,
    minuteS: 360,
  })
  expect(lateGoalOf({ ...draft, kind: "goal" }, "", true)).toEqual({
    playerId: ANA,
    assistPlayerId: BIA,
    isPenalty: false,
    isOwnGoal: false,
  })
})

test("the minute has only digits, from 1", () => {
  expect(["7", "0", "012", "1a5'", "-3", "12345"].map(minuteDigits)).toEqual(["7", "", "12", "15", "3", "123"])
})
