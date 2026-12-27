import { describe, expect, it } from "vitest"
import { playerNameFromAccount } from "./player-name.js"

describe("playerNameFromAccount (RN-230)", () => {
  it.each([
    ["Thiago", "Thiago"],
    ["a".repeat(60), "a".repeat(60)],
    ["a".repeat(61), "a".repeat(60)],
    ["🔥".repeat(60), "🔥".repeat(60)],
    ["🔥".repeat(61), "🔥".repeat(60)],
    [`${"a".repeat(59)}🔥b`, `${"a".repeat(59)}🔥`],
    [`${"a".repeat(59)} bcd`, "a".repeat(59)],
  ])("turns %j into %j", (visibleName, playerName) => {
    expect(playerNameFromAccount(visibleName)).toBe(playerName)
  })

  it("has no name when nothing shows", () => {
    expect(playerNameFromAccount("")).toBeNull()
  })
})
