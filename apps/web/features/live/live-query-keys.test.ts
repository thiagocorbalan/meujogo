import { liveSubjectSchema } from "@meujogo/shared"
import { expect, test } from "vitest"
import { nextMatchKey } from "../sessions/session-queries"
import { changedKeys } from "./live-query-keys"

const PLACE = { slug: "racha", sessionId: "s1" }

test.each(liveSubjectSchema.options)("what comes next depends on the %s", (subject) => {
  expect(changedKeys(PLACE, { changes: [subject] })).toContainEqual(nextMatchKey(PLACE.slug, PLACE.sessionId))
})
