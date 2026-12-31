import type { GroupRole, SessionMatch } from "@meujogo/shared"
import { expect, test } from "vitest"
import { canClose, isHeldForAdmin } from "./session-status"
import { playedMatchOf, sessionOf } from "./test-support"

test.each<[string, SessionMatch["status"], boolean]>([
  ["between two matches", "finished", true],
  ["with a match in progress", "in_progress", false],
  ["with a tiebreak to choose", "awaiting_tiebreak", false],
])("a session %s: %s, can be closed: %s", (_, status, expected) => {
  expect(canClose(sessionOf({ status: "in_progress", matches: [playedMatchOf({ status })] }))).toBe(expected)
})

test.each<[GroupRole, number, boolean]>([
  ["moderator", 2, true],
  ["moderator", 1, false],
  ["admin", 2, false],
  ["owner", 2, false],
])("the %s, with 1 of %i matches played, waits for the admin: %s", (role, plannedMatches, expected) => {
  expect(isHeldForAdmin(sessionOf({ plannedMatches, matches: [playedMatchOf()] }), role)).toBe(expected)
})
