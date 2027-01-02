import type { CommandQueue, RejectedCommand } from "../application/command-queue"
import { isForgettable } from "../application/queue-rules"
import { BY_MATCH, COMMANDS, createStorage, DATABASE, StorageUnavailable, type Storage } from "./device-storage"
import { createMemoryCommandQueue } from "./memory-command-queue"
import { headerOf, newRecordSchema, queuedOf, recordOf, rejectedOf, rejectionElsewhereSchema, type CommandRecord } from "./queue-records"

/** Of an account in a match. */
export type QueueOwner = Pick<CommandRecord, "accountId" | "slug" | "sessionId" | "matchId">

/** On the device, whatever happens to the page. Without a storage that opens, as good as the memory of the page. */
export function createDeviceCommandQueue(owner: QueueOwner): CommandQueue {
  const { accountId, sessionId, matchId } = owner
  const storage = createStorage(COMMANDS)
  const memory = createMemoryCommandQueue()
  const name = `${DATABASE} ${accountId} ${matchId}`
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name)

  const onDevice: Pick<CommandQueue, "append" | "read" | "settle" | "reject" | "dismissRejected"> = {
    async append(given) {
      const record = newRecordSchema.parse({ ...owner, ...given, refusalCode: null })
      const key = await storage.run("readwrite", (commands) => commands.add(record))
      channel?.postMessage(null)
      return { ...given, key: Number(key) }
    },
    async read() {
      const stored = await storage.run("readonly", (commands) => commands.index(BY_MATCH).getAll([accountId, matchId]))
      const records = (await withoutBroken(storage, stored)).filter((record) => record.sessionId === sessionId)
      return {
        pending: records.filter(({ refusalCode }) => refusalCode === null).map(queuedOf),
        rejected: records.flatMap((record) => rejectedOf(record) ?? []),
      }
    },
    async settle(keys) {
      await storage.run("readwrite", (commands) => remove(commands, keys))
      channel?.postMessage(null)
    },
    async reject(key, code, dependents) {
      await storage.run("readwrite", (commands) => {
        remove(commands, dependents)
        const reading = commands.get(key)
        reading.onsuccess = () => {
          // As it is there, with what only a newer version of the app knows.
          if (recordOf(reading.result)) commands.put({ ...reading.result, refusalCode: code })
        }
      })
      channel?.postMessage({ key, code })
    },
    dismissRejected: (keys) => onDevice.settle(keys),
  }

  async function wherePossible<Result>(act: (queue: typeof onDevice) => Promise<Result>): Promise<Result> {
    try {
      return await act(onDevice)
    } catch (error) {
      if (!(error instanceof StorageUnavailable)) throw error
      return act(memory)
    }
  }

  return {
    append: (given) => wherePossible((queue) => queue.append(given)),
    read: () => wherePossible((queue) => queue.read()),
    settle: (keys) => wherePossible((queue) => queue.settle(keys)),
    reject: (...rejection) => wherePossible((queue) => queue.reject(...rejection)),
    dismissRejected: (keys) => wherePossible((queue) => queue.dismissRejected(keys)),
    async runAsOnlySender(send) {
      // Without locks two tabs can send the same command, and the server takes it once.
      if (!navigator.locks) return send()
      let hasStarted = false
      try {
        return await navigator.locks.request(name, () => {
          hasStarted = true
          return send()
        })
      } catch (error) {
        if (hasStarted) throw error
        return send()
      }
    },
    subscribe(onChange) {
      const listen = ({ data }: MessageEvent<unknown>) => onChange(rejectionElsewhereSchema.safeParse(data).data ?? null)
      channel?.addEventListener("message", listen)
      return () => channel?.removeEventListener("message", listen)
    },
    close() {
      channel?.close()
      storage.close()
    },
  }
}

/**
 * The matches for which the account still has something on this device, which rejects when it cannot tell. What nobody
 * will read any more goes away.
 */
export async function matchesWithCommands(accountId: string, wallMs: number): Promise<QueueOwner[]> {
  return ownersOf(await recordsOf(accountId, wallMs))
}

/** What the server refused to the account in any match, and nobody told yet. Rejects when the device cannot tell. */
export async function refusedOnDevice(accountId: string, wallMs: number): Promise<{ owner: QueueOwner; one: RejectedCommand }[]> {
  return (await recordsOf(accountId, wallMs)).flatMap((record) => {
    const one = rejectedOf(record)
    return one ? [{ owner: record, one }] : []
  })
}

async function recordsOf(accountId: string, wallMs: number): Promise<CommandRecord[]> {
  const storage = createStorage(COMMANDS)
  try {
    const stored = await storage.run<unknown[]>("readonly", (commands) => commands.getAll())
    const old = stored.filter((one) => {
      const header = headerOf(one)
      return header !== null && isForgettable(header, wallMs)
    })
    if (old.length > 0) await storage.run("readwrite", (commands) => remove(commands, old.map(keyOf))).catch(() => {})
    const records = await withoutBroken(storage, stored.filter((one) => !old.includes(one)))
    return records.filter((record) => record.accountId === accountId)
  } finally {
    storage.close()
  }
}

/** Of each match, with the address of the group that most of its commands have: it can change, and the old one still works. */
function ownersOf(records: readonly CommandRecord[]): QueueOwner[] {
  const places = new Set(records.map(({ sessionId, matchId }) => `${sessionId} ${matchId}`))
  return [...places].flatMap((place) => {
    const ofMatch = records.filter(({ sessionId, matchId }) => `${sessionId} ${matchId}` === place)
    const timesOf = (slug: string) => ofMatch.filter((one) => one.slug === slug).length
    const [first] = ofMatch.toReversed().toSorted((one, other) => timesOf(other.slug) - timesOf(one.slug))
    return first ? [{ accountId: first.accountId, slug: first.slug, sessionId: first.sessionId, matchId: first.matchId }] : []
  })
}

/** What this version can use. The others stay for the one that kept them. */
async function withoutBroken(storage: Storage, stored: readonly unknown[] = []): Promise<CommandRecord[]> {
  const broken = stored.filter((one) => headerOf(one) === null)
  if (broken.length > 0) await storage.run("readwrite", (commands) => remove(commands, broken.map(keyOf))).catch(() => {})
  return stored.flatMap((one) => recordOf(one) ?? [])
}

/** The storage gives one to each, whatever is in it. */
function keyOf(stored: unknown): number {
  return Number((stored as { key: unknown }).key)
}

function remove(commands: IDBObjectStore, keys: readonly number[]): void {
  keys.forEach((key) => commands.delete(key))
}
