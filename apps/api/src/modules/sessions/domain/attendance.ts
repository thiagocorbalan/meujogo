import { DomainError } from "../../../kernel/domain-error.js"
import {
  AnswerDeadlinePassedError,
  GoalkeeperLimitInGameError,
  GoalkeeperLimitReachedError,
  InvalidTransitionError,
} from "./session-errors.js"
import {
  hasNotStarted,
  requireNotStarted,
  type SessionStatus,
} from "./session-status.js"
import type { SessionConfig } from "./session.js"

const ANSWER_DEADLINE_MS = 15 * 60 * 1000

export type AttendanceStatus = "confirmed" | "queued" | "injured" | "declined"

/** `null` means that the player has not answered. */
export type Answer = AttendanceStatus | null

/** The state of the player in the group, whatever the session. */
export type Registration = "active" | "injured" | "inactive"

export type AttendanceRequest =
  "confirm" | "queue" | "decline" | "injure" | "recover"

export type AttendanceActor = "self" | "operator"

export interface AttendancePlayer {
  readonly position: "outfield" | "goalkeeper"
  readonly registration: Registration
  readonly answer: Answer
  /** The team where the player is now. */
  readonly teamId: string | null
}

export interface AttendanceSession {
  readonly status: SessionStatus
  readonly startsAt: Date
  readonly goalkeeperMode: SessionConfig["goalkeeperMode"]
  /** `null` when any number of goalkeepers fits. */
  readonly goalkeeperLimit: number | null
}

interface Placement {
  readonly player: AttendancePlayer
  readonly session: AttendanceSession
  /** The confirmed ones, apart from the player. */
  readonly otherGoalkeepers: number
}

export interface AttendanceSituation extends Placement {
  /** Also without a team: a goalkeeper, or who came in only for the match. */
  readonly isOnField: boolean
  readonly actor: AttendanceActor
  readonly request: AttendanceRequest
  readonly now: Date
}

export type AttendanceChange = Pick<AttendancePlayer, "answer" | "registration">

const RESOLVERS: Readonly<
  Record<
    AttendanceRequest,
    (situation: AttendanceSituation) => AttendanceChange
  >
> = { confirm, queue, decline, injure, recover }

export function resolveAttendance(
  situation: AttendanceSituation
): AttendanceChange {
  requireSessionTakesAnswer(situation)
  requirePlayerTakesAnswer(situation)
  return RESOLVERS[situation.request](situation)
}

/**
 * Whether the request does something, and has no better name. Ignores the
 * limit of goalkeepers, which is refused with a reason of its own.
 */
export function isOffered(situation: AttendanceSituation): boolean {
  const { player, request, session } = situation
  if (shownStatusOf(player) === "injured" && request !== "recover") return false
  try {
    const change = resolveAttendance({
      ...situation,
      session: { ...session, goalkeeperLimit: null },
    })
    return (
      change.answer !== player.answer ||
      change.registration !== player.registration
    )
  } catch (error) {
    if (error instanceof DomainError) return false
    throw error
  }
}

interface NewGoalkeeper {
  readonly player: AttendancePlayer
  readonly others: readonly AttendancePlayer[]
  readonly session: AttendanceSession
}

/** The answer of who becomes a goalkeeper: the queue is only of outfield players. */
export function answerInGoal(change: NewGoalkeeper): Answer {
  const { player, session } = change
  if (player.position === "goalkeeper") return player.answer
  requireRoomForNewGoalkeeper(change)
  const leavesQueue =
    player.answer === "queued" &&
    player.registration !== "inactive" &&
    session.goalkeeperMode !== "none"
  return leavesQueue ? "confirmed" : player.answer
}

/**
 * The queue counts because reopening the attendance confirms everyone who is
 * in it.
 */
function requireRoomForNewGoalkeeper({
  player,
  others,
  session,
}: NewGoalkeeper): void {
  const { goalkeeperLimit, startsAt } = session
  if (!hasPlace(player) || goalkeeperLimit === null) return
  const otherGoalkeepers = others.filter(
    (other) => hasPlace(other) && isGoalkeeper(other, session)
  ).length
  if (otherGoalkeepers >= goalkeeperLimit) {
    throw new GoalkeeperLimitInGameError(goalkeeperLimit, startsAt)
  }
}

/** What a change in the registration does to a session that has not started. */
export function carryOver(
  registration: Registration,
  placement: Placement
): Answer {
  const { answer } = placement.player
  if (registration === "inactive") return null
  // Otherwise an injury would be a way around the deadline.
  if (answer === "declined") return answer
  if (registration === "injured") return answer && "injured"
  if (answer !== "injured") return answer
  return isGoalFull(placement) ? null : placeOf(placement)
}

export function shownStatusOf({
  answer,
  registration,
}: Pick<AttendancePlayer, "answer" | "registration">): Answer {
  return answer ?? (registration === "injured" ? "injured" : null)
}

export function leavesTeam(
  { teamId }: Pick<AttendancePlayer, "teamId">,
  next: Answer
): boolean {
  return teamId !== null && next !== "confirmed"
}

export function answerDeadlineOf(startsAt: Date): Date {
  return new Date(startsAt.getTime() - ANSWER_DEADLINE_MS)
}

/** Without a strategy, a goalkeeper plays as an outfield player. */
export function isGoalkeeper(
  { position }: Pick<AttendancePlayer, "position">,
  { goalkeeperMode }: Pick<AttendanceSession, "goalkeeperMode">
): boolean {
  return position === "goalkeeper" && goalkeeperMode !== "none"
}

function hasPlace({ answer }: Pick<AttendancePlayer, "answer">): boolean {
  return answer === "confirmed" || answer === "queued"
}

function requireSessionTakesAnswer({ actor, session }: AttendanceSituation) {
  if (actor === "self") requireNotStarted(session.status)
  const isOpen =
    hasNotStarted(session.status) || session.status === "in_progress"
  if (!isOpen) throw new InvalidTransitionError()
}

function requirePlayerTakesAnswer({ player, request }: AttendanceSituation) {
  const isLeaving = request === "decline" && player.answer !== null
  if (player.registration === "inactive" && !isLeaving) {
    throw new InvalidTransitionError()
  }
}

function confirm(situation: AttendanceSituation): AttendanceChange {
  return situation.actor === "self"
    ? confirmMyself(situation)
    : place(situation)
}

function confirmMyself(situation: AttendanceSituation): AttendanceChange {
  const { player, session, now } = situation
  if (player.answer === "confirmed" || player.answer === "queued") {
    return { answer: player.answer, registration: player.registration }
  }
  if (player.registration === "injured") throw new InvalidTransitionError()
  if (
    player.answer === "declined" &&
    now > answerDeadlineOf(session.startsAt)
  ) {
    throw new AnswerDeadlinePassedError()
  }
  return place(situation)
}

function queue({
  actor,
  player,
  session,
}: AttendanceSituation): AttendanceChange {
  const isSubstitution =
    player.teamId !== null && !hasNotStarted(session.status)
  if (actor === "self" || isSubstitution || isGoalkeeper(player, session)) {
    throw new InvalidTransitionError()
  }
  return { answer: "queued", registration: "active" }
}

function decline({
  player,
  session,
  isOnField,
}: AttendanceSituation): AttendanceChange {
  const isInjured = shownStatusOf(player) === "injured"
  if (isInjured || isOnField) throw new InvalidTransitionError()
  const mayLeaveNow = player.answer !== null && player.teamId === null
  if (!hasNotStarted(session.status) && !mayLeaveNow) {
    throw new InvalidTransitionError()
  }
  return { answer: "declined", registration: player.registration }
}

function injure({
  actor,
  player,
  session,
  isOnField,
}: AttendanceSituation): AttendanceChange {
  const isRepeated = shownStatusOf(player) === "injured"
  if (isRepeated) return { answer: player.answer, registration: "injured" }
  const isWayAroundDeadline = actor === "self" && player.answer === "declined"
  const isOutOfQueue =
    !hasNotStarted(session.status) && player.answer !== "queued"
  // On the field it is a substitution, which also says who comes in.
  if (isWayAroundDeadline || isOutOfQueue || isOnField) {
    throw new InvalidTransitionError()
  }
  return { answer: "injured", registration: "injured" }
}

function recover(situation: AttendanceSituation): AttendanceChange {
  const { player } = situation
  return shownStatusOf(player) === "injured"
    ? place(situation)
    : { answer: player.answer, registration: "active" }
}

function place(situation: AttendanceSituation): AttendanceChange {
  if (situation.player.answer === "confirmed") {
    return { answer: "confirmed", registration: "active" }
  }
  requireRoomInGoal(situation)
  return { answer: placeOf(situation), registration: "active" }
}

function placeOf({ player, session }: Placement): "confirmed" | "queued" {
  const skipsQueue =
    session.status === "preparing" || isGoalkeeper(player, session)
  return skipsQueue ? "confirmed" : "queued"
}

function requireRoomInGoal(placement: Placement): void {
  const { goalkeeperLimit } = placement.session
  if (goalkeeperLimit !== null && isGoalFull(placement)) {
    throw new GoalkeeperLimitReachedError(goalkeeperLimit)
  }
}

function isGoalFull({ player, session, otherGoalkeepers }: Placement): boolean {
  return (
    session.goalkeeperLimit !== null &&
    isGoalkeeper(player, session) &&
    otherGoalkeepers >= session.goalkeeperLimit
  )
}
