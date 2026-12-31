import { countTeams, goalkeeperLimit } from "@meujogo/engines"
import type { MyAnswer } from "@meujogo/shared"
import {
  answerDeadlineOf,
  isGoalkeeper,
  isOffered,
  shownStatusOf,
  type Answer,
  type AttendanceActor,
} from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import { takesIntoTeams } from "../domain/session-status.js"
import { canTakeSpot, teamsWithOpenSpot } from "../domain/team-spots.js"
import { REQUEST_OF_ANSWER } from "./attendance-request.js"
import type {
  Roster,
  RosterPlayer,
  RosterTeam,
} from "./ports/attendance-roster.js"
import {
  countGoalkeepers,
  measureTeams,
  poolOf,
  queueOf,
  toAttendanceSession,
} from "./session-roster.js"
import { countPoolTeams } from "./team-count.js"

const MY_ANSWERS = Object.keys(REQUEST_OF_ANSWER) as MyAnswer[]

export interface ListedPlayer extends RosterPlayer {
  readonly status: Answer
  /** From 1 and without gaps. */
  readonly queuePosition: number | null
  /** `false` for who left the group. */
  readonly isActive: boolean
}

export interface AttendanceCounter {
  readonly outfieldConfirmed: number
  readonly teamCount: number
  readonly missingForNextTeam: number | null
  readonly missingForDraw: number
  readonly goalkeepersConfirmed: number
  readonly goalkeeperLimit: number | null
}

export interface OpenSpot {
  readonly team: RosterTeam
  readonly suggestedPlayerId: string | null
}

export interface MyAttendance {
  readonly playerId: string
  readonly answers: readonly MyAnswer[]
  readonly answerDeadline: Date
}

export function listPlayers({ players }: Roster): ListedPlayer[] {
  const queue = queueOf(players).map(({ id }) => id)
  return players
    .filter(
      ({ registration, answer }) =>
        registration !== "inactive" || answer !== null
    )
    .map((player) => ({
      ...player,
      status: shownStatusOf(player),
      queuePosition: queue.includes(player.id)
        ? queue.indexOf(player.id) + 1
        : null,
      isActive: player.registration !== "inactive",
    }))
}

export function countAttendance(
  roster: Roster,
  session: Session
): AttendanceCounter {
  const { players, teams } = roster
  const { config } = session
  const { fieldPlayersPerTeam: playersPerTeam, goalkeeperMode: mode } = config
  const { maxTeams } = config
  const outfieldConfirmed = players.filter(
    (player) => player.answer === "confirmed" && !isGoalkeeper(player, config)
  ).length
  return {
    outfieldConfirmed,
    ...(teams.length > 0
      ? { teamCount: teams.length, missingForNextTeam: null }
      : countPossibleTeams(outfieldConfirmed, { playersPerTeam, maxTeams })),
    missingForDraw: countPoolTeams(poolOf(roster, session), config)
      .missingPlayers,
    goalkeepersConfirmed: countGoalkeepers(players, config),
    goalkeeperLimit: goalkeeperLimit({ mode, maxTeams }),
  }
}

function countPossibleTeams(
  fieldPlayers: number,
  size: { readonly playersPerTeam: number; readonly maxTeams: number }
): Pick<AttendanceCounter, "teamCount" | "missingForNextTeam"> {
  const { playersPerTeam, maxTeams } = size
  const { teamCount } = countTeams({ fieldPlayers, ...size })
  return {
    teamCount,
    missingForNextTeam:
      teamCount < maxTeams
        ? (teamCount + 1) * playersPerTeam - fieldPlayers
        : null,
  }
}

export function findOpenSpots(
  roster: Roster,
  { config, status }: Session,
  teamIdsOnField: readonly string[]
): OpenSpot[] {
  if (!takesIntoTeams(status)) return []
  const first = queueOf(roster.players).find((player) =>
    canTakeSpot(player, config)
  )
  const { fieldPlayersPerTeam } = config
  return teamsWithOpenSpot(measureTeams(roster), {
    fieldPlayersPerTeam,
    teamIdsOnField,
  }).map((team) => ({ team, suggestedPlayerId: first?.id ?? null }))
}

export function describeMine(
  roster: Roster,
  session: Session,
  reader: {
    readonly userId: string
    readonly actor: AttendanceActor
    readonly now: Date
    readonly playerIdsOnField: readonly string[]
  }
): MyAttendance | null {
  const { actor, now, userId, playerIdsOnField } = reader
  const player = roster.players.find((candidate) => candidate.userId === userId)
  if (!player) return null
  const situation = {
    actor,
    now,
    player,
    session: toAttendanceSession(session),
    otherGoalkeepers: 0,
    isOnField: playerIdsOnField.includes(player.id),
  }
  return {
    playerId: player.id,
    answers: MY_ANSWERS.filter((answer) =>
      isOffered({ ...situation, request: REQUEST_OF_ANSWER[answer] })
    ),
    answerDeadline: answerDeadlineOf(session.startsAt),
  }
}
