import type { AttendancePlayer, AttendanceResponse, CurrentSessionResponse, Session } from "@meujogo/shared"
import { SLUG } from "../players/test-support"

export const SESSIONS_PATH = `/groups/${SLUG}/sessions`

let created = 0

/** A game on Tuesday, November 10, at 20h in São Paulo. */
export function sessionOf(fields: Partial<Session> = {}): Session {
  created += 1
  return {
    id: `33333333-3333-4333-8333-${String(created).padStart(12, "0")}`,
    startsAt: "2026-11-10T23:00:00.000Z",
    status: "preparing",
    plannedMatches: 6,
    venue: {
      id: "22222222-2222-4222-8222-999999999999",
      name: "Arena Vila Madalena",
      address: "Rua Girassol, 584",
      mapsUrl: "https://maps.app.goo.gl/7kQ2",
    },
    config: {
      fieldPlayersPerTeam: 5,
      maxTeams: 3,
      sessionDurationMin: 75,
      matchDurationMin: 10,
      changeoverEnabled: true,
      changeoverMin: 2,
      goalkeeperMode: "per_team",
      rotationMode: "winner_stays",
      leftoverPolicy: "substitution_only",
      assistsEnabled: false,
      drawMode: "balanced",
      eloKFactor: 32,
    },
    teams: [],
    queue: [],
    ...fields,
  }
}

export function currentOf(fields: Partial<CurrentSessionResponse> = {}): CurrentSessionResponse {
  return {
    session: null,
    suggestedStartsAt: null,
    newSession: { plannedMatches: 6, matchDurationMin: 10 },
    ...fields,
  }
}

let listed = 0

export function attendancePlayerOf(fields: Partial<AttendancePlayer> = {}): AttendancePlayer {
  listed += 1
  return {
    id: `11111111-1111-4111-8111-${String(listed).padStart(12, "0")}`,
    name: "Lucas Andrade",
    nickname: null,
    avatarUrl: null,
    position: "outfield",
    type: "regular",
    elo: 1200,
    isMe: false,
    status: null,
    queuePosition: null,
    teamId: null,
    ...fields,
  }
}

/** Read at noon of the day of `sessionOf`, long before the deadline. */
export function attendanceOf(fields: Partial<AttendanceResponse> = {}): AttendanceResponse {
  return {
    players: [],
    counter: {
      outfieldConfirmed: 12,
      teamCount: 2,
      missingForNextTeam: 3,
      goalkeepersConfirmed: 1,
      goalkeeperLimit: 3,
    },
    openSpots: [],
    me: null,
    serverNow: "2026-11-10T15:00:00.000Z",
    ...fields,
  }
}
