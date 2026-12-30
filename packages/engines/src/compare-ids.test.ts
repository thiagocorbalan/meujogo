import { describe, expect, it } from "vitest"
import { compareIds } from "./compare-ids.ts"

describe("compareIds", () => {
  it("puts the smallest id first", () => {
    expect(["b", "a", "c", "a"].sort(compareIds)).toEqual(["a", "a", "b", "c"])
  })
})
