import { describe, expect, it } from "vitest"
import { canOwnAnotherGroup } from "./group-ownership.js"

describe("canOwnAnotherGroup (RN-175)", () => {
  it.each([
    [0, 1, true],
    [1, 1, false],
    [2, 1, false],
    [1, 2, true],
    [2, 2, false],
    [0, 0, false],
  ])(
    "answers who owns %i with a limit of %i: %s",
    (ownedGroups, maxGroupsOwned, expected) => {
      expect(canOwnAnotherGroup({ ownedGroups, maxGroupsOwned })).toBe(expected)
    }
  )
})
