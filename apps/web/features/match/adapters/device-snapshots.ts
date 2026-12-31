import type { DeviceMoment } from "../../../lib/server-clock"
import { createStorage, DEVICE, SNAPSHOTS, type Storage, type StoreName } from "./device-storage"
import { headerOf, readRecord, recordOf, snapshotOf, type Snapshot, type SnapshotHeader, type SnapshotRecord, type SnapshotSource } from "./snapshot-records"

export type { Snapshot } from "./snapshot-records"

const ACTIVE_ACCOUNT = "account"
const MAX_AGE_MS = 24 * 60 * 60 * 1000

/** Takes the place of the one before it. Another tab may have signed the account out, and then nothing is kept. */
export async function writeSnapshot(source: SnapshotSource): Promise<void> {
  const record = recordOf(source)
  await inStores([DEVICE, SNAPSHOTS], ({ run }) =>
    run("readwrite", (device, snapshots) => {
      const reading = device.get(ACTIVE_ACCOUNT)
      reading.onsuccess = () => {
        if (reading.result === record.accountId) snapshots.put(record)
      }
    })
  )
}

/** The match as the active account last read it, with the clocks of now. `null` when it cannot be shown. */
export async function readSnapshot({ slug, sessionId, matchId }: { slug: string; sessionId: string; matchId: string }, now: DeviceMoment): Promise<Snapshot | null> {
  const accountId = await activeAccount()
  if (accountId === null) return null
  const stored = await inStores([SNAPSHOTS], ({ run }) => run<unknown>("readonly", (snapshots) => snapshots.get([accountId, matchId])))
  if (stored === undefined) return null
  const record = readRecord(stored)
  if (!record || isTooOld(record, now.wallMs)) {
    await forgetSnapshots((one) => one.accountId === accountId && one.matchId === matchId)
    return null
  }
  const { group, session, match } = record
  if (group.slug !== slug || session.id !== sessionId || match.id !== matchId) return null
  return snapshotOf(record, sinceThisPage(record, now))
}

export async function activeAccount(): Promise<string | null> {
  const accountId = await inStores([DEVICE], ({ run }) => run<unknown>("readonly", (device) => device.get(ACTIVE_ACCOUNT)))
  return typeof accountId === "string" ? accountId : null
}

/** From now on, only what is of this account opens. */
export async function setActiveAccount(accountId: string): Promise<void> {
  await inStores([DEVICE], ({ run }) => run("readwrite", (device) => device.put(accountId, ACTIVE_ACCOUNT)))
}

/** Of anybody, and at once, so that nothing is kept in between. What waits to be sent stays, because it belongs to who marked it. */
export async function forgetEverySnapshot(): Promise<void> {
  await inStores([DEVICE, SNAPSHOTS], ({ run }) =>
    run("readwrite", (device, snapshots) => {
      device.clear()
      snapshots.clear()
    })
  )
}

/** The same, only for this account: another one may have signed in since then. */
export async function forgetSnapshotsOf(accountId: string): Promise<void> {
  await inStores([DEVICE, SNAPSHOTS], ({ run }) =>
    run("readwrite", (device, snapshots) => {
      const reading = device.get(ACTIVE_ACCOUNT)
      reading.onsuccess = () => {
        if (reading.result === accountId) device.clear()
      }
      deleteWhere(snapshots, (one) => one.accountId === accountId)
    })
  )
}

/** One that is broken goes too. */
export async function forgetSnapshots(isForgotten: (snapshot: SnapshotHeader) => boolean): Promise<void> {
  await inStores([SNAPSHOTS], ({ run }) => run("readwrite", (snapshots) => deleteWhere(snapshots, isForgotten)))
}

function deleteWhere(snapshots: IDBObjectStore, isForgotten: (snapshot: SnapshotHeader) => boolean): void {
  const reading = snapshots.openCursor()
  reading.onsuccess = () => {
    const cursor = reading.result
    if (!cursor) return
    const header = headerOf(cursor.value)
    if (!header || isForgotten(header)) cursor.delete()
    cursor.continue()
  }
}

export function isTooOld({ match: { receivedAtWallMs } }: Pick<SnapshotHeader, "match">, wallMs: number): boolean {
  return Math.abs(wallMs - receivedAtWallMs) > MAX_AGE_MS
}

/** The clock that nobody can adjust starts over with each page, so only the one on the wall tells how long ago it was. */
function sinceThisPage({ match }: SnapshotRecord, { ms, wallMs }: DeviceMoment): number {
  return ms - Math.max(0, wallMs - match.receivedAtWallMs)
}

async function inStores<Names extends readonly StoreName[], Result>(
  names: readonly [...Names],
  work: (storage: Storage<Names>) => Promise<Result>
): Promise<Result> {
  const storage = createStorage(...names)
  try {
    return await work(storage)
  } finally {
    storage.close()
  }
}
