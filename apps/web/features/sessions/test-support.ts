import type {
  AttendancePlayer,
  AttendanceResponse,
  CurrentSessionResponse,
  DrawPreviewResponse,
  Match,
  NextMatch,
  PlayerIdentity,
  Session,
  SessionMatch,
  SessionTeam,
  Setup,
  TeamSummary,
} from "@meujogo/shared"
import type { QueryClient } from "@tanstack/react-query"
import { act } from "@testing-library/react"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import type { SettledAccess } from "../access/resolve-redirect"
import { lineupSinceStart } from "../lineup/lineup-since-start"
import { SLUG } from "../players/test-support"

export const SESSIONS_PATH = `/groups/${SLUG}/sessions`

/** Before anything of the setup is saved. */
export function setupOf(fields: Partial<Setup> = {}): Setup {
  return {
    vestSet: [
      { name: "Amarelo", hex: "#F2C200", isDefault: true },
      { name: "Vermelho", hex: "#D93636", isDefault: true },
      { name: "Preto", hex: "#1C1426", isDefault: true },
      { name: "Azul", hex: "#2F6FD6", isDefault: false },
    ],
    goalkeepers: [],
    missingGoalkeepers: [],
    availableGoalkeepers: [],
    firstMatch: null,
    ...fields,
  }
}

/** The 4th match, of 10 minutes, that started 3 minutes before the server answered. */
export function matchOf(fields: Partial<Match> = {}): Match {
  const [a, b] = sessionTeamsOf([], []) as [SessionTeam, SessionTeam]
  const teamOf = ({ id, name, colorName, colorHex }: SessionTeam, players: Match["teams"]["a"]["players"]) => ({
    id,
    name,
    colorName,
    colorHex,
    players,
  })
  const teams = fields.teams ?? {
    a: teamOf(a, [
      { ...identityOf("Marcão", { position: "goalkeeper" }), role: "goalkeeper" },
      { ...identityOf("Ana"), role: "outfield" },
    ]),
    b: teamOf(b, [{ ...identityOf("Caio"), role: "outfield" }]),
  }
  return {
    id: "77777777-7777-4777-8777-000000000004",
    number: 4,
    status: "in_progress",
    teams,
    ...lineupSinceStart(teams),
    reservedGoalkeeperIds: [],
    startedAt: "2026-11-10T23:00:00.000Z",
    endedAt: null,
    endedBy: null,
    pauses: [],
    events: [],
    voidedEventIds: [],
    undoableEventId: null,
    score: { a: 0, b: 0 },
    durationMin: 10,
    advancingTeamId: null,
    canReopen: false,
    serverNow: "2026-11-10T23:03:00.000Z",
    lastFinishedAt: null,
    ...fields,
  }
}

/** A match of a session that is over, between its first two teams. */
export function playedMatchOf(fields: Partial<SessionMatch> = {}): SessionMatch {
  const [a, b] = sessionTeamsOf([], []) as [SessionTeam, SessionTeam]
  return {
    id: "77777777-7777-4777-8777-000000000001",
    number: 1,
    status: "finished",
    teamAId: a.id,
    teamBId: b.id,
    advancingTeamId: null,
    score: { a: 0, b: 1 },
    ...fields,
  }
}

/** After `playedMatchOf`, with nothing to choose: the red stays and the black enters. */
type Goals = NonNullable<NextMatch["goals"]>
type MissingGoalkeeper = Goals["missingGoalkeepers"][number]

export function goalsOf(fields: Partial<Goals> = {}): Goals {
  return { goalkeepers: [], missingGoalkeepers: [], availableGoalkeepers: [], ...fields }
}

export function missingGoalkeeperOf(
  slot: MissingGoalkeeper["slot"],
  fallbacks: Partial<MissingGoalkeeper["fallbacks"]> = {}
): MissingGoalkeeper {
  return { slot, fallbacks: { guestIds: [], fieldPlayerIds: [], replacementIds: [], ...fallbacks } }
}

export function nextMatchOf(fields: Partial<NextMatch> = {}): NextMatch {
  const [yellow, red, black] = sessionTeamsOf([], [], []) as [SessionTeam, SessionTeam, SessionTeam]
  return {
    step: "ready",
    lastMatchId: playedMatchOf().id,
    suggestion: { teamA: red, teamB: black, reason: "loser_leaves" },
    waitingTeams: [yellow],
    queue: [],
    rotation: null,
    newTeam: null,
    missingGoalkeeperSlots: [],
    goals: goalsOf({ missingGoalkeepers: (fields.missingGoalkeeperSlots ?? []).map((slot) => missingGoalkeeperOf(slot)) }),
    changeoverEndsAt: null,
    serverNow: "2026-11-10T23:12:00.000Z",
    ...fields,
  }
}

let created = 0

/** A game on Tuesday, November 10, at 20h in São Paulo. */
export function sessionOf(fields: Partial<Session> = {}): Session {
  created += 1
  return {
    id: `33333333-3333-4333-8333-${String(created).padStart(12, "0")}`,
    startsAt: "2026-11-10T23:00:00.000Z",
    status: "preparing",
    matchFormat: "short",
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
    setup: null,
    matches: [],
    changeover: null,
    result: null,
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
    isActive: true,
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
      missingForDraw: 0,
      goalkeepersConfirmed: 1,
      goalkeeperLimit: 3,
    },
    openSpots: [],
    me: null,
    serverNow: "2026-11-10T15:00:00.000Z",
    ...fields,
  }
}

const VESTS = [
  { name: "Time Amarelo", colorName: "Amarelo", colorHex: "#F2C200" },
  { name: "Time Vermelho", colorName: "Vermelho", colorHex: "#D93636" },
  { name: "Time Preto", colorName: "Preto", colorHex: "#1C1426" },
] as const

/** A player as the draw and the teams show it, without the answer. */
export function identityOf(name: string, fields: Partial<PlayerIdentity> = {}): PlayerIdentity {
  const { id, nickname, avatarUrl, position, type, elo, isMe } = attendancePlayerOf(fields)
  return { id, name, nickname, avatarUrl, position, type, elo, isMe }
}

export function sessionTeamsOf(...teams: PlayerIdentity[][]): SessionTeam[] {
  return teams.map((players, index) => ({
    id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, "0")}`,
    ...VESTS[index]!,
    position: index + 1,
    players,
  }))
}

export function previewOf(
  teams: PlayerIdentity[][],
  {
    summaryOf = () => ({ averageElo: 1200, goalsPerMatch: 0 }),
    ...fields
  }: Partial<DrawPreviewResponse> & { summaryOf?: (index: number) => TeamSummary } = {}
): DrawPreviewResponse {
  return {
    teams: teams.map((players, index) => ({ ...VESTS[index]!, players, summary: summaryOf(index) })),
    queue: [],
    repeated: false,
    saveRefusal: null,
    attendanceVersion: "v1",
    ...fields,
  }
}

/** An answer of the API that comes when the test says so. */
export function later() {
  let answer: (response: Response) => void = () => {}
  const response = new Promise<Response>((resolve) => {
    answer = resolve
  })
  return { response, answer }
}

type SignedIn = Extract<SettledAccess, { status: "signed_in" }>

/** What another tab, or a new read of the access, changes with the screen open. */
export async function changeAccess(queryClient: QueryClient, change: (access: SignedIn) => SettledAccess) {
  await act(async () => {
    queryClient.setQueryData<SettledAccess>(ACCESS_QUERY_KEY, (access) =>
      access?.status === "signed_in" ? change(access) : access
    )
    await new Promise((resolve) => setTimeout(resolve))
  })
}

export const signInAsMarta = (queryClient: QueryClient) =>
  changeAccess(queryClient, (access) => ({ ...access, account: { ...access.account, id: "u2", email: "marta@email.com" } }))
