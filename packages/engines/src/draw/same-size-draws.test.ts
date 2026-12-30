import { describe, expect, it } from "vitest"
import { drawTeams } from "./draw-teams.ts"
import { imbalanceCost } from "./imbalance-cost.ts"
import { MANY_DRAWS } from "./testing/many-draws.ts"
import { idsOf, roster } from "./testing/players.ts"
import type { DrawInput, DrawPlayer } from "./types.ts"

const SEEDS = [0, 1, 2, 42, -7, 2 ** 40]

const SIZES = [
  { teamCount: 2, playersPerTeam: 1, confirmed: 3 },
  { teamCount: 2, playersPerTeam: 5, confirmed: 10 },
  { teamCount: 2, playersPerTeam: 6, confirmed: 15 },
  { teamCount: 3, playersPerTeam: 5, confirmed: 20 },
  { teamCount: 5, playersPerTeam: 2, confirmed: 12 },
  { teamCount: 6, playersPerTeam: 3, confirmed: 18 },
]

function drawInOneLine(input: DrawInput<DrawPlayer>): string {
  const { teams, queue, repeated } = drawTeams(input)
  const players = teams.map((team) => team.players)
  return [
    players.map((team) => idsOf(team).join(" ")).join(" | "),
    `queue ${idsOf(queue).join(" ")}`,
    `cost ${String(imbalanceCost(players))}`,
    `repeated ${String(repeated)}`,
  ].join("; ")
}

describe("draws with teams of the same size", MANY_DRAWS, () => {
  describe.each(["random", "balanced"] as const)("%s mode", (mode) => {
    it.each(SIZES)(
      "RN-042 CALC-10: $teamCount teams of $playersPerTeam from $confirmed players",
      ({ teamCount, playersPerTeam, confirmed }) => {
        const draws = SEEDS.map((seed) =>
          drawInOneLine({
            mode,
            players: roster(confirmed, 1),
            teamCount,
            playersPerTeam,
            seed,
          })
        )

        expect(draws).toMatchSnapshot()
      }
    )
  })

  it("RN-219: redraws that avoid the previous teams", () => {
    const input = {
      mode: "balanced" as const,
      players: roster(17, 2),
      teamCount: 3,
      playersPerTeam: 5,
    }
    const draws = SEEDS.map((seed) => {
      const { teams } = drawTeams({ ...input, seed })
      const previousTeams = teams.map((team) => idsOf(team.players))
      return drawInOneLine({ ...input, seed, previousTeams })
    })

    expect(draws).toMatchSnapshot()
  })

  it("CALC-10: a draw with other weights", () => {
    const draw = drawInOneLine({
      mode: "balanced",
      players: roster(15, 3),
      teamCount: 3,
      playersPerTeam: 5,
      weights: { elo: 3, skill: 0.7, pace: 0, goals: 1.3, position: 0.1 },
      seed: 5,
    })

    expect(draw).toMatchSnapshot()
  })

  it("CALC-10: a draw large enough to use up the search", () => {
    const draw = drawInOneLine({
      mode: "balanced",
      players: roster(70, 4),
      teamCount: 6,
      playersPerTeam: 11,
      seed: 9,
    })

    expect(draw).toMatchSnapshot()
  })
})
