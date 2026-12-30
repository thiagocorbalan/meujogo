import { sessionSchema, type Session as SessionResponse } from "@meujogo/shared"
import type { SessionTeams } from "../application/get-session-teams.js"
import type { Session } from "../domain/session.js"
import { toPlayerResponse, type PlayerReader } from "./player-response.js"

export function toSessionResponse(
  session: Session,
  { teams, queue }: SessionTeams,
  reader: PlayerReader
): SessionResponse {
  return sessionSchema.parse({
    ...session,
    startsAt: session.startsAt.toISOString(),
    teams: teams.map((team) => ({
      ...team,
      players: team.players.map((player) => toPlayerResponse(player, reader)),
    })),
    queue: queue.map((player) => toPlayerResponse(player, reader)),
  })
}
