import type { Session } from "./session.js"

type Candidate = Pick<Session, "startsAt" | "status">

export function pickCurrentSession<Open extends Candidate>(
  sessions: readonly Open[],
  now: Date
): Open | null {
  const inProgress = sessions.find(({ status }) => status === "in_progress")
  const distance = ({ startsAt }: Open) =>
    Math.abs(startsAt.getTime() - now.getTime())
  const [closest] = [...sessions].sort((a, b) => distance(a) - distance(b))
  return inProgress ?? closest ?? null
}
