import { describe, expect, it } from "vitest"
import { leftoverRotation } from "./leftover-rotation.ts"
import type {
  LeftoverPolicy,
  LeftoverRotationInput,
} from "./leftover-rotation.ts"
import { match } from "./testing/night.ts"

const teamsOf = (sizes: Readonly<Record<string, number>>) =>
  Object.entries(sizes).map(([id, size]) => ({ id, size }))

function rotation(overrides: Partial<LeftoverRotationInput> = {}) {
  return leftoverRotation({
    policy: "rotate_loser",
    teams: teamsOf({ R: 3, B: 3 }),
    queue: ["q1", "q2"],
    playersPerTeam: 3,
    lastMatch: match("RB", "R wins"),
    ...overrides,
  })
}

describe("leftoverRotation", () => {
  it.each([
    { result: "R wins", loser: "B" },
    { result: "B wins", loser: "R" },
  ] as const)(
    "RN-095: after $result the queue enters $loser",
    ({ result, loser }) => {
      expect(rotation({ lastMatch: match("RB", result) })).toEqual({
        status: "ready",
        teamId: loser,
        enteringPlayerIds: ["q1", "q2"],
        leavingCount: 2,
        stillQueuedPlayerIds: [],
      })
    }
  )

  it.each([
    { size: "smaller", queue: ["q1"], entering: ["q1"], queued: [] },
    {
      size: "equal",
      queue: ["q1", "q2", "q3"],
      entering: ["q1", "q2", "q3"],
      queued: [],
    },
    {
      size: "larger",
      queue: ["q1", "q2", "q3", "q4", "q5"],
      entering: ["q1", "q2", "q3"],
      queued: ["q4", "q5"],
    },
  ])(
    "RN-095: from a queue $size than or as the team, as many leave as enter",
    ({ queue, entering, queued }) => {
      expect(rotation({ queue })).toEqual({
        status: "ready",
        teamId: "B",
        enteringPlayerIds: entering,
        leavingCount: entering.length,
        stillQueuedPlayerIds: queued,
      })
    }
  )

  it("RN-095: a short team exchanges only who it has, and an empty one nobody", () => {
    const queue = ["q1", "q2", "q3"]

    expect(rotation({ queue, teams: teamsOf({ R: 3, B: 2 }) })).toEqual({
      status: "ready",
      teamId: "B",
      enteringPlayerIds: ["q1", "q2"],
      leavingCount: 2,
      stillQueuedPlayerIds: ["q3"],
    })
    expect(rotation({ queue, teams: teamsOf({ R: 3, B: 0 }) })).toEqual({
      status: "nothing_to_do",
    })
  })

  it("RN-095: an empty queue leaves nothing to do, even in a draw", () => {
    expect(rotation({ queue: [] })).toEqual({ status: "nothing_to_do" })
    expect(rotation({ queue: [], lastMatch: match("RB", "draw") })).toEqual({
      status: "nothing_to_do",
    })
  })

  it("RN-095: a draw waits for the team that receives the queue", () => {
    const lastMatch = match("RB", "draw")

    expect(rotation({ lastMatch })).toEqual({ status: "queue_team_missing" })
    expect(rotation({ lastMatch, queueTeamId: "R" })).toMatchObject({
      status: "ready",
      teamId: "R",
    })
  })

  it("RN-095: with a winner, the team chosen for a draw does not count", () => {
    expect(rotation({ queueTeamId: "R" })).toMatchObject({ teamId: "B" })
  })

  it.each(["substitution_only", "distribute"] as const)(
    "RN-095: %s never rotates",
    (policy) => {
      expect(rotation({ policy })).toEqual({ status: "nothing_to_do" })
    }
  )

  it.each(["rotate_loser", "substitution_only", "distribute"] as const)(
    "RN-097: %s with 3 or more teams never rotates",
    (policy) => {
      for (const others of [["G"], ["G", "Y"]]) {
        const teams = [
          ...teamsOf({ R: 3, B: 3 }),
          ...others.map((id) => ({ id, size: 3 })),
        ]
        expect(rotation({ policy, teams })).toEqual({
          status: "nothing_to_do",
        })
      }
    }
  )

  it("rejects a null team for the queue and says which field it came from", () => {
    const rotateWithNull = () =>
      rotation({
        lastMatch: match("RB", "draw"),
        queueTeamId: null as unknown as string,
      })

    expect(rotateWithNull).toThrow(RangeError)
    expect(rotateWithNull).toThrow(
      "queueTeamId is not a team of the match: null"
    )
  })

  it.each<[string, Partial<LeftoverRotationInput>]>([
    ["an unknown policy", { policy: "snake" as LeftoverPolicy }],
    ["1 team", { teams: teamsOf({ R: 3 }) }],
    [
      "a repeated team",
      { teams: [...teamsOf({ R: 3 }), ...teamsOf({ R: 3 })] },
    ],
    ["a negative size", { teams: teamsOf({ R: 3, B: -1 }) }],
    ["a match of other teams", { teams: teamsOf({ R: 3, G: 3 }) }],
    ["0 players a side", { playersPerTeam: 0 }],
    ["a repeated player in the queue", { queue: ["q1", "q1"] }],
    ["a team against itself", { lastMatch: match("RR", "draw") }],
    [
      "a chosen team that did not play",
      { lastMatch: match("RB", "draw"), queueTeamId: "G" },
    ],
  ])("rejects %s", (_, invalid) => {
    expect(() => rotation(invalid)).toThrow(RangeError)
  })
})
