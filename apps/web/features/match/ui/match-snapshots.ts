import type { QueryClient, QueryState } from "@tanstack/react-query"
import { ApiError } from "../../../lib/api-client"
import { deviceMoment } from "../../../lib/device-clock"
import { groupsOf, restoreAccess } from "../../access/access-query"
import { groupQuery } from "../../group-shell/group-queries"
import { attendanceQuery, isRefusal } from "../../sessions/attendance-queries"
import { matchesKey, sessionQuery } from "../../sessions/session-queries"
import { isOperatorRole } from "../../sessions/session-roles"
import { matchesWithCommands } from "../adapters/device-command-queue"
import { activeAccount, forgetEverySnapshot, forgetPlayersOf, forgetSnapshots, forgetSnapshotsOf, readSnapshot, setActiveAccount, writeSnapshot } from "../adapters/device-snapshots"
import type { ReceivedMatch } from "../application/match-gateway"
import { isOver, isStillOf, takesGroupAway, type Snapshot } from "../application/match-snapshot"
import { peopleOf } from "./kept-commands"
import { matchQuery, type MatchPlace } from "./match-queries"
import { nightSquadOf } from "./night-squad"

/** Nothing of the account opens on this device any more, or of anybody without one. What waits to be sent stays. */
export function forgetDeviceAccount(accountId?: string): Promise<void> {
  return quietly(() => (accountId === undefined ? forgetEverySnapshot() : forgetSnapshotsOf(accountId)))
}

export function forgetSnapshotsOfGroup(slug: string): Promise<void> {
  return quietly(() => forgetSnapshots(({ group }) => group.slug === slug))
}

/** Whether the device now belongs to somebody else, or to nobody. One that does not answer changes nothing. */
export async function hasLeftDevice(accountId: string): Promise<boolean> {
  return (await activeAccount().catch(() => accountId)) !== accountId
}

/** The last answer of the API about something of the group forbids it. */
export function isGroupRefused(queryClient: QueryClient, slug: string): boolean {
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: ["groups", slug] })
    .some(({ queryKey: [, , area], state }) => isRefused(state, area))
}

/** Leaves what the account can still open, which has these groups. */
export async function tidySnapshots(accountId: string, groupIds: readonly string[]): Promise<void> {
  const wallMs = Date.now()
  await quietly(async () => {
    const unsent = await matchesWithCommands(accountId, wallMs)
    await forgetSnapshots((one) => !isStillOf(one, { accountId, groupIds, unsent, wallMs }))
  })
}

/** An answer of the API, or a list that is no longer for who is signed in. */
const CHANGES: ReadonlySet<string> = new Set(["success", "error", "setState"])

/**
 * Keeps on the device each match that this account reads, until it is over or the API refuses it. The device is of the
 * account only from the moment that the API confirms who it is. Returns what stops it.
 */
export function followMatches(queryClient: QueryClient, accountId: string, isConfirmed: boolean): () => void {
  // One at a time, so that an older one never lands on a newer one.
  let last = isConfirmed ? quietly(() => setActiveAccount(accountId)) : Promise.resolve()
  const next = (work: () => Promise<unknown>) => (last = last.then(() => quietly(work)))

  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || !CHANGES.has(event.action.type)) return
    const [root, slug, area, kind, sessionId] = event.query.queryKey
    if (root !== "groups" || typeof slug !== "string") return
    if (isRefused(event.query.state, area)) return void next(() => forgetSnapshotsOfGroup(slug))
    if (area !== "sessions" || typeof sessionId !== "string" || isGroupRefused(queryClient, slug)) return
    if (kind === "attendance" && isRefusal(event.query.state.error)) void next(() => forgetPlayersOf(sessionId))
    void next(() => keepMatchesOf(queryClient, { slug, sessionId }, accountId))
  })
}

function isRefused({ data, error }: QueryState, area: unknown): boolean {
  return takesGroupAway({ area, isMissing: data === null, status: error instanceof ApiError ? error.status : undefined })
}

async function keepMatchesOf(queryClient: QueryClient, { slug, sessionId }: Omit<MatchPlace, "matchId">, accountId: string): Promise<void> {
  const matches = queryClient.getQueriesData<ReceivedMatch | null>({ queryKey: matchesKey(slug, sessionId) })
  for (const [queryKey, match] of matches) {
    if (match !== undefined) await keepMatch(queryClient, { slug, sessionId, matchId: String(queryKey.at(-1)) }, accountId, match)
  }
}

async function keepMatch(queryClient: QueryClient, { slug, sessionId, matchId }: MatchPlace, accountId: string, match: ReceivedMatch | null) {
  const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
  const isGone = match === null || session === null || (match.status === "finished" && isOver({ matchId, match }, await matchesWithCommands(accountId, Date.now())))
  if (isGone) return forgetSnapshots((one) => one.matchId === matchId)
  const detail = queryClient.getQueryData(groupQuery(slug).queryKey)
  // The address can be an old one of the group.
  const group = groupsOf(queryClient, accountId).find((one) => (detail ? one.id === detail.id : one.slug === slug))
  if (!session || !group) return
  const attendance = isOperatorRole(group.role) ? queryClient.getQueryData(attendanceQuery(slug, sessionId).queryKey) : undefined
  const kept = { accountId, matchId, group: { ...group, slug }, session }
  if (!attendance?.isRefused) return writeSnapshot({ ...kept, match, attendance: attendance ?? null })
  const server = { match, assistsEnabled: session.config.assistsEnabled, squad: nightSquadOf(session, attendance) }
  const people = peopleOf(queryClient, { slug, sessionId, matchId }, accountId, server)
  await writeSnapshot({ ...kept, match: { ...match, people }, attendance: null })
}

/** Puts back what was kept of the match, already old, so that the API is asked about all of it. */
export async function restoreMatch(queryClient: QueryClient, place: MatchPlace): Promise<Snapshot | null> {
  const snapshot = await readSnapshot(place, deviceMoment()).catch(() => null)
  if (!snapshot) return null
  const { slug, sessionId } = place
  const { accountId, group, match, session, attendance } = snapshot
  const old = { updatedAt: 0 }
  restoreAccess(queryClient, accountId, group)
  queryClient.setQueryData(matchQuery(place).queryKey, match, old)
  queryClient.setQueryData(sessionQuery(slug, sessionId).queryKey, session, old)
  if (attendance) queryClient.setQueryData(attendanceQuery(slug, sessionId).queryKey, attendance, old)
  return snapshot
}

/** Without them, the match is only not there with no network. */
async function quietly(work: () => Promise<unknown>): Promise<void> {
  try {
    await work()
  } catch {
    // The device can refuse to keep anything.
  }
}
