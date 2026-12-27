import { describe, expect, it } from "vitest"
import { drawTeams } from "./draw-teams.ts"
import { DEFAULT_DRAW_WEIGHTS, imbalanceCost } from "./imbalance-cost.ts"
import { allDivisions, divisionKey } from "./testing/divisions.ts"
import { MANY_DRAWS } from "./testing/many-draws.ts"
import { idsOf, player, roster } from "./testing/players.ts"
import type { DrawPlayer, DrawWeights } from "./types.ts"

const ROUNDING = 1e-6
const TIMED_ATTEMPTS = 6

function balancedTeams(
  players: readonly DrawPlayer[],
  teamCount: number,
  seed: number,
  weights?: DrawWeights
): DrawPlayer[][] {
  return drawTeams({
    mode: "balanced",
    players,
    teamCount,
    playersPerTeam: Math.floor(players.length / teamCount),
    seed,
    weights,
  }).teams.map((team) => team.players)
}

function nearDivisions(
  players: readonly DrawPlayer[],
  playersPerTeam: number,
  weights?: DrawWeights
): Set<string> {
  const costs = allDivisions(players, playersPerTeam).map(
    (teams) => [divisionKey(teams), imbalanceCost(teams, weights)] as const
  )
  const lowest = Math.min(...costs.map(([, cost]) => cost))
  return new Set(
    costs
      .filter(([, cost]) => cost <= lowest * 1.05 + ROUNDING)
      .map(([key]) => key)
  )
}

function timeInMs(run: () => void): number {
  const start = Date.now()
  run()
  return Date.now() - start
}

/** Plain work that takes close to 25 ms on an idle machine. */
function fixedWork(): void {
  const items = roster(20)
  let total = 0
  for (let round = 0; round < 1_000_000; round++) {
    for (const item of items) total += Math.abs(item.elo - (round % 401))
  }
  if (total === 0) throw new Error("the work must not be optimized away")
}

describe("drawTeams in balanced mode", MANY_DRAWS, () => {
  it.each([
    { teamCount: 2, playersPerTeam: 3 },
    { teamCount: 2, playersPerTeam: 5 },
    { teamCount: 2, playersPerTeam: 6 },
    { teamCount: 3, playersPerTeam: 3 },
    { teamCount: 4, playersPerTeam: 2 },
  ])(
    "RN-044 CALC-10: $teamCount teams of $playersPerTeam cost at most 1.05 times the lowest of all divisions",
    ({ teamCount, playersPerTeam }) => {
      for (let variant = 0; variant < 3; variant++) {
        const players = roster(teamCount * playersPerTeam, variant)
        const near = nearDivisions(players, playersPerTeam)
        expect(near).toContain(
          divisionKey(balancedTeams(players, teamCount, variant))
        )
      }
    }
  )

  it("RN-044 CALC-10: the weights received decide the division", () => {
    const players = roster(10, 2)
    const weights = { elo: 0, skill: 0, pace: 0, goals: 5, position: 0 }
    const near = nearDivisions(players, 5, weights)

    for (let seed = 0; seed < 3; seed++) {
      expect(near).toContain(
        divisionKey(balancedTeams(players, 2, seed, weights))
      )
    }
  })

  it("RN-219: seeds spread evenly over every division close to the lowest cost", () => {
    // The two strong players must split, which leaves 2 of the 3 divisions.
    const players = [
      player("ace", { elo: 1600, skill: "high" }),
      player("star", { elo: 1600, skill: "high" }),
      player("a"),
      player("b"),
    ]
    const near = nearDivisions(players, 2)
    const times = new Map<string, number>()
    for (let seed = 0; seed < 24; seed++) {
      const key = divisionKey(balancedTeams(players, 2, seed))
      times.set(key, (times.get(key) ?? 0) + 1)
    }

    // 12 each, with a deviation close to 2.
    expect(near.size).toBe(2)
    expect(new Set(times.keys())).toEqual(near)
    for (const count of times.values()) expect(count).toBeGreaterThan(4)
  })

  it("RN-044 RN-219: different seeds give 3 teams of 5 different divisions within 1.05 of the lowest cost", () => {
    // Too many divisions to list on every run: all 126126 were costed once.
    const lowest = 1.942
    const players = roster(15)
    const draws = Array.from({ length: 3 }, (_, seed) =>
      balancedTeams(players, 3, seed)
    )

    expect(new Set(draws.map(divisionKey)).size).toBeGreaterThan(1)
    for (const teams of draws) {
      expect(imbalanceCost(teams)).toBeLessThanOrEqual(lowest * 1.05 + ROUNDING)
    }
  })

  it("RN-044 CALC-10: 6 teams of 3 reach a cost that random divisions miss", () => {
    // Random divisions alone, thousands of them, stay at 4.27 with this seed.
    const lowestKnown = 1.8
    const teams = balancedTeams(roster(18), 6, 8)

    expect(imbalanceCost(teams)).toBeLessThanOrEqual(
      lowestKnown * 1.05 + ROUNDING
    )
  })

  it("RN-219: the strongest team does not always come first", () => {
    const players = [player("ace", { elo: 1900 }), ...roster(9)]
    const places = new Set(
      Array.from({ length: 6 }, (_, seed) =>
        balancedTeams(players, 2, seed).findIndex((team) =>
          idsOf(team).includes("ace")
        )
      )
    )

    expect(places).toEqual(new Set([0, 1]))
  })

  it("RN-044 RN-218: the two best and the top scorer do not end up together in 2 teams", () => {
    const players = [
      player("best", { elo: 1420, skill: "high", goalsPerMatch: 0.6 }),
      player("second", { elo: 1390, skill: "high", goalsPerMatch: 0.5 }),
      player("scorer", {
        elo: 1310,
        skill: "high",
        fieldPosition: "attack",
        goalsPerMatch: 1.8,
      }),
      player("d", { elo: 1250, fieldPosition: "defense", goalsPerMatch: 0.1 }),
      player("e", { elo: 1230, pace: "fast", goalsPerMatch: 0.4 }),
      player("f", { elo: 1200, fieldPosition: "attack", goalsPerMatch: 0.7 }),
      player("g", { elo: 1180, fieldPosition: "defense", pace: "slow" }),
      player("h", { elo: 1150, goalsPerMatch: 0.2 }),
      player("i", { elo: 1120, skill: "low", goalsPerMatch: 0.3 }),
      player("j", { elo: 1080, skill: "low", pace: "slow" }),
    ]

    for (let seed = 0; seed < 6; seed++) {
      for (const team of balancedTeams(players, 2, seed)) {
        expect(idsOf(team)).not.toEqual(
          expect.arrayContaining(["best", "second", "scorer"])
        )
      }
    }
  })

  it("RN-218: goals alone keep the top scorer away from the two best", () => {
    // Without goals, only one side adds up to half of the ELO: the two best,
    // the scorer, low and lower.
    const players = [
      player("best", { elo: 1400, goalsPerMatch: 0.5 }),
      player("second", { elo: 1370, goalsPerMatch: 0.5 }),
      player("scorer", { elo: 1230, goalsPerMatch: 1.5 }),
      player("low", { elo: 1050 }),
      player("lower", { elo: 950 }),
      ...["a", "b", "c", "d", "e"].map((id) => player(id)),
    ]
    const drawsTogether = (weights: DrawWeights) =>
      [1, 2].filter((seed) =>
        balancedTeams(players, 2, seed, weights).some((team) =>
          ["best", "second", "scorer"].every((id) => idsOf(team).includes(id))
        )
      ).length

    expect(drawsTogether(DEFAULT_DRAW_WEIGHTS)).toBe(0)
    expect(drawsTogether({ ...DEFAULT_DRAW_WEIGHTS, goals: 0 })).toBe(2)
  })

  it("RN-219 CALC-10: 10 players with a single division within 1.05 repeat it on every seed", () => {
    const players = roster(10, 1)
    const near = nearDivisions(players, 5)
    const drawn = Array.from({ length: 5 }, (_, seed) =>
      divisionKey(balancedTeams(players, 2, seed))
    )

    expect(near.size).toBe(1)
    expect(new Set(drawn)).toEqual(near)
  })

  it("RN-044 RN-215: three defense players do not end up together when they can split", () => {
    for (let variant = 0; variant < 4; variant++) {
      const players = roster(10, variant).map((item, index) => ({
        ...item,
        fieldPosition:
          index < 3
            ? ("defense" as const)
            : index % 2 === 0
              ? ("midfield" as const)
              : ("attack" as const),
      }))
      for (const team of balancedTeams(players, 2, variant)) {
        expect(
          team.filter(({ fieldPosition }) => fieldPosition === "defense").length
        ).toBeLessThan(3)
      }
    }
  })

  it("RN-219: a full tie draws different divisions, all of cost 0", () => {
    const players = Array.from({ length: 16 }, (_, index) =>
      player(String(index))
    )
    const draws = [1, 2].map((seed) => balancedTeams(players, 2, seed))

    expect(new Set(draws.map(divisionKey)).size).toBe(2)
    for (const teams of draws) expect(imbalanceCost(teams)).toBe(0)
  })

  it("CALC-10: weights of 0 still draw teams", () => {
    const weights = { elo: 0, skill: 0, pace: 0, goals: 0, position: 0 }
    const draws = [1, 2, 3].map((seed) =>
      divisionKey(balancedTeams(roster(15), 3, seed, weights))
    )

    expect(new Set(draws).size).toBe(3)
  })

  it.each([1e-12, 1e300])(
    "CALC-10: weights of %d in every part balance like weights of 1",
    (weight) => {
      const players = roster(10, 1)
      const near = nearDivisions(players, 5)
      const weights = {
        elo: weight,
        skill: weight,
        pace: weight,
        goals: weight,
        position: weight,
      }

      for (let seed = 0; seed < 3; seed++) {
        expect(near).toContain(
          divisionKey(balancedTeams(players, 2, seed, weights))
        )
      }
    }
  )

  it("CALC-10: extreme finite values still draw teams", () => {
    const players = roster(10).map((item, index) => ({
      ...item,
      elo: index % 2 === 0 ? 1e306 : -1e306,
    }))
    const weights = { ...DEFAULT_DRAW_WEIGHTS, elo: Number.MAX_VALUE }

    expect(balancedTeams(players, 2, 1, weights).flat()).toHaveLength(10)
  })

  it.each([
    { draw: "first", again: false },
    { draw: "second", again: true },
  ])(
    "RN-044 RN-219: a $draw draw of 3 teams of 5 from 20 players takes under 200 ms on an idle machine",
    ({ again }) => {
      // Weighed against fixed work done right after, so that a busy machine
      // slows both: 8 times 25 ms. Tries again only while over the limit.
      let lowestRatio = Number.POSITIVE_INFINITY
      for (let seed = 0; seed < TIMED_ATTEMPTS && lowestRatio >= 8; seed++) {
        const input = {
          mode: "balanced" as const,
          players: roster(20),
          teamCount: 3,
          playersPerTeam: 5,
          seed,
        }
        const previousTeams = again
          ? drawTeams(input).teams.map((team) => idsOf(team.players))
          : undefined
        const draw = timeInMs(() => drawTeams({ ...input, previousTeams }))
        lowestRatio = Math.min(lowestRatio, draw / timeInMs(fixedWork))
      }

      expect(lowestRatio).toBeLessThan(8)
    }
  )
})
