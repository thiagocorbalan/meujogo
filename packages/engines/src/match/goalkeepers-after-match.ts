import type { FieldTeams } from "../field-teams.ts"
import {
  goalkeeperSlots,
  includesSlot,
  isSameSlot,
  teamDefendedBy,
} from "../goalkeepers/slots.ts"
import type {
  GoalkeeperMode,
  GoalkeeperRequest,
  GoalkeeperSlot,
  SessionPlayer,
} from "../goalkeepers/types.ts"
import type { MatchEvent, MatchStay } from "./types.ts"

export interface GoalkeepersAfterMatchInput {
  readonly mode: GoalkeeperMode
  readonly match: FieldTeams
  /** Of every goal, as they were before the match ended. */
  readonly chosen: readonly GoalkeeperRequest[]
  /** With no match on the field. */
  readonly players: readonly SessionPlayer[]
  /** Everyone who passed by the match, in the order they were recorded. */
  readonly stays: readonly MatchStay[]
  /** Of the match before this one, that has the changes made between the two. */
  readonly eventsBefore: readonly MatchEvent[]
}

/**
 * Each goal of the match stays with the last one who defended it and can go on or, without
 * any, who gave it to somebody before the match. Who has a team or waits in the queue was
 * there for a single match.
 */
export function goalkeepersAfterMatch({
  mode,
  match,
  chosen,
  players,
  stays,
  eventsBefore,
}: GoalkeepersAfterMatchInput): GoalkeeperRequest[] {
  const available = players
    .filter(({ situation }) => situation === "available_goalkeeper")
    .map(({ id }) => id)
  const slots = goalkeeperSlots(mode, [match.teamAId, match.teamBId])
  const others = chosen.filter(
    ({ slot, playerId }) =>
      available.includes(playerId) && !includesSlot(slots, slot)
  )
  const kept: GoalkeeperRequest[] = []
  const defended = latestInGoal(stays).map(({ teamId, playerId }) => ({
    slot: slots.find((one) => teamDefendedBy(one, match) === teamId),
    playerId,
  }))
  for (const { slot, playerId } of [
    ...defended,
    ...latestToGive(eventsBefore),
  ]) {
    if (!slot || !includesSlot(slots, slot)) continue
    if (!available.includes(playerId)) continue
    const taken = [...others, ...kept]
    if (!isTaken(taken, slot, playerId)) kept.push({ slot, playerId })
  }
  const inOrder = slots.flatMap((slot) =>
    kept.filter((goal) => isSameSlot(goal.slot, slot))
  )
  return [...others, ...inOrder]
}

function isTaken(
  taken: readonly GoalkeeperRequest[],
  slot: GoalkeeperSlot,
  playerId: string
): boolean {
  return taken.some(
    (goal) => goal.playerId === playerId || isSameSlot(goal.slot, slot)
  )
}

function latestToGive(events: readonly MatchEvent[]): GoalkeeperRequest[] {
  return events
    .flatMap((event) => {
      if (event.type !== "goalkeeper_change") return []
      const { slot, relatedPlayerId, isBetweenMatches, isVoided } = event
      const gaveTheGoal = isBetweenMatches && !isVoided
      return gaveTheGoal && relatedPlayerId !== null
        ? [{ slot, playerId: relatedPlayerId }]
        : []
    })
    .toReversed()
}

function latestInGoal(stays: readonly MatchStay[]): MatchStay[] {
  const leftAt = ({ leftAtS }: MatchStay) => leftAtS ?? Infinity
  return (
    stays
      .filter(({ role }) => role === "goalkeeper")
      // Among those of the same second, the last one recorded comes first.
      .toReversed()
      .toSorted((one, other) =>
        leftAt(one) === leftAt(other)
          ? other.enteredAtS - one.enteredAtS
          : leftAt(other) - leftAt(one)
      )
  )
}
