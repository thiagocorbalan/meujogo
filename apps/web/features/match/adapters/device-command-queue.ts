import type { CommandQueue } from "../application/command-queue"
import { isForgettable } from "../application/queue-rules"
import { createMemoryCommandQueue } from "./memory-command-queue"
import { newRecordSchema, queuedOf, recordOf, rejectedOf, rejectionElsewhereSchema, type CommandRecord } from "./queue-records"

const DATABASE = "meujogo-match"
const VERSION = 1
const COMMANDS = "commands"
const BY_MATCH = "byMatch"
/** Some browsers never answer, and whoever is at the match does not wait for them. */
const OPENING_LIMIT_MS = 3_000
/** Another tab can hold the storage for as long as it wants, and neither the match nor the next command waits for it. */
const CHANGE_LIMIT_MS = 3_000

/** Of an account in a match. */
export type QueueOwner = Pick<CommandRecord, "accountId" | "slug" | "sessionId" | "matchId">

/** This device has no place to keep anything, which is not the same as one that failed to keep something. */
class StorageUnavailable extends Error {
  constructor(cause?: unknown) {
    super("The device has no storage", { cause })
    this.name = "StorageUnavailable"
  }
}

/** On the device, whatever happens to the page. Without a storage that opens, as good as the memory of the page. */
export function createDeviceCommandQueue(owner: QueueOwner): CommandQueue {
  const { accountId, sessionId, matchId } = owner
  const storage = createStorage()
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
          const record = recordOf(reading.result)
          if (record) commands.put({ ...record, refusalCode: code })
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

/** The matches for which the account still has something on this device. What nobody will read any more goes away. */
export async function matchesWithCommands(accountId: string, wallMs: number): Promise<QueueOwner[]> {
  const storage = createStorage()
  try {
    const records = await withoutBroken(storage, await storage.run("readonly", (commands) => commands.getAll()))
    const old = records.filter((record) => isForgettable(record, wallMs))
    if (old.length > 0) await storage.run("readwrite", (commands) => remove(commands, old.map(({ key }) => key))).catch(() => {})
    return ownersOf(records.filter((record) => record.accountId === accountId && !old.includes(record)))
  } catch {
    return []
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

type Storage = ReturnType<typeof createStorage>

async function withoutBroken(storage: Storage, stored: readonly unknown[] = []): Promise<CommandRecord[]> {
  const broken = stored.filter((one) => recordOf(one) === null)
  if (broken.length > 0) {
    const keys = broken.map((one) => Number((one as { key: unknown }).key))
    await storage.run("readwrite", (commands) => remove(commands, keys)).catch(() => {})
  }
  return stored.flatMap((one) => recordOf(one) ?? [])
}

function remove(commands: IDBObjectStore, keys: readonly number[]): void {
  keys.forEach((key) => commands.delete(key))
}

/** Opened at the first use, and again if the browser closes it. */
function createStorage() {
  let opening: Promise<IDBDatabase> | null = null
  let hasOpened = false

  async function connect(): Promise<IDBDatabase> {
    opening ??= openDatabase(close)
    try {
      const database = await opening
      hasOpened = true
      return database
    } catch (error) {
      // What is already there cannot be told apart from what would go to the memory.
      if (hasOpened) {
        opening = null
        throw error
      }
      throw new StorageUnavailable(error)
    }
  }

  function close(): void {
    void opening?.then((database) => database.close()).catch(() => {})
    opening = null
  }

  type Use<Result> = (commands: IDBObjectStore) => IDBRequest<Result> | void

  /** Done only when all of it is safe on the device. The use cannot wait for anything but the store itself. */
  async function run<Result = void>(mode: IDBTransactionMode, use: Use<Result>): Promise<Result> {
    try {
      return await change(await connect(), mode, use)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "InvalidStateError") throw error
      // The browser closed it without a word, and nothing was even tried.
      close()
      return change(await connect(), mode, use)
    }
  }

  function change<Result>(database: IDBDatabase, mode: IDBTransactionMode, use: Use<Result>): Promise<Result> {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(COMMANDS, mode, { durability: "strict" })
      const request = use(transaction.objectStore(COMMANDS))
      const timer = setTimeout(() => {
        try {
          transaction.abort()
        } catch {
          // Already finishing, so a writing may be kept: only its end tells.
          if (mode === "readwrite") return
        }
        reject(new Error("The device did not answer"))
      }, CHANGE_LIMIT_MS)
      transaction.oncomplete = () => {
        clearTimeout(timer)
        resolve(request?.result as Result)
      }
      transaction.onabort = () => {
        clearTimeout(timer)
        reject(transaction.error ?? new Error("The device gave up on the change"))
      }
    })
  }

  return { run, close }
}

function openDatabase(onLost: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Reading the property alone throws where the browser forbids it.
    const request = indexedDB.open(DATABASE, VERSION)
    let isLate = false
    const timer = setTimeout(() => {
      isLate = true
      reject(new Error("The storage did not open"))
    }, OPENING_LIMIT_MS)
    request.onupgradeneeded = () => createStores(request.result)
    request.onerror = () => {
      clearTimeout(timer)
      reject(request.error ?? new Error("The storage did not open"))
    }
    request.onsuccess = () => {
      clearTimeout(timer)
      const database = request.result
      if (isLate) return database.close()
      if (!database.objectStoreNames.contains(COMMANDS)) {
        database.close()
        return reject(new Error("The storage has no place for the commands"))
      }
      // A tab with a newer version of the app only opens its own once this one lets go.
      database.onversionchange = onLost
      database.onclose = onLost
      resolve(database)
    }
  })
}

function createStores(database: IDBDatabase): void {
  database.createObjectStore(COMMANDS, { keyPath: "key", autoIncrement: true }).createIndex(BY_MATCH, ["accountId", "matchId"])
  database.createObjectStore("snapshots", { keyPath: ["accountId", "matchId"] })
  database.createObjectStore("device")
}
