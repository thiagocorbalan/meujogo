import {
  matchSchema,
  type Match as MatchResponse,
  type SessionMatch,
} from "@meujogo/shared"
import type { MatchView, TeamOnField } from "../application/get-match.js"
import type { MatchSummary } from "../domain/match.js"
import { toPlayerResponse, type PlayerReader } from "./player-response.js"

/** The schema is what keeps the account and the attributes from leaving. */
export function toMatchResponse(
  view: MatchView,
  reader: PlayerReader
): MatchResponse {
  const toTeam = (team: TeamOnField) => ({
    ...team,
    players: team.players.map((player) => ({
      ...toPlayerResponse(player, reader),
      role: player.role,
    })),
  })
  return matchSchema.parse({
    ...view,
    teams: { a: toTeam(view.teams.a), b: toTeam(view.teams.b) },
    startedAt: view.startedAt.toISOString(),
    endedAt: view.endedAt?.toISOString() ?? null,
    pauses: view.pauses.map(({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: pausedAt.toISOString(),
      resumedAt: resumedAt?.toISOString() ?? null,
    })),
    serverNow: view.serverNow.toISOString(),
    lastFinishedAt: view.lastFinishedAt?.toISOString() ?? null,
  })
}

export function toSessionMatch({
  id,
  number,
  status,
  teamAId,
  teamBId,
  advancingTeamId,
}: MatchSummary): SessionMatch {
  return { id, number, status, teamAId, teamBId, advancingTeamId }
}
