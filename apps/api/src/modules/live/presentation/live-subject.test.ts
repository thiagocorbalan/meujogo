import type { LiveSubject as SubjectOfContract } from "@meujogo/shared"
import { expectTypeOf, it } from "vitest"
import type { LiveSubject } from "../../../kernel/live-updates.js"

it("tells the web exactly the subjects that the use cases publish", () => {
  expectTypeOf<LiveSubject>().toEqualTypeOf<SubjectOfContract>()
})
