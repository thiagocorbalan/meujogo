import { describe, expect, it } from "vitest"
import { seededRandom } from "../draw/seeded-random.ts"
import type { GoalkeeperMode } from "../goalkeepers/types.ts"
import { sessionElo } from "./session-elo.ts"
import { entered, inGoal, match } from "./testing/matches.ts"
import type {
  EloMatch,
  EloParticipation,
  PlayerElo,
  SessionEloInput,
} from "./types.ts"

/** With 400 points between them, the favorite is expected to win 10 of 11. */
const ELO_1200_AND_1600 = elos({ x: 1200, y: 1600 })

function elos(eloOf: Record<string, number>): PlayerElo[] {
  return Object.entries(eloOf).map(([id, elo]) => ({ id, elo }))
}

function sessionOf(
  players: readonly PlayerElo[],
  matches: readonly EloMatch[],
  options: Partial<SessionEloInput> = {}
) {
  const changes = sessionElo({
    kFactor: 32,
    goalkeeperMode: "none",
    players,
    matches,
    ...options,
  })
  return {
    ids: changes.map(({ playerId }) => playerId),
    delta: (id: string) =>
      changes.find(({ playerId }) => playerId === id)?.delta,
    after: (id: string) =>
      changes.find(({ playerId }) => playerId === id)?.after,
  }
}

describe("sessionElo", () => {
  it("CALC-06: with equal ELO, a win gives half of K and a loss takes it", () => {
    expect(
      sessionElo({
        kFactor: 32,
        goalkeeperMode: "none",
        players: elos({ x: 1200, y: 1200 }),
        matches: [match("2-1", entered("A", "x"), entered("B", "y"))],
      })
    ).toEqual([
      { playerId: "x", before: 1200, delta: 16, after: 1216 },
      { playerId: "y", before: 1200, delta: -16, after: 1184 },
    ])
  })

  it.each([
    // 32 × (1 − 1/11) = 320/11
    ["the underdog wins", "1-0", 29.0909, 1229, 1571],
    // 32 × (1/2 − 1/11) = 144/11
    ["they draw", "1-1", 13.0909, 1213, 1587],
    // 32 × (0 − 1/11) = −32/11
    ["the favorite wins", "0-1", -2.9091, 1197, 1603],
  ])(
    "CALC-06: 1200 against 1600, %s",
    (_, goals, delta, underdog, favorite) => {
      const session = sessionOf(ELO_1200_AND_1600, [
        match(goals, entered("A", "x"), entered("B", "y")),
      ])

      expect(session.delta("x")).toBeCloseTo(delta, 4)
      expect(session.delta("y")).toBeCloseTo(-delta, 4)
      expect(session.after("x")).toBe(underdog)
      expect(session.after("y")).toBe(favorite)
    }
  )

  it("CALC-06: K comes from the session", () => {
    const session = sessionOf(
      elos({ x: 1200, y: 1200 }),
      [match("1-0", entered("A", "x"), entered("B", "y"))],
      { kFactor: 20 }
    )

    expect(session.after("x")).toBe(1210)
    expect(session.after("y")).toBe(1190)
  })

  it("RN-110: 5 against 4 compares each one with the average of the other team", () => {
    // Average of A: 6000 / 5 = 1200. Average of B: 6400 / 4 = 1600.
    const session = sessionOf(
      elos({
        ...{ p: 800, q: 1200, r: 1200, s: 1200, t: 1600 },
        ...{ u: 1200, v: 1200, w: 1600, z: 2400 },
      }),
      [match("1-0", entered("A", "pqrst"), entered("B", "uvwz"))]
    )

    // 800 against 1600: 32 × 100/101
    expect(session.delta("p")).toBeCloseTo(31.6832, 4)
    // 1200 against 1600: 32 × 10/11
    expect(session.delta("q")).toBeCloseTo(29.0909, 4)
    // 1600 against 1600: 32 × 1/2
    expect(session.delta("t")).toBe(16)
    // 1200 against 1200: −32 × 1/2
    expect(session.delta("u")).toBe(-16)
    // 1600 against 1200: −32 × 10/11
    expect(session.delta("w")).toBeCloseTo(-29.0909, 4)
    // 2400 against 1200: −32 × 1000/1001
    expect(session.delta("z")).toBeCloseTo(-31.968, 4)
  })

  it("RN-111: every match uses the ELO from the start of the session", () => {
    const win = match("1-0", entered("A", "x"), entered("B", "y"))
    const session = sessionOf(elos({ x: 1200, y: 1200 }), [win, win, win])

    // 3 × 16. Updating the ELO after each match would give less than 48.
    expect(session.after("x")).toBe(1248)
    expect(session.after("y")).toBe(1152)
  })

  it("CALC-07: rounds only once, after adding up the matches", () => {
    const loss = match("0-1", entered("A", "x"), entered("B", "y"))
    const session = sessionOf(
      ELO_1200_AND_1600,
      Array.from({ length: 6 }, () => loss)
    )

    // 6 × −32/11 = −17.4545. Rounding each match would give 6 × −3 = −18.
    expect(session.delta("x")).toBeCloseTo(-17.4545, 4)
    expect(session.after("x")).toBe(1183)
    expect(session.after("y")).toBe(1617)
  })

  it("CALC-07: an exact half rounds up, for who won and for who lost", () => {
    const session = sessionOf(
      elos({ x: 1200, y: 1200 }),
      [match("1-0", entered("A", "x"), entered("B", "y"))],
      { kFactor: 25 }
    )

    // 1200 + 12.5 and 1200 − 12.5
    expect(session.after("x")).toBe(1213)
    expect(session.after("y")).toBe(1188)
  })

  it("RN-112: who was substituted takes the whole match, like who came in", () => {
    const session = sessionOf(elos({ x: 1200, y: 1200, z: 2000 }), [
      match(
        "1-0",
        entered("A", "x"),
        entered("A", "z", 599),
        entered("B", "y")
      ),
    ])

    expect(session.delta("x")).toBe(16)
    // 2000 against 1200: 32 × 1/101
    expect(session.delta("z")).toBeCloseTo(0.3168, 4)
    // 1200 against (1200 + 2000) / 2 = 1600: −32 × 1/11
    expect(session.delta("y")).toBeCloseTo(-2.9091, 4)
  })

  it("RN-112: who left and came back counts once, also in the average", () => {
    const session = sessionOf(elos({ x: 1200, y: 1200, z: 2000 }), [
      match(
        "1-0",
        entered("A", "xz"),
        entered("A", "z", 300),
        entered("B", "y")
      ),
    ])

    expect(session.delta("z")).toBeCloseTo(0.3168, 4)
    expect(session.delta("y")).toBeCloseTo(-2.9091, 4)
  })

  it("RN-113: a draw in the first match is a draw for both teams", () => {
    const session = sessionOf(elos({ x: 1200, y: 1200 }), [
      match("0-0", entered("A", "x"), entered("B", "y")),
    ])

    expect(session.delta("x")).toBe(0)
    expect(session.delta("y")).toBe(0)
    expect(session.after("x")).toBe(1200)
  })

  it("RN-080: who played for both teams takes the result of the first one", () => {
    const session = sessionOf(elos({ x: 1600, y: 1200, z: 1200 }), [
      match(
        "1-0",
        entered("B", "x", 300),
        entered("A", "x"),
        entered("A", "y"),
        entered("B", "z")
      ),
    ])

    // x won, against z only: 32 × 1/11
    expect(session.delta("x")).toBeCloseTo(2.9091, 4)
    expect(session.delta("y")).toBe(16)
    // z lost to the average of x and y, 1400: −32 × 1 / (1 + 10^0.5)
    expect(session.delta("z")).toBeCloseTo(-7.688, 3)
  })

  describe("RN-116: the goalkeeper", () => {
    const players = elos({ x: 1200, y: 1200, g: 2000 })
    const withGoalkeeper = match(
      "1-0",
      entered("A", "x"),
      inGoal("A", "g"),
      entered("B", "y")
    )

    it("in `fixed`, is out of the ELO and of the average", () => {
      const session = sessionOf(players, [withGoalkeeper], {
        goalkeeperMode: "fixed",
      })

      expect(session.ids).toEqual(["x", "y"])
      expect(session.delta("y")).toBe(-16)
    })

    it.each(["per_team", "none"] as const)(
      "in `%s`, is in both, like a field player",
      (goalkeeperMode) => {
        const session = sessionOf(players, [withGoalkeeper], { goalkeeperMode })

        expect(session.ids).toEqual(["g", "x", "y"])
        expect(session.delta("g")).toBeCloseTo(0.3168, 4)
        expect(session.delta("y")).toBeCloseTo(-2.9091, 4)
      }
    )

    it("in `fixed`, who improvised in one match is out of that match only", () => {
      const session = sessionOf(
        players,
        [
          withGoalkeeper,
          match("1-0", entered("A", "g"), entered("B", "y")),
          match("1-0", entered("A", "x"), entered("B", "y")),
        ],
        { goalkeeperMode: "fixed" }
      )

      // Only the second match, 2000 against 1200.
      expect(session.delta("g")).toBeCloseTo(0.3168, 4)
      expect(session.delta("x")).toBe(32)
      // −16 − 0.3168 − 16
      expect(session.delta("y")).toBeCloseTo(-32.3168, 4)
    })

    it("in `fixed`, both goalkeepers of a change during the match are out", () => {
      const session = sessionOf(
        elos({ x: 1200, y: 1200, g: 2000, h: 2000 }),
        [
          match(
            "1-0",
            entered("A", "x"),
            inGoal("A", "g"),
            inGoal("A", "h", 300),
            entered("B", "y")
          ),
        ],
        { goalkeeperMode: "fixed" }
      )

      expect(session.ids).toEqual(["x", "y"])
      expect(session.delta("y")).toBe(-16)
    })

    it.each<[string, EloParticipation[][]]>([
      ["the line first", [entered("A", "g"), inGoal("A", "g", 300)]],
      ["the goal first", [inGoal("A", "g"), entered("A", "g", 300)]],
    ])(
      "in `fixed`, who played on the line and in the goal is a field player: %s",
      (_, stays) => {
        const session = sessionOf(
          players,
          [match("1-0", entered("A", "x"), ...stays, entered("B", "y"))],
          { goalkeeperMode: "fixed" }
        )

        expect(session.delta("g")).toBeCloseTo(0.3168, 4)
        expect(session.delta("y")).toBeCloseTo(-2.9091, 4)
      }
    )
  })

  it("RN-080 RN-116: in `fixed`, who left the goal of a team for the line of the other takes the result of the first one", () => {
    const session = sessionOf(
      elos({ x: 1200, y: 1200, g: 2000 }),
      [
        match(
          "1-0",
          entered("A", "x"),
          inGoal("A", "g"),
          entered("B", "g", 300),
          entered("B", "y")
        ),
      ],
      { goalkeeperMode: "fixed" }
    )

    // g won with A, 2000 against 1200: 32 × 1/101
    expect(session.delta("g")).toBeCloseTo(0.3168, 4)
    // x faced only y
    expect(session.delta("x")).toBe(16)
    // y lost to the average of x and g, 1600: −32 × 1/11
    expect(session.delta("y")).toBeCloseTo(-2.9091, 4)
  })

  it("RN-110: a match without an opponent that counts changes nobody's ELO", () => {
    const session = sessionOf(
      elos({ x: 1200, g: 2000 }),
      [match("3-0", entered("A", "x"), inGoal("B", "g"))],
      { goalkeeperMode: "fixed" }
    )

    expect(session.ids).toEqual(["x"])
    expect(session.delta("x")).toBe(0)
    expect(session.after("x")).toBe(1200)
  })

  it("leaves out who did not play", () => {
    expect(
      sessionOf(elos({ x: 1200, y: 1200, z: 1200 }), [
        match("1-0", entered("A", "x"), entered("B", "y")),
      ]).ids
    ).toEqual(["x", "y"])
    expect(sessionOf(elos({ x: 1200 }), []).ids).toEqual([])
  })

  it("CALC-07: never gives a negative zero", () => {
    const [x] = sessionElo({
      kFactor: 32,
      goalkeeperMode: "none",
      players: elos({ x: -0, y: 800 }),
      matches: [match("0-1", entered("A", "x"), entered("B", "y"))],
    })

    // −32 × 1/101 rounds to zero.
    expect(x.delta).toBeCloseTo(-0.3168, 4)
    expect(x.before).toBe(0)
    expect(x.after).toBe(0)
  })

  it("the order of the data changes nothing, not even the last decimal, but for the stays of each player", () => {
    const random = seededRandom(110)
    const ids = [..."pqrstuvw"]
    for (let night = 0; night < 300; night++) {
      const players = ids.map((id) => ({
        id,
        elo: 1000 + random.below(5000) / 7,
      }))
      const stays = () =>
        ids.flatMap((id) =>
          Array.from({ length: 1 + random.below(2) }, () =>
            (random.below(4) === 0 ? inGoal : entered)(
              "AB"[random.below(2)],
              id,
              random.below(2)
            )
          )
        )
      const matches = Array.from({ length: 5 }, () =>
        match(
          `${String(random.below(3))}-${String(random.below(3))}`,
          ...stays()
        )
      )
      const input = {
        kFactor: 32,
        goalkeeperMode: (["fixed", "per_team", "none"] as const)[
          random.below(3)
        ],
      }

      expect(
        sessionElo({
          ...input,
          players: random.shuffle(players),
          matches: random.shuffle(matches).map((one) => ({
            ...one,
            participations: random
              .shuffle(ids)
              .flatMap((id) =>
                one.participations.filter(({ playerId }) => playerId === id)
              ),
          })),
        })
      ).toEqual(sessionElo({ ...input, players, matches }))
    }
  })

  const VALID_MATCH = match("1-0", entered("A", "x"), entered("B", "y"))

  it.each<[string, Partial<SessionEloInput>]>([
    ["K of zero", { kFactor: 0 }],
    ["a negative K", { kFactor: -32 }],
    ["an infinite K", { kFactor: Infinity }],
    ["K that is not a number", { kFactor: NaN }],
    [
      "an unknown goalkeeper mode",
      { goalkeeperMode: "rotating" as GoalkeeperMode },
    ],
    ["an ELO that is not a number", { players: elos({ x: NaN, y: 1200 }) }],
    ["an infinite ELO", { players: elos({ x: Infinity, y: 1200 }) }],
    ["ELOs that overflow", { players: elos({ x: 1e308, y: 1e308 }) }],
    [
      "a repeated player",
      { players: [...ELO_1200_AND_1600, { id: "x", elo: 1 }] },
    ],
    ["a participant without ELO", { players: elos({ x: 1200 }) }],
    [
      "a goalkeeper without ELO, even out of the ELO",
      {
        goalkeeperMode: "fixed",
        matches: [match("1-0", entered("A", "x"), inGoal("B", "g"))],
      },
    ],
    ["a team against itself", { matches: [{ ...VALID_MATCH, teamBId: "A" }] }],
    ["negative goals", { matches: [{ ...VALID_MATCH, goalsA: -1 }] }],
    ["broken goals", { matches: [{ ...VALID_MATCH, goalsB: 0.5 }] }],
    ["a team out of the match", { matches: [match("1-0", entered("C", "x"))] }],
    ["a negative entry", { matches: [match("1-0", entered("A", "x", -1))] }],
    ["a broken entry", { matches: [match("1-0", entered("A", "x", 0.5))] }],
  ])("rejects %s", (_, malformed) => {
    expect(() =>
      sessionElo({
        kFactor: 32,
        goalkeeperMode: "none",
        players: ELO_1200_AND_1600,
        matches: [VALID_MATCH],
        ...malformed,
      })
    ).toThrow(RangeError)
  })
})
