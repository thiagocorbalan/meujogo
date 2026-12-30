import { isSameDay } from "./game-day.js"
import type { Session } from "./session.js"

type Candidate = Pick<Session, "startsAt" | "status">

export function pickCurrentSession<Open extends Candidate>(
  sessions: readonly Open[],
  now: Date
): Open | null {
  const inProgress = sessions.find(({ status }) => status === "in_progress")
  if (inProgress) return inProgress
  const notForgotten = sessions.filter(
    ({ startsAt }) => startsAt > now || isSameDay(startsAt, now)
  )
  return closestTo(now, notForgotten) ?? closestTo(now, sessions)
}

function closestTo<Open extends Candidate>(
  now: Date,
  sessions: readonly Open[]
): Open | null {
  const distance = ({ startsAt }: Open) =>
    Math.abs(startsAt.getTime() - now.getTime())
  const [closest] = [...sessions].sort((a, b) => distance(a) - distance(b))
  return closest ?? null
}
