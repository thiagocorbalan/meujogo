import { describe, expect, it } from "vitest"
import { drawTeams } from "./draw-teams.ts"
import {
  allowedKeys,
  divisionKey,
  rankedDivisionsOfSizes,
} from "./testing/divisions.ts"
import { MANY_DRAWS } from "./testing/many-draws.ts"
import { idsOf, player, roster } from "./testing/players.ts"
import type { DrawInput, DrawPlayer } from "./types.ts"

type Input = DrawInput<DrawPlayer>

function distribute(
  input: Pick<Input, "players" | "teamCount" | "playersPerTeam" | "seed"> &
    Partial<Input>
) {
  const { teams, queue, repeated } = drawTeams({
    mode: "balanced",
    leftovers: "distribute",
    ...input,
  })
  const players = teams.map((team) => team.players)
  return {
    ids: players.map(idsOf),
    sizes: players.map((team) => team.length),
    key: divisionKey(players),
    queue,
    repeated,
  }
}

function descending(sizes: readonly number[]): number[] {
  return [...sizes].sort((one, other) => other - one)
}

const CASES = [
  { confirmed: 9, teamCount: 2, playersPerTeam: 4, sizes: [5, 4] },
  { confirmed: 10, teamCount: 2, playersPerTeam: 4, sizes: [5, 5] },
  { confirmed: 11, teamCount: 2, playersPerTeam: 4, sizes: [6, 5] },
  { confirmed: 14, teamCount: 3, playersPerTeam: 4, sizes: [5, 5, 4] },
  { confirmed: 14, teamCount: 2, playersPerTeam: 4, sizes: [7, 7] },
  { confirmed: 3, teamCount: 2, playersPerTeam: 1, sizes: [2, 1] },
]

describe.each(["random", "balanced"] as const)(
  "drawTeams distributing leftovers in %s mode",
  MANY_DRAWS,
  (mode) => {
    it.each(CASES)(
      "RN-095: $confirmed players in $teamCount teams of at least $playersPerTeam all play, in teams of $sizes",
      ({ confirmed, teamCount, playersPerTeam, sizes }) => {
        const players = roster(confirmed)
        for (let seed = 0; seed < 5; seed++) {
          const draw = distribute({
            mode,
            players,
            teamCount,
            playersPerTeam,
            seed,
          })

          expect(descending(draw.sizes)).toEqual(sizes)
          expect(draw.ids.flat().sort()).toEqual(idsOf(players).sort())
          expect(draw.queue).toEqual([])
        }
      }
    )

    it("RN-095: the seed draws which teams get 1 more", () => {
      const places = new Set(
        Array.from({ length: 20 }, (_, seed) =>
          distribute({
            mode,
            players: roster(7),
            teamCount: 3,
            playersPerTeam: 2,
            seed,
          }).sizes.indexOf(3)
        )
      )

      expect(places).toEqual(new Set([0, 1, 2]))
    })

    it("RN-095: without leftovers, the draw is the same as with a queue", () => {
      const input = {
        mode,
        players: roster(15),
        teamCount: 3,
        playersPerTeam: 5,
        seed: 6,
      }

      expect(drawTeams({ ...input, leftovers: "distribute" })).toEqual(
        drawTeams(input)
      )
    })

    it("RN-095: the same seed repeats the draw", () => {
      const input = {
        mode,
        players: roster(14),
        teamCount: 3,
        playersPerTeam: 4,
        seed: 2027,
      }

      expect(distribute(input)).toEqual(distribute(input))
    })

    it("RN-095: rejects players below the minimum and an unknown policy", () => {
      const input = {
        mode,
        players: roster(7),
        teamCount: 2,
        playersPerTeam: 4,
        seed: 1,
      }

      expect(() => distribute(input)).toThrow(RangeError)
      expect(() =>
        distribute({
          ...input,
          players: roster(9),
          leftovers: "bench" as "queue",
        })
      ).toThrow(RangeError)
    })
  }
)

const SMALL_CASES = [
  { confirmed: 5, teamCount: 2, sizes: [3, 2] },
  { confirmed: 7, teamCount: 3, sizes: [3, 2, 2] },
  { confirmed: 9, teamCount: 2, sizes: [5, 4] },
  { confirmed: 10, teamCount: 3, sizes: [4, 3, 3] },
  { confirmed: 11, teamCount: 2, sizes: [6, 5] },
  { confirmed: 11, teamCount: 3, sizes: [4, 4, 3] },
]

describe("drawTeams distributing leftovers by balance", MANY_DRAWS, () => {
  it.each(SMALL_CASES)(
    "RN-095 CALC-10: $confirmed players in teams of $sizes cost at most 1.05 times the lowest of all divisions",
    ({ confirmed, teamCount, sizes }) => {
      for (let variant = 0; variant < 3; variant++) {
        const players = roster(confirmed, variant)
        const ranked = rankedDivisionsOfSizes(players, sizes)
        const { key } = distribute({
          players,
          teamCount,
          playersPerTeam: Math.min(...sizes),
          seed: variant,
        })

        expect(allowedKeys(ranked)).toContain(key)
      }
    }
  )

  it.each(SMALL_CASES)(
    "RN-219 CALC-10: $confirmed players in teams of $sizes avoid the previous division and take the next best",
    ({ confirmed, teamCount, sizes }) => {
      const players = roster(confirmed, 1)
      const ranked = rankedDivisionsOfSizes(players, sizes)
      for (const previous of [
        ranked[0],
        ranked[1],
        ranked[ranked.length - 1],
      ]) {
        const { key, repeated } = distribute({
          players,
          teamCount,
          playersPerTeam: Math.min(...sizes),
          seed: 3,
          previousTeams: previous.ids,
        })

        expect(allowedKeys(ranked, previous.key)).toContain(key)
        expect(repeated).toBe(false)
      }
    }
  )

  it("RN-219: 3 players in 2 teams of at least 1 always have another division", () => {
    for (let seed = 0; seed < 6; seed++) {
      const { key, repeated } = distribute({
        players: roster(3),
        teamCount: 2,
        playersPerTeam: 1,
        seed,
        previousTeams: [["p2", "p0"], ["p1"]],
      })

      expect(key).not.toBe("p0,p2|p1")
      expect(repeated).toBe(false)
    }
  })

  it("RN-219: 1 against 1 without leftovers repeats and says so", () => {
    const { repeated } = distribute({
      players: roster(2),
      teamCount: 2,
      playersPerTeam: 1,
      seed: 1,
      previousTeams: [["p0"], ["p1"]],
    })

    expect(repeated).toBe(true)
  })

  it("RN-219: previous teams of other sizes restrict nothing", () => {
    const input = {
      players: roster(9),
      teamCount: 2,
      playersPerTeam: 4,
      seed: 4,
    }
    const first = distribute(input)
    const [one, other] = first.ids
    const previousTeams = [[...one, ...other.slice(0, 2)], other.slice(2)]

    expect(distribute({ ...input, previousTeams })).toEqual(first)
  })

  it("RN-095 CALC-10: the larger team does not collect the weaker players", () => {
    // By sum, 3 medium players would match 2 strong ones.
    const players = [
      ...["medium1", "medium2", "medium3"].map((id) => player(id)),
      ...["strong1", "strong2"].map((id) => player(id, { skill: "high" })),
    ]
    for (let seed = 0; seed < 8; seed++) {
      const { ids } = distribute({
        players,
        teamCount: 2,
        playersPerTeam: 2,
        seed,
      })

      for (const team of ids) {
        expect(team.filter((id) => id.startsWith("strong"))).toHaveLength(1)
      }
    }
  })
})
