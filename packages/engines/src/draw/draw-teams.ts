import { balancedDivision } from "./balanced-division.ts"
import { DEFAULT_DRAW_WEIGHTS } from "./imbalance-cost.ts"
import { previousDivision } from "./previous-division.ts"
import { seededRandom } from "./seeded-random.ts"
import { summarizeTeam } from "./summarize-team.ts"
import type { DrawInput, DrawPlayer, DrawResult } from "./types.ts"
import {
  assertIntegerAtLeast,
  assertPlayers,
  assertUniqueIds,
  assertWeights,
} from "./validation.ts"

// The chance of the same players every time is at most 1 in 3 to this power.
const MAX_QUEUE_DRAWS = 64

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
    previousTeams = [],
  } = input
  const random = seededRandom(seed)
  const drawnCount = teamCount * playersPerTeam
  const previousIn = (order: readonly P[]) =>
    mode === "balanced"
      ? previousDivision(
          order.slice(0, drawnCount),
          playersPerTeam,
          previousTeams
        )
      : undefined

  let shuffled = random.shuffle(players)
  let avoided = previousIn(shuffled)
  // Teams of 1 change only with who plays, so the queue has to change.
  if (playersPerTeam === 1 && players.length > drawnCount) {
    for (let left = MAX_QUEUE_DRAWS; avoided && left > 0; left--) {
      shuffled = random.shuffle(players)
      avoided = previousIn(shuffled)
    }
    if (avoided) {
      // The last in the queue comes first, which is always someone new.
      shuffled.reverse()
      avoided = undefined
    }
  }
  const repeated = playersPerTeam === 1 && avoided !== undefined

  const drawn = shuffled.slice(0, drawnCount)
  const teams =
    mode === "random"
      ? dealInTurns(drawn, teamCount)
      : balancedDivision(
          drawn,
          teamCount,
          weights,
          random,
          repeated ? undefined : avoided
        )

  return {
    teams: teams.map((team) => ({
      players: team,
      summary: summarizeTeam(team),
    })),
    queue: shuffled.slice(drawnCount),
    repeated,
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
  previousTeams = [],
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
  assertUniqueIds(previousTeams.flat().map((id) => ({ id })))
}
