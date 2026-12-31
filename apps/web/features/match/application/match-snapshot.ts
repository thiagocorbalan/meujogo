import type { AttendanceResponse, GroupSummary, Session } from "@meujogo/shared"
import type { ReceivedMatch } from "./match-gateway"

const MAX_AGE_MS = 24 * 60 * 60 * 1000

/** A match with everything that its screen reads, as it was kept on the device. */
export type Snapshot = {
  accountId: string
  matchId: string
  group: GroupSummary
  match: ReceivedMatch
  session: Session & { changeover: null }
  /** Who can come in, only for who operates the match. */
  attendance: AttendanceResponse | null
}

export type SnapshotSource = Omit<Snapshot, "session"> & { session: Session }

/** What tells whether one still holds. */
export type SnapshotHeader = {
  accountId: string
  matchId: string
  group: Pick<GroupSummary, "id" | "slug">
  match: Pick<ReceivedMatch, "status" | "receivedAtWallMs">
}

type InMatch = { readonly matchId: string }

/** A clock that was put back must not hold it for ever. */
export function isTooOld({ match: { receivedAtWallMs } }: Pick<SnapshotHeader, "match">, wallMs: number): boolean {
  return Math.abs(wallMs - receivedAtWallMs) > MAX_AGE_MS
}

/** Nothing else happens in it, also not by what was marked here. */
export function isOver({ matchId, match }: Pick<SnapshotHeader, "matchId" | "match">, unsent: readonly InMatch[]): boolean {
  return match.status === "finished" && !unsent.some((one) => one.matchId === matchId)
}

export type SnapshotReader = {
  accountId: string
  /** Those that the account can still open. */
  groupIds: readonly string[]
  /** Where the account still has something to send. */
  unsent: readonly InMatch[]
  wallMs: number
}

export function isStillOf(one: SnapshotHeader, { accountId, groupIds, unsent, wallMs }: SnapshotReader): boolean {
  return one.accountId === accountId && groupIds.includes(one.group.id) && !isTooOld(one, wallMs) && !isOver(one, unsent)
}

/** What the API last said about a group, or about something of the group. */
export type GroupAnswer = {
  /** `undefined` for the group itself. */
  area: unknown
  isMissing: boolean
  /** Of the error, when it was one. */
  status: number | undefined
}

/** Only of the group itself and of its sessions: the other areas have rules of their own. */
export function takesGroupAway({ area, isMissing, status }: GroupAnswer): boolean {
  if (area === undefined && isMissing) return true
  return (area === undefined || area === "sessions") && status === 403
}
