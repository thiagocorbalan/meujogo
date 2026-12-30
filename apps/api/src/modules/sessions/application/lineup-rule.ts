import { isGoalkeeper } from "../domain/attendance.js"
import { idsOf, playersOf, type LineupRule } from "../domain/draw.js"
import type { SessionConfig } from "../domain/session.js"
import type { CurrentPool } from "./draw-pool-loader.js"
import { measureTeams, queueOf } from "./session-roster.js"
import { countPoolTeams } from "./team-count.js"

/** What saving asks of the teams, for the ones who are in the session now. */
export function lineupRuleOf(
  { pool, roster }: CurrentPool,
  config: SessionConfig
): LineupRule {
  const players = playersOf(pool)
  return {
    ...config,
    possible: countPoolTeams(pool, config),
    savedSizes: measureTeams(roster).map(({ size }) => size),
    current: idsOf(players),
    queued: queueOf(players).length,
    goalkeepers: idsOf(
      players.filter((player) => isGoalkeeper(player, config))
    ),
  }
}
