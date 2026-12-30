import { describe, expect, it } from "vitest"
import { liveUpdateSchema } from "./live-updates.ts"

const MATCH_ID = "3f0c2b1e-8a4d-4c6f-9b7e-000000000001"

describe("liveUpdateSchema", () => {
  it.each(["session", "attendance", "teams", "match"])(
    "says that %s changed",
    (subject) => {
      expect(liveUpdateSchema.parse({ changes: [subject] })).toEqual({
        changes: [subject],
      })
    }
  )

  it("says which match changed", () => {
    const update = { changes: ["match"], matchId: MATCH_ID }

    expect(liveUpdateSchema.parse(update)).toEqual(update)
  })

  it.each([
    { changes: [] },
    { changes: ["elo"] },
    { matchId: MATCH_ID },
    { changes: ["match"], matchId: "1" },
  ])("refuses %j", (update) => {
    expect(liveUpdateSchema.safeParse(update).success).toBe(false)
  })

  it("carries nothing that some role cannot see (RN-216)", () => {
    const serialized = JSON.stringify(
      liveUpdateSchema.parse({
        changes: ["match", "attendance"],
        matchId: MATCH_ID,
        groupId: "group_1",
        playerName: "Pedro",
        score: { teamA: 1, teamB: 0 },
        skill: "high",
      })
    )

    expect(Object.keys(JSON.parse(serialized))).toEqual(["changes", "matchId"])
  })
})
