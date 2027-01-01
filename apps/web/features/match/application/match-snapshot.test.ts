import { expect, test } from "vitest"
import { isStillOf, takesGroupAway, type GroupAnswer, type SnapshotHeader, type SnapshotReader } from "./match-snapshot"

const HOUR_MS = 60 * 60 * 1000
const NOW = Date.UTC(2031, 0)
const kept = (fields: Partial<SnapshotHeader["match"]> = {}): SnapshotHeader => ({
  accountId: "u1",
  matchId: "m1",
  group: { id: "g1", slug: "racha" },
  match: { status: "in_progress", receivedAtWallMs: NOW, ...fields },
})
const reader = (fields: Partial<SnapshotReader> = {}): SnapshotReader => ({ accountId: "u1", groupIds: ["g1"], unsent: [], wallMs: NOW, ...fields })

test.each([
  ["of the account, in a group of now", kept(), reader(), true],
  ["of another account", kept(), reader({ accountId: "u2" }), false],
  ["of a group that the account left", kept(), reader({ groupIds: ["g2"] }), false],
  ["read 24 h ago", kept(), reader({ wallMs: NOW + 24 * HOUR_MS }), true],
  ["read longer ago", kept(), reader({ wallMs: NOW + 24 * HOUR_MS + 1 }), false],
  ["read before the clock was put back", kept(), reader({ wallMs: NOW - 25 * HOUR_MS }), false],
  ["of a match that is over", kept({ status: "finished" }), reader({ unsent: [{ matchId: "m2" }] }), false],
  ["of a match that is over, with something to send", kept({ status: "finished" }), reader({ unsent: [{ matchId: "m1" }] }), true],
])("one %s", (_, one, who, holds) => {
  expect(isStillOf(one, who)).toBe(holds)
})

test.each<[string, GroupAnswer, boolean]>([
  ["the group is not there", { area: undefined, isMissing: true, status: undefined }, true],
  ["the group is forbidden", { area: undefined, isMissing: false, status: 403 }, true],
  ["a session is forbidden", { area: "sessions", isMissing: false, status: 403 }, true],
  ["a session is not there", { area: "sessions", isMissing: true, status: undefined }, false],
  ["another area is forbidden", { area: "members", isMissing: false, status: 403 }, false],
  ["the API failed", { area: undefined, isMissing: false, status: 500 }, false],
])("when %s, takes the group away: %s", (_, answer, takes) => {
  expect(takesGroupAway(answer)).toBe(takes)
})
