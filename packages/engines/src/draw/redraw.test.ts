import { describe, expect, it } from "vitest"
import { drawTeams } from "./draw-teams.ts"
import { imbalanceCost } from "./imbalance-cost.ts"
import {
  allowedKeys,
  COST_ROUNDING,
  divisionKey,
  nearLimit,
  rankedDivisions,
} from "./testing/divisions.ts"
import { MANY_DRAWS } from "./testing/many-draws.ts"
import { idsOf, player, roster } from "./testing/players.ts"
import type { DrawInput, DrawPlayer, DrawWeights } from "./types.ts"

const ONLY_ELO: DrawWeights = {
  elo: 1,
  skill: 0,
  pace: 0,
  goals: 0,
  position: 0,
}

/**
 * Players a to d, 2 a side: by ELO alone, "a,b|c,d" costs 0.5 and each of the
 * other two divisions costs as many times that as asked.
 */
function fourPlayers(acOverBd: number, adOverBc: number): DrawPlayer[] {
  const [ab, ac, ad] = [100, 100 * acOverBd, 100 * adOverBc]
  return [
    player("a", { elo: 1000 + (ab + ac) / 2 }),
    player("b", { elo: 1000 + (ab + ad) / 2 }),
    player("c", { elo: 1000 + (ac + ad) / 2 }),
    player("d", { elo: 1000 }),
  ]
}

function keysOfManySeeds(
  players: DrawPlayer[],
  previousTeams?: string[][]
): Set<string> {
  return new Set(
    Array.from(
      { length: 16 },
      (_, seed) =>
        balanced({
          players,
          teamCount: 2,
          playersPerTeam: 2,
          seed,
          weights: ONLY_ELO,
          previousTeams,
        }).key
    )
  )
}

type Input = DrawInput<DrawPlayer>

function balanced(
  input: Pick<Input, "players" | "teamCount" | "playersPerTeam" | "seed"> &
    Partial<Input>
) {
  const { teams, queue, repeated } = drawTeams({ mode: "balanced", ...input })
  const players = teams.map((team) => team.players)
  return {
    players,
    ids: players.map(idsOf),
    key: divisionKey(players),
    queue: idsOf(queue),
    repeated,
  }
}

describe("drawTeams again in balanced mode", MANY_DRAWS, () => {
  it.each([
    { teamCount: 2, playersPerTeam: 2 },
    { teamCount: 2, playersPerTeam: 3 },
    { teamCount: 2, playersPerTeam: 5 },
    { teamCount: 3, playersPerTeam: 3 },
  ])(
    "RN-219 CALC-10: $teamCount teams of $playersPerTeam avoid the previous division and take the next best",
    ({ teamCount, playersPerTeam }) => {
      for (let variant = 0; variant < 4; variant++) {
        const players = roster(teamCount * playersPerTeam, variant)
        const ranked = rankedDivisions(players, playersPerTeam)
        const previousOnes = [ranked[0], ranked[1], ranked[ranked.length - 1]]
        for (const previous of previousOnes) {
          const { key, repeated } = balanced({
            players,
            teamCount,
            playersPerTeam,
            seed: variant,
            previousTeams: previous.ids,
          })

          expect(key).not.toBe(previous.key)
          expect(allowedKeys(ranked, previous.key)).toContain(key)
          expect(repeated).toBe(false)
        }
      }
    }
  )

  it("RN-219 CALC-10: a single division within 1.05 gives way to the next best, even past 1.05", () => {
    const players = roster(10, 1)
    const [lowest, next, third] = rankedDivisions(players, 5)

    expect(next.cost).toBeGreaterThan(nearLimit(lowest.cost))
    expect(third.cost).toBeGreaterThan(next.cost + COST_ROUNDING)
    for (let seed = 0; seed < 4; seed++) {
      const { key } = balanced({
        players,
        teamCount: 2,
        playersPerTeam: 5,
        seed,
        previousTeams: lowest.ids,
      })
      expect(key).toBe(next.key)
    }
  })

  it("RN-219 CALC-10: a cost of 1.04 times the lowest takes part in the draw, and 1.06 does not", () => {
    expect(keysOfManySeeds(fourPlayers(1.04, 4))).toEqual(
      new Set(["a,b|c,d", "a,c|b,d"])
    )
    expect(keysOfManySeeds(fourPlayers(1.06, 4))).toEqual(new Set(["a,b|c,d"]))
  })

  it.each([
    { ac: 1.02, ad: 1.04, drawn: ["a,c|b,d", "a,d|b,c"] },
    { ac: 1.04, ad: 1.08, drawn: ["a,c|b,d"] },
    { ac: 2, ad: 2, drawn: ["a,c|b,d", "a,d|b,c"] },
    // Costs this close differ only by rounding, so they are a tie.
    { ac: 2, ad: 2 + 1e-9, drawn: ["a,c|b,d", "a,d|b,c"] },
    { ac: 2, ad: 2.04, drawn: ["a,c|b,d"] },
  ])(
    "RN-219 CALC-10: with the lowest cost avoided, others of $ac and $ad times it leave $drawn",
    ({ ac, ad, drawn }) => {
      const previousTeams = [
        ["a", "b"],
        ["c", "d"],
      ]

      expect(keysOfManySeeds(fourPlayers(ac, ad), previousTeams)).toEqual(
        new Set(drawn)
      )
    }
  )

  it("RN-219: a full tie avoids the previous division among countless equals", () => {
    const players = Array.from({ length: 16 }, (_, index) =>
      player(String(index))
    )
    const input = { players, teamCount: 2, playersPerTeam: 8 }
    const first = balanced({ ...input, seed: 1 })
    const again = [1, 2, 3].map((seed) =>
      balanced({ ...input, seed, previousTeams: first.ids })
    )

    expect(new Set(again.map(({ key }) => key)).size).toBe(3)
    for (const { key, players: teams } of again) {
      expect(key).not.toBe(first.key)
      expect(imbalanceCost(teams)).toBe(0)
    }
  })

  it("RN-219: the order of the previous teams and of their players does not matter", () => {
    const input = {
      players: roster(10, 1),
      teamCount: 2,
      playersPerTeam: 5,
      seed: 3,
    }
    const { ids } = balanced(input)
    const turned = ids.map((team) => [...team].reverse()).reverse()

    expect(balanced({ ...input, previousTeams: turned })).toEqual(
      balanced({ ...input, previousTeams: ids })
    )
  })

  it("RN-219: after a swap by hand, the swapped division stays out and the original may return", () => {
    // Only one division is within 1.05, so the original has to return.
    const input = {
      players: roster(10, 1),
      teamCount: 2,
      playersPerTeam: 5,
      seed: 1,
    }
    const original = balanced(input)
    const [[one, ...first], [other, ...second]] = original.ids
    const previousTeams = [
      [other, ...first],
      [one, ...second],
    ]

    expect(balanced({ ...input, previousTeams }).key).toBe(original.key)
  })

  it("RN-219: an extra empty team leaves the previous division the same, and it stays out", () => {
    const input = {
      players: roster(10, 1),
      teamCount: 2,
      playersPerTeam: 5,
      seed: 1,
    }
    const first = balanced(input)
    const again = balanced({ ...input, previousTeams: [...first.ids, []] })

    expect(again.key).not.toBe(first.key)
  })

  it("RN-219: more previous teams than the draw has now restrict nothing", () => {
    const input = {
      players: ["t0", "t1", "t2", "t3"].map((id) => player(id)),
      teamCount: 2,
      playersPerTeam: 2,
      seed: 1,
    }
    const previousTeams = [
      ["t0", "t1"],
      ["t2", "x"],
      ["t3", "y"],
    ]

    expect(balanced({ ...input, previousTeams })).toEqual(balanced(input))
  })

  it("RN-219: only the last division is avoided", () => {
    const input = {
      players: roster(10, 1),
      teamCount: 2,
      playersPerTeam: 5,
    }
    const first = balanced({ ...input, seed: 1 })
    const second = balanced({ ...input, seed: 2, previousTeams: first.ids })
    const third = balanced({ ...input, seed: 3, previousTeams: second.ids })

    expect(second.key).not.toBe(first.key)
    expect(third.key).toBe(first.key)
  })

  it.each<[string, (teams: string[][], queue: string[]) => string[][]]>([
    ["teams of different sizes", ([a, b, c]) => [[...a, b[0]], b.slice(1), c]],
    ["an empty team", ([a, b, c]) => [[...a, ...b], [], c]],
    [
      "someone from the queue",
      ([a, b, c], queue) => [[queue[0], ...a.slice(1)], b, c],
    ],
    [
      "someone no longer confirmed",
      ([a, b, c]) => [["gone", ...a.slice(1)], b, c],
    ],
    ["no teams", () => []],
  ])(
    "RN-219: previous teams with %s are valid and restrict nothing",
    (_, change) => {
      const input = {
        players: roster(11),
        teamCount: 3,
        playersPerTeam: 3,
        seed: 5,
      }
      const first = balanced(input)
      const previousTeams = change(first.ids, first.queue)

      expect(balanced({ ...input, previousTeams })).toEqual(first)
    }
  )

  it("RN-219: the same seed keeps the queue and changes the teams, and another seed draws a new queue", () => {
    const input = { players: roster(14), teamCount: 2, playersPerTeam: 5 }
    const first = balanced({ ...input, seed: 7 })
    const previousTeams = first.ids
    const again = balanced({ ...input, seed: 7, previousTeams })
    const queues = [8, 9, 10].map((seed) =>
      balanced({ ...input, seed, previousTeams })
        .queue.sort()
        .join()
    )

    expect(again.queue).toEqual(first.queue)
    expect(again.key).not.toBe(first.key)
    expect(new Set([...queues, first.queue.sort().join()]).size).toBe(4)
  })

  it("RN-219: the same seed and previous teams repeat the result and leave the input alone", () => {
    const input = {
      players: roster(20),
      teamCount: 3,
      playersPerTeam: 5,
      seed: 2027,
    }
    const previousTeams = Object.freeze(
      balanced(input).ids.map((team) => Object.freeze(team))
    )

    expect(balanced({ ...input, previousTeams })).toEqual(
      balanced({ ...input, previousTeams })
    )
  })

  it("RN-219: teams of 1 without a queue repeat and say so", () => {
    for (let seed = 0; seed < 3; seed++) {
      const { key, repeated } = balanced({
        players: roster(3),
        teamCount: 3,
        playersPerTeam: 1,
        seed,
        previousTeams: [["p2"], ["p0"], ["p1"]],
      })

      expect(key).toBe("p0|p1|p2")
      expect(repeated).toBe(true)
    }
  })

  it("RN-219: teams of 1 without a queue do not repeat teams changed by hand", () => {
    const { repeated } = balanced({
      players: roster(2),
      teamCount: 2,
      playersPerTeam: 1,
      seed: 1,
      previousTeams: [["p0", "p1"], []],
    })

    expect(repeated).toBe(false)
  })

  it("RN-219: teams of 1 with a queue always change who plays", () => {
    const input = { players: roster(3), teamCount: 2, playersPerTeam: 1 }
    const keys = new Set<string>()
    for (let seed = 0; seed < 24; seed++) {
      const draw = balanced({
        ...input,
        seed,
        previousTeams: [["p1"], ["p0"]],
      })

      expect(draw.repeated).toBe(false)
      expect([...draw.ids.flat(), ...draw.queue].sort()).toEqual([
        "p0",
        "p1",
        "p2",
      ])
      keys.add(draw.key)
    }

    expect(keys).toEqual(new Set(["p0|p2", "p1|p2"]))
  })
})

describe("drawTeams again in any mode", () => {
  it("RN-219: the random mode ignores the previous teams", () => {
    for (let seed = 0; seed < 20; seed++) {
      const input = {
        mode: "random" as const,
        players: roster(2),
        teamCount: 2,
        playersPerTeam: 1,
        seed,
      }
      const first = drawTeams(input)
      const previousTeams = first.teams.map((team) => idsOf(team.players))

      expect(first.repeated).toBe(false)
      expect(drawTeams({ ...input, previousTeams })).toEqual(first)
    }
  })

  it.each(["random", "balanced"] as const)(
    "RN-219: the %s mode rejects previous ids that are repeated or not text",
    (mode) => {
      const input = {
        mode,
        players: roster(4),
        teamCount: 2,
        playersPerTeam: 2,
        seed: 1,
      }
      const invalid = [
        [["p0", "p0"], ["p1"]],
        [["p0", "p1"], ["p0"]],
        [["gone"], ["gone"]],
        [[7 as unknown as string], ["p1"]],
        [[undefined as unknown as string], ["p1"]],
      ]

      for (const previousTeams of invalid) {
        const draw = () => drawTeams({ ...input, previousTeams })
        expect(draw).toThrow(RangeError)
        expect(draw).toThrow("previousTeams")
      }
    }
  )
})
