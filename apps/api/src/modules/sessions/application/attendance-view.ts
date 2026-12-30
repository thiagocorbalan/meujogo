import { countTeams, goalkeeperLimit } from "@meujogo/engines"
import type { MyAnswer } from "@meujogo/shared"
import {
  answerDeadlineOf,
  isGoalkeeper,
  shownStatusOf,
  wouldChange,
  type Answer,
  type AttendanceActor,
  type AttendanceRequest,
} from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import { teamsWithOpenSpot } from "../domain/team-spots.js"
import type {
  Roster,
  RosterPlayer,
  RosterTeam,
} from "./ports/attendance-roster.js"
import {
  countGoalkeepers,
  measureTeams,
  queueOf,
  toAttendanceSession,
} from "./session-roster.js"

export const REQUEST_OF_ANSWER: Readonly<Record<MyAnswer, AttendanceRequest>> =
  {
    going: "confirm",
    not_going: "decline",
    injured: "injure",
    recovered: "recover",
  }

const MY_ANSWERS = Object.keys(REQUEST_OF_ANSWER) as MyAnswer[]

export interface ListedPlayer extends RosterPlayer {
  readonly status: Answer
  /** From 1 and without gaps. */
  readonly queuePosition: number | null
}

export interface AttendanceCounter {
  readonly outfieldConfirmed: number
  readonly teamCount: number
  readonly missingForNextTeam: number | null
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
    }))
}

export function countAttendance(
  { players }: Roster,
  { config }: Session
): AttendanceCounter {
  const { fieldPlayersPerTeam: playersPerTeam, goalkeeperMode: mode } = config
  const { maxTeams } = config
  const outfieldConfirmed = players.filter(
    (player) => player.answer === "confirmed" && !isGoalkeeper(player, config)
  ).length
  const { teamCount } = countTeams({
    fieldPlayers: outfieldConfirmed,
    playersPerTeam,
    maxTeams,
  })
  return {
    outfieldConfirmed,
    teamCount,
    missingForNextTeam:
      teamCount < maxTeams
        ? (teamCount + 1) * playersPerTeam - outfieldConfirmed
        : null,
    goalkeepersConfirmed: countGoalkeepers(players, config),
    goalkeeperLimit: goalkeeperLimit({ mode, maxTeams }),
  }
}

export function findOpenSpots(
  roster: Roster,
  { config }: Session,
  teamIdsOnField: readonly string[]
): OpenSpot[] {
  const first = queueOf(roster.players).find(
    ({ registration }) => registration === "active"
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
  }
): MyAttendance | null {
  const { actor, now, userId } = reader
  const player = roster.players.find((candidate) => candidate.userId === userId)
  if (!player) return null
  const situation = {
    actor,
    now,
    player,
    session: toAttendanceSession(session),
    otherGoalkeepers: 0,
  }
  return {
    playerId: player.id,
    answers: MY_ANSWERS.filter((answer) =>
      wouldChange({ ...situation, request: REQUEST_OF_ANSWER[answer] })
    ),
    answerDeadline: answerDeadlineOf(session.startsAt),
  }
}
