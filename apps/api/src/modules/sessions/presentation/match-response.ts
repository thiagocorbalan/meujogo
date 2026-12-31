import {
  matchSchema,
  type Match as MatchResponse,
  type SessionMatch,
} from "@meujogo/shared"
import type { MatchResult } from "../application/describe-session.js"
import type { MatchView, TeamOnField } from "../application/get-match.js"
import type { StoredEvent } from "../application/ports/match-event-store.js"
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
    people: view.people.map((player) => toPlayerResponse(player, reader)),
    startedAt: view.startedAt.toISOString(),
    endedAt: view.endedAt?.toISOString() ?? null,
    endedBy: view.endedBy && {
      name: view.endedBy.name,
      isMe: view.endedBy.userId === reader.userId,
    },
    pauses: view.pauses.map(({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: pausedAt.toISOString(),
      resumedAt: resumedAt?.toISOString() ?? null,
    })),
    events: view.events.map((event) => toEventResponse(event, reader)),
    serverNow: view.serverNow.toISOString(),
    lastFinishedAt: view.lastFinishedAt?.toISOString() ?? null,
  })
}

function toEventResponse(
  { clientEventId, recordedBy, ...event }: StoredEvent,
  { userId }: PlayerReader
) {
  return { ...event, id: clientEventId, recordedByMe: recordedBy === userId }
}

export function toSessionMatch({
  id,
  number,
  status,
  teamAId,
  teamBId,
  advancingTeamId,
  score,
}: MatchResult): SessionMatch {
  return { id, number, status, teamAId, teamBId, advancingTeamId, score }
}
