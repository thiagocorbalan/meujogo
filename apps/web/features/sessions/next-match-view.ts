import {
  comparableVestName,
  type FieldSide,
  type NextMatch,
  type Session,
  type SessionTeam,
  type StartMatchRequest,
  type TeamIdentity,
  type VestColor,
} from "@meujogo/shared"
import { CHANGE_TEXTS } from "./next-match-texts"
import { defenderId, goalKeyOf, type EmptyGoal } from "./setup-draft"

/** The two teams that would play, in their sides. */
export type Pair = StartMatchRequest

/** The session and what comes next in it, read apart. */
export type Gap = { session: Session; next: NextMatch }

/** The team that the queue can form. */
export type NewTeamOffer = NonNullable<NextMatch["newTeam"]>

export function teamsOf({ suggestion, waitingTeams }: NextMatch): TeamIdentity[] {
  return suggestion ? [suggestion.teamA, suggestion.teamB, ...waitingTeams] : waitingTeams
}

/** Also while a match is played, when no other is suggested. */
export function teamsInGame({ session, next }: { session: Session; next: NextMatch | undefined }): readonly TeamIdentity[] {
  return next?.suggestion ? teamsOf(next) : session.teams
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

/** The goals of the match without anybody, the one of the Time A first, with who can go to them. */
export function emptyGoalsOf({ teams }: Pick<Session, "teams">, goals: NextMatch["goals"], pair: Pair): EmptyGoal[] {
  return [pair.teamAId, pair.teamBId].flatMap((teamId) => {
    const team = teams.find(({ id }) => id === teamId)
    const missing = goals?.missingGoalkeepers.find(({ slot }) => defenderId(slot, pair) === teamId)
    return team && missing ? [{ ...missing, key: goalKeyOf(missing.slot), team }] : []
  })
}

/** What another device changed in the match to come, in sentences. `chosen` is `null` while the suggestion stands. */
export function changesBetween(before: Gap, now: Gap, chosen: Pair | null): string[] {
  if (before.next.lastMatchId !== now.next.lastMatchId) return []
  return [
    ...(isSamePair(pairOf(before.next, null), pairOf(now.next, null)) ? [] : [CHANGE_TEXTS.suggestion]),
    ...changedTeams(before, now, chosen).map(({ name }) => CHANGE_TEXTS.team(name)),
  ]
}

/** The same, without what the new team does by itself: two teams that always play each other become a choice. */
export function changesWhileForming(before: Gap, now: Gap, chosen: Pair | null): string[] {
  const hadChoice = before.session.teams.length > 2
  return changesBetween(before, now, chosen).filter((text) => hadChoice || text !== CHANGE_TEXTS.suggestion)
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
  const isGoalEmpty = gap.next.missingGoalkeeperSlots.some((slot) => defenderId(slot, pair) === teamId)
  return [...players.map(({ id }) => id).toSorted(), isGoalEmpty].join()
}

/** `ownVest` is the color that the person chose, which the free one does not replace. */
export function offerChanges(before: NewTeamOffer, now: NewTeamOffer, ownVest: VestColor | null): string[] {
  const isAnotherTeam = !ownVest && comparableVestName(before.vest.name) !== comparableVestName(now.vest.name)
  return [
    ...(isSameList(before.players, now.players) ? [] : [CHANGE_TEXTS.entering]),
    ...(isAnotherTeam ? [CHANGE_TEXTS.newTeam(teamNameOf(now.vest))] : []),
  ]
}

/** The team is called by its color. */
export function teamNameOf({ name }: Pick<VestColor, "name">): string {
  return `Time ${name}`
}

/** For who had marked somebody to leave. */
export function rotationChanges(before: NextMatch["rotation"], now: NextMatch["rotation"]): string[] {
  if (!before) return []
  if (!now) return [CHANGE_TEXTS.rotationGone]
  if (before.team.id !== now.team.id) return [CHANGE_TEXTS.queueTeam(now.team.name)]
  if (before.leavingCount !== now.leavingCount) return [CHANGE_TEXTS.leavingCount(now.leavingCount)]
  return isSameList(before.entering, now.entering) ? [] : [CHANGE_TEXTS.entering]
}

export function idsOf(players: readonly { id: string }[]): string[] {
  return players.map(({ id }) => id)
}

function isSameList(before: readonly { id: string }[], now: readonly { id: string }[]): boolean {
  return idsOf(before).join() === idsOf(now).join()
}

function isPlaying({ teamAId, teamBId }: Pair, teamId: string): boolean {
  return teamId === teamAId || teamId === teamBId
}
