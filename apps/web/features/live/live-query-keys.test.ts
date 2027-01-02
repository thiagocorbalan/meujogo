import { liveSubjectSchema } from "@meujogo/shared"
import { expect, test } from "vitest"
import { dayRankingKey } from "../sessions/session-keys"
import { closingPreviewKey, nextMatchKey } from "../sessions/session-queries"
import { hallOfFameKey } from "../seasons/season-queries"
import { changedKeys } from "./live-query-keys"

const PLACE = { slug: "racha", sessionId: "s1" }

test.each(liveSubjectSchema.options)("what comes next, and what closing would save, depend on the %s", (subject) => {
  const keys = changedKeys(PLACE, { changes: [subject] })
  expect(keys).toContainEqual(nextMatchKey(PLACE.slug, PLACE.sessionId))
  expect(keys).toContainEqual(closingPreviewKey(PLACE.slug, PLACE.sessionId))
})

test("the numbers of the night, and the gallery of champions, depend on the session", () => {
  const keys = changedKeys(PLACE, { changes: ["session"] })
  expect(keys).toContainEqual(dayRankingKey(PLACE.slug, PLACE.sessionId))
  expect(keys).toContainEqual(hallOfFameKey(PLACE.slug))
})
