import { assertUniqueIds } from "../validation.ts"
import type {
  LeftoverRotationReady,
  QueueTeamMissing,
} from "./leftover-rotation.ts"

export interface ApplyLeftoverRotationInput {
  readonly rotation: QueueTeamMissing | LeftoverRotationReady
  /** Who is in the team that receives the queue, before the rotation. */
  readonly teamPlayerIds: readonly string[]
  /** In the order they go to the end of the queue. */
  readonly leavingPlayerIds: readonly string[]
}

export interface LeftoverMove {
  readonly teamId: string
  readonly playerInId: string
  readonly playerOutId: string
}

export interface LeftoverRotationApplied {
  readonly accepted: true
  readonly moves: LeftoverMove[]
  readonly queue: string[]
}

export type LeftoverRotationRefusal =
  | "queue_team_missing"
  | "wrong_leaving_count"
  | "player_repeated"
  | "not_in_team"

export interface LeftoverRotationRefused {
  readonly accepted: false
  readonly refusal: LeftoverRotationRefusal
}

export function applyLeftoverRotation({
  rotation,
  teamPlayerIds,
  leavingPlayerIds,
}: ApplyLeftoverRotationInput):
  LeftoverRotationApplied | LeftoverRotationRefused {
  if (rotation.status === "queue_team_missing") {
    return refused("queue_team_missing")
  }
  assertPlayers(rotation, teamPlayerIds)

  if (leavingPlayerIds.length !== rotation.leavingCount) {
    return refused("wrong_leaving_count")
  }
  if (new Set(leavingPlayerIds).size < leavingPlayerIds.length) {
    return refused("player_repeated")
  }
  if (!leavingPlayerIds.every((id) => teamPlayerIds.includes(id))) {
    return refused("not_in_team")
  }
  return {
    accepted: true,
    moves: rotation.enteringPlayerIds.map((playerInId, index) => ({
      teamId: rotation.teamId,
      playerInId,
      playerOutId: leavingPlayerIds[index],
    })),
    queue: [...rotation.stillQueuedPlayerIds, ...leavingPlayerIds],
  }
}

function assertPlayers(
  {
    enteringPlayerIds,
    leavingCount,
    stillQueuedPlayerIds,
  }: LeftoverRotationReady,
  teamPlayerIds: readonly string[]
): void {
  if (leavingCount !== enteringPlayerIds.length) {
    throw new RangeError(
      `leavingCount must match the ${String(enteringPlayerIds.length)} players entering, got ${String(leavingCount)}`
    )
  }
  assertUniqueIds(
    "the team and the queue",
    [...teamPlayerIds, ...enteringPlayerIds, ...stillQueuedPlayerIds].map(
      (id) => ({ id })
    )
  )
}

function refused(refusal: LeftoverRotationRefusal): LeftoverRotationRefused {
  return { accepted: false, refusal }
}
