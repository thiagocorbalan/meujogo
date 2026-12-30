import type { MatchEvent } from "@meujogo/shared"
import { expect, test } from "vitest"
import { correctionOf, draftOf, lateGoalOf, minuteDigits, withAuthor, type EventDraft } from "./event-draft"
import { exampleMatch, idOf, PLAYERS } from "./testing/example"

const { KEEPER_A, ANA, BIA, CAIO } = PLAYERS
const match = exampleMatch()
const recorded = { id: idOf(50), minuteS: 60, teamId: match.teams.a.id, playerId: ANA, recordedByMe: true }
const goal: MatchEvent = { ...recorded, type: "goal", isPenalty: false, relatedPlayerId: BIA }
const saved: MatchEvent = { ...recorded, type: "missed_penalty", result: "saved", relatedPlayerId: CAIO }

const UNTOUCHED = { type: "goal", isPenalty: false, playerId: ANA }
const alone: MatchEvent = { ...goal, relatedPlayerId: null }

test.each<[string, MatchEvent, Partial<EventDraft>, object]>([
  ["the assist that nobody touched is not said", goal, {}, UNTOUCHED],
  ["nor the lack of one", alone, {}, UNTOUCHED],
  ["nor with a teammate as the author", goal, { playerId: KEEPER_A }, { ...UNTOUCHED, playerId: KEEPER_A }],
  ["taken away", goal, { assistPlayerId: null }, { ...UNTOUCHED, assistPlayerId: null }],
  ["changed", goal, { assistPlayerId: KEEPER_A }, { ...UNTOUCHED, assistPlayerId: KEEPER_A }],
  ["an opponent as the author has none", alone, { playerId: CAIO }, { ...UNTOUCHED, playerId: CAIO, assistPlayerId: null }],
  ["a penalty has none", goal, { kind: "penalty_goal" }, { ...UNTOUCHED, isPenalty: true, assistPlayerId: null }],
  ["what was no goal has none to keep", saved, { kind: "goal" }, { ...UNTOUCHED, assistPlayerId: null }],
  ["own goal", goal, { kind: "own_goal" }, { type: "own_goal", playerId: ANA }],
  ["saved", goal, { kind: "saved" }, { type: "missed_penalty", result: "saved", playerId: ANA }],
  ["off target", goal, { kind: "off_target" }, { type: "missed_penalty", result: "off_target", playerId: ANA }],
])("a correction: %s", (_, event, change, expected) => {
  expect(correctionOf({ ...draftOf(event), ...change }, { event, match, assistsEnabled: true })).toStrictEqual(expected)
})

test("without assists in the session, a new author has none, and the rest stays as it is", () => {
  const about = { event: goal, match, assistsEnabled: false }

  expect(correctionOf(draftOf(goal), about)).toStrictEqual(UNTOUCHED)
  expect(correctionOf({ ...draftOf(goal), playerId: KEEPER_A }, about)).toMatchObject({ assistPlayerId: null })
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
