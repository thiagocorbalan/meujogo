import { liveSubjectSchema } from "@meujogo/shared"
import { expect, test } from "vitest"
import { closingPreviewKey, dayRankingKey, nextMatchKey } from "../sessions/session-queries"
import { changedKeys } from "./live-query-keys"

const PLACE = { slug: "racha", sessionId: "s1" }

test.each(liveSubjectSchema.options)("what comes next, and what closing would save, depend on the %s", (subject) => {
  const keys = changedKeys(PLACE, { changes: [subject] })
  expect(keys).toContainEqual(nextMatchKey(PLACE.slug, PLACE.sessionId))
  expect(keys).toContainEqual(closingPreviewKey(PLACE.slug, PLACE.sessionId))
})

test("the numbers of the night depend on the session", () => {
  expect(changedKeys(PLACE, { changes: ["session"] })).toContainEqual(dayRankingKey(PLACE.slug, PLACE.sessionId))
})
