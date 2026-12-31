import type { QueryClient, QueryState } from "@tanstack/react-query"
import { ApiError } from "../../../lib/api-client"
import { deviceMoment } from "../../../lib/device-clock"
import { groupsOf, restoreAccess } from "../../access/access-query"
import { groupQuery } from "../../group-shell/group-queries"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { matchesKey, sessionQuery } from "../../sessions/session-queries"
import { isOperatorRole } from "../../sessions/session-roles"
import { matchesWithCommands } from "../adapters/device-command-queue"
import { clearActiveAccount, forgetSnapshots, isTooOld, readSnapshot, setActiveAccount, writeSnapshot, type Snapshot } from "../adapters/device-snapshots"
import type { ReceivedMatch } from "../application/match-gateway"
import { matchQuery, type MatchPlace } from "./match-queries"

/** Of anybody. What waits to be sent stays, because it belongs to who marked it. */
export async function forgetEverySnapshot(): Promise<void> {
  await quietly(() => Promise.all([clearActiveAccount(), forgetSnapshots(() => true)]))
}

export async function forgetSnapshotsOfGroup(slug: string): Promise<void> {
  await quietly(() => forgetSnapshots(({ group }) => group.slug === slug))
}

/** Leaves what the account can still open, which has these groups. */
export async function tidySnapshots(accountId: string, groupIds: readonly string[]): Promise<void> {
  const now = Date.now()
  const unsent = await matchesWithCommands(accountId, now)
  await quietly(() =>
    forgetSnapshots((one) => {
      const isOver = one.match.status === "finished" && !unsent.some(({ matchId }) => matchId === one.matchId)
      return one.accountId !== accountId || !groupIds.includes(one.group.id) || isTooOld(one, now) || isOver
    })
  )
}

/** Keeps on the device each match that this account reads, until it is over or the API refuses it. Returns what stops it. */
export function followMatches(queryClient: QueryClient, accountId: string): () => void {
  // One at a time, so that an older one never lands on a newer one.
  let last = quietly(() => setActiveAccount(accountId))
  const next = (work: () => Promise<unknown>) => (last = last.then(() => quietly(work)))

  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || (event.action.type !== "success" && event.action.type !== "error")) return
    const [root, slug, area, , sessionId] = event.query.queryKey
    const isGroup = area === undefined
    if (root !== "groups" || typeof slug !== "string" || !(isGroup || area === "sessions")) return
    if (isRefused(event.query.state, isGroup)) return void next(() => forgetSnapshotsOfGroup(slug))
    if (typeof sessionId !== "string") return
    void next(() => keepMatchesOf(queryClient, { slug, sessionId }, accountId))
  })
}

function isRefused({ data, error }: QueryState, isGroup: boolean): boolean {
  return (isGroup && data === null) || (error instanceof ApiError && error.status === 403)
}

async function keepMatchesOf(queryClient: QueryClient, { slug, sessionId }: Omit<MatchPlace, "matchId">, accountId: string): Promise<void> {
  const matches = queryClient.getQueriesData<ReceivedMatch | null>({ queryKey: matchesKey(slug, sessionId) })
  for (const [queryKey, match] of matches) {
    if (match !== undefined) await keepMatch(queryClient, { slug, sessionId, matchId: String(queryKey.at(-1)) }, accountId, match)
  }
}

async function keepMatch(queryClient: QueryClient, { slug, sessionId, matchId }: MatchPlace, accountId: string, match: ReceivedMatch | null) {
  if (match === null || (await isOver(match, accountId))) return forgetSnapshots((one) => one.matchId === matchId)
  const session = queryClient.getQueryData(sessionQuery(slug, sessionId).queryKey)
  const detail = queryClient.getQueryData(groupQuery(slug).queryKey)
  // The address can be an old one of the group.
  const group = groupsOf(queryClient, accountId).find((one) => (detail ? one.id === detail.id : one.slug === slug))
  if (!session || !group) return
  const attendance = isOperatorRole(group.role) ? queryClient.getQueryData(attendanceQuery(slug, sessionId).queryKey) : undefined
  await writeSnapshot({ accountId, matchId, group: { ...group, slug }, match, session, attendance: attendance ?? null })
}

async function isOver({ id, status }: ReceivedMatch, accountId: string): Promise<boolean> {
  if (status !== "finished") return false
  const unsent = await matchesWithCommands(accountId, Date.now())
  return !unsent.some(({ matchId }) => matchId === id)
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
