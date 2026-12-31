import { attendancePlayerSchema, attendanceResponseSchema, groupSummarySchema, matchSchema, playerIdentitySchema, sessionSchema } from "@meujogo/shared"
import { z } from "zod"
import type { DeviceMoment, Received } from "../../../lib/server-clock"
import { createStorage, DEVICE, SNAPSHOTS, type Storage, type StoreName } from "./device-storage"

const ACTIVE_ACCOUNT = "account"
const MAX_AGE_MS = 24 * 60 * 60 * 1000

const nothing = z.unknown().transform(() => null)
const nobodysPhoto = { avatarUrl: nothing }
const personSchema = playerIdentitySchema.extend(nobodysPhoto)
const receivedShape = { receivedAtMs: z.number(), receivedAtWallMs: z.number() }

const { teams, venue, changeover } = sessionSchema.shape
const { a: matchTeam } = matchSchema.shape.teams.shape
const matchTeamSchema = matchTeam.extend({ players: z.array(matchTeam.shape.players.element.extend(nobodysPhoto)) })

/** What the screen of a match needs to be read again. What the schemas of the API do not name is left out. */
const snapshotSchema = z.object({
  /** An id, never an e-mail. */
  accountId: z.string().regex(/^[\w-]+$/),
  matchId: z.uuid(),
  group: groupSummarySchema.extend({ emblemUrl: nothing }),
  match: matchSchema.extend({
    ...receivedShape,
    teams: z.object({ a: matchTeamSchema, b: matchTeamSchema }),
    people: z.array(personSchema),
  }),
  session: sessionSchema.extend({
    venue: venue.extend({ address: nothing, mapsUrl: nothing }),
    teams: z.array(teams.element.extend({ players: z.array(personSchema) })),
    queue: z.array(personSchema),
    setup: nothing,
    changeover: changeover.unwrap().extend(receivedShape).nullable(),
    result: nothing,
  }),
  /** Who can come in, only for who operates the match. */
  attendance: attendanceResponseSchema.extend({ players: z.array(attendancePlayerSchema.extend(nobodysPhoto)) }).nullable(),
})

export type Snapshot = z.infer<typeof snapshotSchema>

/** Any part of one, by which it is found. */
const headerSchema = z.object({ accountId: z.string(), matchId: z.string(), group: z.object({ id: z.string(), slug: z.string() }), match: snapshotSchema.shape.match.pick({ status: true, receivedAtWallMs: true }) })

export type SnapshotHeader = z.infer<typeof headerSchema>

/** Takes the place of the one before it. Another tab may have signed the account out, and then nothing is kept. */
export async function writeSnapshot(snapshot: z.input<typeof snapshotSchema>): Promise<void> {
  const kept = snapshotSchema.parse(snapshot)
  if ((await activeAccount()) !== kept.accountId) return
  await inStore(SNAPSHOTS, ({ run }) => run("readwrite", (snapshots) => snapshots.put(kept)))
}

/** The match as the active account last read it, with the clocks of now. `null` when it cannot be shown. */
export async function readSnapshot({ slug, sessionId, matchId }: { slug: string; sessionId: string; matchId: string }, now: DeviceMoment): Promise<Snapshot | null> {
  const accountId = await activeAccount()
  if (accountId === null) return null
  const stored = await inStore(SNAPSHOTS, ({ run }) => run<unknown>("readonly", (snapshots) => snapshots.get([accountId, matchId])))
  if (stored === undefined) return null
  const snapshot = snapshotSchema.safeParse(stored).data
  if (!snapshot || isTooOld(snapshot, now.wallMs)) {
    await forgetSnapshots((one) => one.accountId === accountId && one.matchId === matchId)
    return null
  }
  if (snapshot.group.slug !== slug || snapshot.session.id !== sessionId || snapshot.match.id !== matchId) return null
  const { match, session } = snapshot
  return {
    ...snapshot,
    match: sinceThisPage(match, now),
    session: { ...session, changeover: session.changeover && sinceThisPage(session.changeover, now) },
  }
}

export async function activeAccount(): Promise<string | null> {
  const accountId = await inStore(DEVICE, ({ run }) => run<unknown>("readonly", (device) => device.get(ACTIVE_ACCOUNT)))
  return typeof accountId === "string" ? accountId : null
}

/** From now on, only what is of this account opens. */
export async function setActiveAccount(accountId: string): Promise<void> {
  await inStore(DEVICE, ({ run }) => run("readwrite", (device) => device.put(accountId, ACTIVE_ACCOUNT)))
}

/** Of anybody. What waits to be sent stays, because it belongs to who marked it. */
export async function forgetEverySnapshot(): Promise<void> {
  await Promise.allSettled([
    inStore(DEVICE, ({ run }) => run("readwrite", (device) => device.clear())),
    inStore(SNAPSHOTS, ({ run }) => run("readwrite", (snapshots) => snapshots.clear())),
  ])
}

/** One that is broken goes too. */
export async function forgetSnapshots(isForgotten: (snapshot: SnapshotHeader) => boolean): Promise<void> {
  await inStore(SNAPSHOTS, ({ run }) =>
    run("readwrite", (snapshots) => {
      const reading = snapshots.openCursor()
      reading.onsuccess = () => {
        const cursor = reading.result
        if (!cursor) return
        const header = headerSchema.safeParse(cursor.value).data
        if (!header || isForgotten(header)) cursor.delete()
        cursor.continue()
      }
    })
  )
}

export function isTooOld({ match: { receivedAtWallMs } }: Pick<SnapshotHeader, "match">, wallMs: number): boolean {
  return Math.abs(wallMs - receivedAtWallMs) > MAX_AGE_MS
}

/** The clock that nobody can adjust starts over with each page, so only the one on the wall tells how long ago it was. */
function sinceThisPage<Answer extends Received<{ serverNow: string }>>(answer: Answer, { ms, wallMs }: DeviceMoment): Answer {
  return { ...answer, receivedAtMs: ms - Math.max(0, wallMs - answer.receivedAtWallMs) }
}

async function inStore<Result>(name: StoreName, work: (storage: Storage) => Promise<Result>): Promise<Result> {
  const storage = createStorage(name)
  try {
    return await work(storage)
  } finally {
    storage.close()
  }
}
