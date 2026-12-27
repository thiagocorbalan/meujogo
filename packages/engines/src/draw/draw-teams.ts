import { balancedDivision } from "./balanced-division.ts"
import { DEFAULT_DRAW_WEIGHTS } from "./imbalance-cost.ts"
import { seededRandom } from "./seeded-random.ts"
import { summarizeTeam } from "./summarize-team.ts"
import type { DrawInput, DrawPlayer, DrawResult } from "./types.ts"
import {
  assertIntegerAtLeast,
  assertPlayers,
  assertWeights,
} from "./validation.ts"

export function drawTeams<P extends DrawPlayer>(
  input: DrawInput<P>
): DrawResult<P> {
  assertInput(input)
  const {
    mode,
    players,
    teamCount,
    playersPerTeam,
    weights = DEFAULT_DRAW_WEIGHTS,
    seed,
  } = input
  const random = seededRandom(seed)
  const shuffled = random.shuffle(players)
  const drawnCount = teamCount * playersPerTeam
  const drawn = shuffled.slice(0, drawnCount)

  const teams =
    mode === "random"
      ? dealInTurns(drawn, teamCount)
      : balancedDivision(drawn, teamCount, weights, random)

  return {
    teams: teams.map((team) => ({
      players: team,
      summary: summarizeTeam(team),
    })),
    queue: shuffled.slice(drawnCount),
  }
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
  weights = DEFAULT_DRAW_WEIGHTS,
  seed,
}: DrawInput<DrawPlayer>): void {
  if (mode !== "random" && mode !== "balanced") {
    throw new RangeError(`unknown draw mode: ${String(mode)}`)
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
}
