import type { FieldSide, NextMatch, Session, SessionTeam, StartMatchRequest, TeamIdentity } from "@meujogo/shared"
import { CHANGE_TEXTS } from "./next-match-texts"
import { defenderId, goalKeyOf, type EmptyGoal } from "./setup-draft"

/** The two teams that would play, in their sides. */
export type Pair = StartMatchRequest

/** The session and what comes next in it, read apart. */
export type Gap = { session: Session; next: NextMatch }

/** What the person chose and did not save. */
export type Unsaved = {
  /** `null` while the suggestion stands. */
  pair: Pair | null
  /** Who would leave the team that receives the queue. */
  leavingIds: readonly string[]
}

/** Nobody goes to a goal from here. */
const NO_FALLBACKS = { guestIds: [], fieldPlayerIds: [], replacementIds: [] }

export function teamsOf({ suggestion, waitingTeams }: NextMatch): TeamIdentity[] {
  return suggestion ? [suggestion.teamA, suggestion.teamB, ...waitingTeams] : waitingTeams
}

/** The chosen teams or, without them, the suggested ones. */
export function pairOf(next: NextMatch, chosen: Pair | null): Pair | null {
  const isInGame = (teamId: string) => teamsOf(next).some(({ id }) => id === teamId)
  if (chosen && isInGame(chosen.teamAId) && isInGame(chosen.teamBId)) return chosen
  return next.suggestion && { teamAId: next.suggestion.teamA.id, teamBId: next.suggestion.teamB.id }
}

/** Always two different teams: one that comes from the other side leaves its place to who was here. */
export function withTeam(pair: Pair, side: FieldSide, teamId: string): Pair {
  const { teamAId, teamBId } = pair
  if (side === "a") return { teamAId: teamId, teamBId: teamId === teamBId ? teamAId : teamBId }
  return { teamAId: teamId === teamAId ? teamBId : teamAId, teamBId: teamId }
}

export function isSamePair(one: Pair | null, other: Pair | null): boolean {
  return one?.teamAId === other?.teamAId && one?.teamBId === other?.teamBId
}

/** The goals of the match without anybody, the one of the Time A first. */
export function emptyGoalsOf({ session, next }: Gap, pair: Pair): EmptyGoal[] {
  return [pair.teamAId, pair.teamBId].flatMap((teamId) => {
    const team = session.teams.find(({ id }) => id === teamId)
    const slot = next.missingGoalkeeperSlots.find((missing) => defenderId(missing, pair) === teamId)
    return team && slot ? [{ key: goalKeyOf(slot), slot, team, fallbacks: NO_FALLBACKS }] : []
  })
}

/** What another device changed in what the person sees or chose, in sentences. */
export function changesBetween(before: Gap, now: Gap, unsaved: Unsaved): string[] {
  if (before.next.lastMatchId !== now.next.lastMatchId) return []
  return [
    ...(isSamePair(pairOf(before.next, null), pairOf(now.next, null)) ? [] : [CHANGE_TEXTS.suggestion]),
    ...changedTeams(before, now, unsaved.pair).map(({ name }) => CHANGE_TEXTS.team(name)),
    ...(unsaved.leavingIds.length > 0 ? rotationChanges(before.next.rotation, now.next.rotation) : []),
  ]
}

function changedTeams(before: Gap, now: Gap, chosen: Pair | null): SessionTeam[] {
  const [pairBefore, pairNow] = [pairOf(before.next, chosen), pairOf(now.next, chosen)]
  if (!pairBefore || !pairNow) return []
  return now.session.teams.filter(
    ({ id }) =>
      isPlaying(pairBefore, id) && isPlaying(pairNow, id) && crewOf(before, pairBefore, id) !== crewOf(now, pairNow, id)
  )
}

/** Who plays for the team, as a text to compare. */
function crewOf(gap: Gap, pair: Pair, teamId: string): string {
  const players = gap.session.teams.find(({ id }) => id === teamId)?.players ?? []
  const isGoalEmpty = emptyGoalsOf(gap, pair).some(({ team }) => team.id === teamId)
  return [...players.map(({ id }) => id).toSorted(), isGoalEmpty].join()
}

function rotationChanges(before: NextMatch["rotation"], now: NextMatch["rotation"]): string[] {
  if (!before) return []
  if (!now) return [CHANGE_TEXTS.rotationGone]
  if (before.team.id !== now.team.id) return [CHANGE_TEXTS.queueTeam(now.team.name)]
  if (before.leavingCount !== now.leavingCount) return [CHANGE_TEXTS.leavingCount(now.leavingCount)]
  const idsOf = ({ entering }: NonNullable<NextMatch["rotation"]>) => entering.map(({ id }) => id).join()
  return idsOf(before) === idsOf(now) ? [] : [CHANGE_TEXTS.entering]
}

function isPlaying({ teamAId, teamBId }: Pair, teamId: string): boolean {
  return teamId === teamAId || teamId === teamBId
}
