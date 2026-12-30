import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"
import { balancedDivision } from "./balanced-division.ts"
import { drawOrder } from "./draw-order.ts"
import { DEFAULT_DRAW_WEIGHTS } from "./imbalance-cost.ts"
import { seededRandom, type SeededRandom } from "./seeded-random.ts"
import { summarizeTeam } from "./summarize-team.ts"
import type { DrawInput, DrawPlayer, DrawResult } from "./types.ts"
import { assertPlayers, assertWeights } from "./validation.ts"

export function drawTeams<P extends DrawPlayer>(
  input: DrawInput<P>
): DrawResult<P> {
  assertInput(input)
  const { mode, teamCount, weights = DEFAULT_DRAW_WEIGHTS, seed } = input
  const random = seededRandom(seed)
  const drawnCount = drawnCountOf(input)
  const { order, avoided, repeated } = drawOrder(input, drawnCount, random)
  const drawn = order.slice(0, drawnCount)

  const teams =
    mode === "random"
      ? randomDivision(drawn, teamCount, random)
      : balancedDivision(drawn, teamCount, weights, random, avoided)

  return {
    teams: teams.map((team) => ({
      players: team,
      summary: summarizeTeam(team),
    })),
    queue: order.slice(drawnCount),
    repeated,
  }
}

function drawnCountOf({
  players,
  teamCount,
  playersPerTeam,
  leftovers = "queue",
}: DrawInput<DrawPlayer>): number {
  return leftovers === "distribute"
    ? players.length
    : teamCount * playersPerTeam
}

function randomDivision<P>(
  players: readonly P[],
  teamCount: number,
  random: SeededRandom
): P[][] {
  const teams = dealInTurns(players, teamCount)
  const hasLargerTeams = players.length % teamCount > 0
  return hasLargerTeams ? random.shuffle(teams) : teams
}

function dealInTurns<P>(players: readonly P[], teamCount: number): P[][] {
  const teams: P[][] = Array.from({ length: teamCount }, () => [])
  players.forEach((player, index) => teams[index % teamCount].push(player))
  return teams
}

function assertInput({
  mode,
  players,
  teamCount,
  playersPerTeam,
  leftovers = "queue",
  weights = DEFAULT_DRAW_WEIGHTS,
  seed,
  previousTeams = [],
}: DrawInput<DrawPlayer>): void {
  if (mode !== "random" && mode !== "balanced") {
    throw new RangeError(`unknown draw mode: ${String(mode)}`)
  }
  if (leftovers !== "queue" && leftovers !== "distribute") {
    throw new RangeError(`unknown leftovers: ${String(leftovers)}`)
  }
  assertIntegerAtLeast("teamCount", teamCount, 2)
  assertIntegerAtLeast("playersPerTeam", playersPerTeam, 1)
  assertIntegerAtLeast("seed", seed, Number.MIN_SAFE_INTEGER)
  if (players.length < teamCount * playersPerTeam) {
    throw new RangeError(
      `${String(teamCount)} teams of ${String(playersPerTeam)} need ${String(teamCount * playersPerTeam)} players, got ${String(players.length)}`
    )
  }
  assertPlayers(players)
  assertWeights(weights)
  assertUniqueIds(
    "previousTeams",
    previousTeams.flat().map((id) => ({ id }))
  )
}
