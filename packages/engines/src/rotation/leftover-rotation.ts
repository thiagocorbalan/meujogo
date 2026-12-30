import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"
import { opponentOf } from "./finished-match.ts"
import type { FinishedMatch } from "./types.ts"
import { assertFinishedMatch, assertPlayedIn } from "./validation.ts"

const LEFTOVER_POLICIES = [
  "rotate_loser",
  "substitution_only",
  "distribute",
] as const

export type LeftoverPolicy = (typeof LEFTOVER_POLICIES)[number]

export interface LeftoverRotationInput {
  readonly policy: LeftoverPolicy
  readonly teamCount: number
  /** Player ids, from the first to enter to the last. */
  readonly queue: readonly string[]
  readonly playersPerTeam: number
  readonly lastMatch: FinishedMatch
  /** The team chosen to receive the queue, which only a draw asks. */
  readonly queueTeamId?: string | undefined
}

export interface QueueTeamMissing {
  readonly status: "queue_team_missing"
}

export interface LeftoverRotationReady {
  readonly status: "ready"
  /** The team that receives the queue, and that the others leave. */
  readonly teamId: string
  readonly enteringPlayerIds: readonly string[]
  readonly leavingCount: number
  readonly stillQueuedPlayerIds: readonly string[]
}

export type LeftoverRotation =
  | { readonly status: "nothing_to_do" }
  | QueueTeamMissing
  | LeftoverRotationReady

export function leftoverRotation(
  input: LeftoverRotationInput
): LeftoverRotation {
  assertInput(input)
  const { policy, teamCount, queue, playersPerTeam } = input
  if (policy !== "rotate_loser" || teamCount !== 2 || queue.length === 0) {
    return { status: "nothing_to_do" }
  }

  const teamId = receivingTeamOf(input)
  if (teamId === undefined) return { status: "queue_team_missing" }

  const enteringPlayerIds = queue.slice(0, playersPerTeam)
  return {
    status: "ready",
    teamId,
    enteringPlayerIds,
    leavingCount: enteringPlayerIds.length,
    stillQueuedPlayerIds: queue.slice(playersPerTeam),
  }
}

function receivingTeamOf({
  lastMatch,
  queueTeamId,
}: LeftoverRotationInput): string | undefined {
  return lastMatch.winnerId === null
    ? queueTeamId
    : opponentOf(lastMatch, lastMatch.winnerId)
}

function assertInput({
  policy,
  teamCount,
  queue,
  playersPerTeam,
  lastMatch,
  queueTeamId,
}: LeftoverRotationInput): void {
  if (!LEFTOVER_POLICIES.includes(policy)) {
    throw new RangeError(`unknown leftover policy: ${policy}`)
  }
  assertIntegerAtLeast("teamCount", teamCount, 2)
  assertIntegerAtLeast("playersPerTeam", playersPerTeam, 1)
  assertUniqueIds(
    "queue",
    queue.map((id) => ({ id }))
  )
  assertFinishedMatch(lastMatch)
  if (queueTeamId !== undefined) {
    assertPlayedIn(lastMatch, "queueTeamId", queueTeamId)
  }
}
