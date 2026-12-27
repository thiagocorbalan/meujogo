import { describe, expect, it } from "vitest"
import { newPlayer } from "../players/domain/player.js"
import { ownerPlayer } from "./domain/owner-player.js"

describe("ownerPlayer (UC-01)", () => {
  it("starts like a player added by name only", () => {
    expect(ownerPlayer("Guga", 1200)).toEqual(
      newPlayer({ name: "Guga" }, { initialElo: 1200, now: new Date() })
    )
  })
})
