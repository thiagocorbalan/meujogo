import type { AttendancePlayer, AttendanceStatus, MyAnswer, Session } from "@meujogo/shared"
import { isOpen, isUpcoming } from "./session-status"

/** One of: what the player answered, what the operator chose, or the team that takes who is in the queue. */
export type AttendanceChange = { answer: MyAnswer } | { status: AttendanceStatus } | { teamId: string }

type Choices = Record<AttendanceStatus | "no_answer", readonly AttendanceStatus[]>

const CHOICES_BEFORE_START: Choices = {
  no_answer: ["confirmed", "injured", "declined"],
  confirmed: ["queued", "injured", "declined"],
  queued: ["confirmed", "injured", "declined"],
  injured: ["confirmed"],
  declined: ["confirmed", "injured"],
}

const CHOICES_IN_PROGRESS: Choices = {
  no_answer: ["confirmed"],
  confirmed: ["queued", "declined"],
  queued: ["injured", "declined"],
  injured: ["confirmed"],
  declined: ["confirmed"],
}

/** Without a strategy for the goal, a goalkeeper plays as an outfield player. */
export function isGoalkeeper({ position }: Pick<AttendancePlayer, "position">, { config }: Session): boolean {
  return position === "goalkeeper" && config.goalkeeperMode !== "none"
}

/** Once the teams are drawn, who confirms waits in the queue, which is only of outfield players. */
export function joinsQueue(player: Pick<AttendancePlayer, "position">, session: Session): boolean {
  return session.status !== "preparing" && !isGoalkeeper(player, session)
}

/** What the operator can turn the player into. Only chooses what to offer: the API decides. */
export function statusChoices(player: AttendancePlayer, session: Session, isOnField = false): AttendanceStatus[] {
  const isPlaying = session.status === "in_progress" && player.teamId !== null
  if (!isOpen(session.status) || isPlaying) return []
  const choices = isUpcoming(session.status) ? CHOICES_BEFORE_START : CHOICES_IN_PROGRESS
  return choices[player.status ?? "no_answer"].filter((choice) => {
    // Who plays only leaves by a substitution, which also says who comes in.
    if (isOnField && (choice === "declined" || choice === "injured")) return false
    if (choice === "queued") return !isGoalkeeper(player, session)
    const staysInQueue = player.status === "queued" && joinsQueue(player, session)
    return choice !== "confirmed" || !staysInQueue
  })
}

/** What to show until the API answers. */
export function expectedStatus(
  player: AttendancePlayer,
  change: AttendanceChange,
  session: Session
): AttendanceStatus | null {
  const confirmed = joinsQueue(player, session) ? "queued" : "confirmed"
  if ("teamId" in change) return "confirmed"
  if ("status" in change) return change.status === "confirmed" ? confirmed : change.status
  switch (change.answer) {
    case "going":
      return confirmed
    case "not_going":
      return "declined"
    case "injured":
      return "injured"
    case "recovered":
      return player.status === "injured" ? confirmed : player.status
  }
}
