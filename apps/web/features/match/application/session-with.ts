import type { Match, Session } from "@meujogo/shared"

/** The session with the match as it is on the screen, which is newer than the one in its list. */
export function sessionWith<Shown extends Pick<Session, "matches">>(session: Shown, match: Match): Shown {
  const { id, status, score, advancingTeamId } = match
  return {
    ...session,
    matches: session.matches.map((listed) => (listed.id === id ? { ...listed, status, score, advancingTeamId } : listed)),
  }
}
