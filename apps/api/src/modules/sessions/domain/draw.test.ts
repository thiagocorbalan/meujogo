import { describe, expect, it } from "vitest"
import type { AttendancePlayer } from "./attendance.js"
import {
  isSavable,
  drawBasisOf,
  drawPoolOf,
  idsOf,
  requireCurrentPeople,
  requireDrawFits,
  requireLineup,
  requireSavedLineup,
  type Lineup,
  type LineupRule,
} from "./draw.js"
import {
  AttendanceChangedError,
  InvalidLineupError,
  NotEnoughPlayersError,
  TooManyPlayersError,
} from "./session-errors.js"

type Player = Pick<AttendancePlayer, "position" | "answer"> & { id: string }

const outfield = (id: string, answer: Player["answer"]): Player => ({
  id,
  answer,
  position: "outfield",
})
const goalkeeper = (id: string, answer: Player["answer"]): Player => ({
  ...outfield(id, answer),
  position: "goalkeeper",
})

const LATE_FIRST = [outfield("q2", "queued"), outfield("q1", "queued")]
const PEOPLE = [
  outfield("a", "confirmed"),
  outfield("b", "declined"),
  outfield("c", "injured"),
  outfield("d", null),
  goalkeeper("g", "confirmed"),
  ...LATE_FIRST,
]

function poolOf(
  status: "preparing" | "drawn",
  goalkeeperMode: "fixed" | "none" = "fixed",
  players = PEOPLE,
  queue = LATE_FIRST
) {
  const pool = drawPoolOf({ players, queue }, { status, goalkeeperMode })
  return { drawable: idsOf(pool.drawable), waiting: idsOf(pool.waiting) }
}

describe("drawPoolOf (RN-040)", () => {
  it("before the draw, takes the confirmed outfield players and leaves the queue as it is", () => {
    expect(poolOf("preparing")).toEqual({
      drawable: ["a"],
      waiting: ["q2", "q1"],
    })
  })

  it("after the draw, takes the queue too, which is drawn again (RN-219)", () => {
    expect(poolOf("drawn")).toEqual({
      drawable: ["a", "q2", "q1"],
      waiting: [],
    })
  })

  it("without a goalkeeper strategy, takes the goalkeepers", () => {
    expect(poolOf("preparing", "none").drawable).toEqual(["a", "g"])
  })

  it("never takes a goalkeeper out of the queue into a team", () => {
    const queue = [goalkeeper("k", "queued"), outfield("q", "queued")]

    expect(poolOf("drawn", "fixed", queue, queue)).toEqual({
      drawable: ["q"],
      waiting: ["k"],
    })
  })
})

describe("drawBasisOf", () => {
  const basisOf = (
    drawable: readonly Player[],
    queue: readonly Player[] = [],
    teams: Parameters<typeof drawBasisOf>[0]["teams"] = []
  ) => drawBasisOf({ pool: { drawable, waiting: queue }, queue, teams })
  const [a, b] = [outfield("a", "confirmed"), outfield("b", "confirmed")]
  const [p, q] = [outfield("p", "queued"), outfield("q", "queued")]

  it("does not mind the order of the confirmed ones", () => {
    expect(basisOf([b, a])).toEqual(basisOf([a, b]))
  })

  it("changes with who is confirmed, and with the queue and its order", () => {
    const basis = basisOf([a, b], [p, q])

    expect(basisOf([a], [p, q])).not.toEqual(basis)
    expect(basisOf([a, b], [p])).not.toEqual(basis)
    expect(basisOf([a, b], [q, p])).not.toEqual(basis)
  })

  it("changes with the saved teams and who is in them, in any order", () => {
    const one = { id: "one", players: [a, b] }
    const basis = basisOf([a, b], [], [one])

    expect(basisOf([a, b])).not.toEqual(basis)
    expect(basisOf([a, b], [], [{ ...one, id: "other" }])).not.toEqual(basis)
    expect(basisOf([a, b], [], [{ ...one, players: [a] }])).not.toEqual(basis)
    expect(basisOf([a, b], [], [{ ...one, players: [b, a] }])).toEqual(basis)
  })
})

describe("requireDrawFits", () => {
  const limits = { teamPlayers: 40, queue: 200 }
  const fits = (
    drawable: number,
    waiting: number,
    leftoverPolicy: "distribute" | "rotate_loser"
  ) => {
    requireDrawFits(
      { drawable, waiting, teamCount: 2 },
      { fieldPlayersPerTeam: 5, leftoverPolicy },
      limits
    )
  }

  it.each([
    [80, 200, "distribute"],
    [210, 0, "rotate_loser"],
    [110, 100, "rotate_loser"],
  ] as const)(
    "accepts %i and %i waiting with %s",
    (drawable, waiting, policy) => {
      expect(() => fits(drawable, waiting, policy)).not.toThrow()
    }
  )

  it.each([
    [81, 0, "distribute"],
    [80, 201, "distribute"],
    [211, 0, "rotate_loser"],
    [110, 101, "rotate_loser"],
  ] as const)(
    "refuses %i and %i waiting with %s",
    (drawable, waiting, policy) => {
      expect(() => fits(drawable, waiting, policy)).toThrow(TooManyPlayersError)
    }
  )
})

describe("requireCurrentPeople", () => {
  const groupIds = ["a", "b", "c", "x"]
  const check = (ids: readonly string[]) => () =>
    requireCurrentPeople(ids, { current: ["a", "b", "c"], groupIds })

  it("accepts exactly who can be drawn now, in any order", () => {
    expect(check(["c", "a", "b"])).not.toThrow()
  })

  it.each([
    ["repeated", ["a", "b", "c", "c"]],
    ["from outside the group", ["a", "b", "stranger"]],
  ])("refuses a player %s", (_kind, ids) => {
    expect(check(ids)).toThrow(InvalidLineupError)
  })

  it.each([
    ["is missing", ["a", "b"]],
    ["can no longer be drawn", ["a", "b", "c", "x"]],
    ["took the place of another", ["a", "b", "x"]],
  ])("tells that the attendance changed when somebody %s", (_kind, ids) => {
    expect(check(ids)).toThrow(AttendanceChangedError)
  })
})

describe("requireSavedLineup", () => {
  const saved = { teams: [["a", "b"], ["c"]], queue: ["d", "e"] }
  const check = (changes: Partial<Lineup>) => () =>
    requireSavedLineup({ ...saved, ...changes }, saved)

  it("accepts the saved teams, with the players in any order", () => {
    expect(check({ teams: [["b", "a"], ["c"]] })).not.toThrow()
  })

  it.each<[string, Partial<Lineup>]>([
    ["somebody in another team", { teams: [["a", "c"], ["b"]] }],
    ["the teams in another order", { teams: [["c"], ["a", "b"]] }],
    ["one team less", { teams: [["a", "b"]] }],
    ["the queue in another order", { queue: ["e", "d"] }],
    ["somebody else in the queue", { queue: ["d"] }],
  ])("tells that they changed with %s", (_name, changes) => {
    expect(check(changes)).toThrow(AttendanceChangedError)
  })
})

describe("requireLineup (RN-041, RN-042)", () => {
  const rule: LineupRule = {
    fieldPlayersPerTeam: 2,
    leftoverPolicy: "rotate_loser",
    possible: { teamCount: 2, missingPlayers: 0 },
    savedSizes: [],
    current: ["a", "b", "c", "d", "e"],
    queued: 1,
    goalkeepers: [],
  }
  const check =
    (
      teams: readonly (readonly string[])[],
      queue: readonly string[],
      changes: Partial<LineupRule> = {}
    ) =>
    () =>
      requireLineup({ teams, queue }, { ...rule, ...changes })

  it("accepts teams of the exact size with anyone in the queue", () => {
    expect(
      check(
        [
          ["a", "e"],
          ["c", "d"],
        ],
        ["b"]
      )
    ).not.toThrow()
  })

  it.each([
    [
      "a repeated player",
      [
        ["a", "a"],
        ["b", "c"],
      ],
      ["d", "e"],
    ],
    [
      "a stranger",
      [
        ["a", "x"],
        ["b", "c"],
      ],
      ["d", "e"],
    ],
    [
      "a stranger in the place of another",
      [
        ["a", "x"],
        ["b", "c"],
      ],
      ["d"],
    ],
    [
      "somebody missing",
      [
        ["a", "b"],
        ["c", "d"],
      ],
      [],
    ],
    [
      "a team too large",
      [
        ["a", "b", "c"],
        ["d", "e"],
      ],
      [],
    ],
    ["a team too small", [["a", "b"], ["c"]], ["d", "e"]],
    ["an empty team", [["a", "b"], []], ["c", "d", "e"]],
  ])("refuses %s", (_name, teams, queue) => {
    expect(check(teams, queue)).toThrow(InvalidLineupError)
  })

  it("accepts only the amounts of teams that are possible now", () => {
    const teams = [
      ["a", "b"],
      ["c", "d"],
    ]

    const possible = { teamCount: 3, missingPlayers: 0 }

    expect(check(teams, ["e"], { possible })).toThrow(InvalidLineupError)
    expect(check(teams, ["e"], { possible, savedSizes: [2, 1] })).not.toThrow()
  })

  it("accepts the sizes saved now, in any order, even without enough people (RN-046)", () => {
    const few = {
      current: ["a", "b", "c"],
      possible: { teamCount: 1, missingPlayers: 1 },
      savedSizes: [1, 2],
    }

    expect(check([["a", "b"], ["c"]], [], few)).not.toThrow()
    expect(check([["a"], ["b", "c"]], [], few)).not.toThrow()
    expect(check([["a", "b", "c"], []], [], few)).toThrow(NotEnoughPlayersError)
    expect(check([["a"], ["b"]], ["c"], few)).toThrow(NotEnoughPlayersError)
    expect(check([["a", "x"], ["c"]], [], few)).toThrow(InvalidLineupError)
  })

  it("needs two teams, even with nobody to divide", () => {
    const nobody = {
      current: [],
      queued: 0,
      possible: { teamCount: 0, missingPlayers: 4 },
    }

    expect(check([], [], nobody)).toThrow(InvalidLineupError)
    expect(check([], rule.current)).toThrow(InvalidLineupError)
  })

  it("says the same without throwing", () => {
    const { current } = rule
    const queue = current.slice(4)
    const teams = [current.slice(0, 2), current.slice(2, 4)]

    expect(isSavable({ teams, queue }, rule)).toBe(true)
    expect(isSavable({ teams, queue: [] }, rule)).toBe(false)
    expect(
      isSavable(
        { teams, queue },
        { ...rule, possible: { teamCount: 1, missingPlayers: 1 } }
      )
    ).toBe(false)
  })

  it("refuses a goalkeeper in a team, and accepts one in the queue", () => {
    const goalkeepers = ["e"]

    expect(
      check(
        [
          ["a", "e"],
          ["c", "d"],
        ],
        ["b"],
        { goalkeepers }
      )
    ).toThrow(InvalidLineupError)
    expect(
      check(
        [
          ["a", "b"],
          ["c", "d"],
        ],
        ["e"],
        { goalkeepers }
      )
    ).not.toThrow()
  })

  describe("distributing (RN-095)", () => {
    const distribute = { leftoverPolicy: "distribute" } as const

    it("accepts teams at most 1 apart, and a queue no larger than it was", () => {
      expect(
        check(
          [
            ["a", "b", "c"],
            ["d", "e"],
          ],
          [],
          distribute
        )
      ).not.toThrow()
      expect(
        check(
          [
            ["a", "b"],
            ["c", "d"],
          ],
          ["e"],
          distribute
        )
      ).not.toThrow()
    })

    it.each([["has a team too small", [["a", "b", "c", "d"], ["e"]], []]])(
      "refuses what %s",
      (_name, teams, queue) => {
        expect(check(teams, queue, distribute)).toThrow(InvalidLineupError)
      }
    )

    it("limits how many are in the queue, not who", () => {
      const teams = [
        ["a", "b"],
        ["c", "e"],
      ]

      expect(check(teams, ["d"], distribute)).not.toThrow()
      expect(check(teams, ["d"], { ...distribute, queued: 0 })).toThrow(
        InvalidLineupError
      )
    })

    it("refuses teams 2 apart", () => {
      expect(
        check(
          [
            ["a", "b", "c", "f"],
            ["d", "e"],
          ],
          [],
          {
            ...distribute,
            current: [...rule.current, "f"],
          }
        )
      ).toThrow(InvalidLineupError)
    })
  })
})
