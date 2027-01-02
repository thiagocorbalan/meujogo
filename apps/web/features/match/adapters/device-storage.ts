export const DATABASE = "meujogo-match"
const VERSION = 1
export const COMMANDS = "commands"
export const BY_MATCH = "byMatch"
export const SNAPSHOTS = "snapshots"
export const DEVICE = "device"
/** Some browsers never answer, and whoever is at the match does not wait for them. */
const OPENING_LIMIT_MS = 3_000
/** Another tab can hold the storage for as long as it wants, and neither the match nor the next command waits for it. */
const CHANGE_LIMIT_MS = 3_000

export type StoreName = typeof COMMANDS | typeof SNAPSHOTS | typeof DEVICE

type StoresOf<Names extends readonly StoreName[]> = { [Index in keyof Names]: IDBObjectStore }

export type Storage<Names extends readonly StoreName[] = readonly [StoreName]> = ReturnType<typeof createStorage<Names>>

/** This device has no place to keep anything, which is not the same as one that failed to keep something. */
export class StorageUnavailable extends Error {
  constructor(cause?: unknown) {
    super("The device has no storage", { cause })
    this.name = "StorageUnavailable"
  }
}

/** Whether the browser has where to keep anything, even if it then fails to open. */
export function hasStorage(): boolean {
  try {
    return typeof indexedDB !== "undefined"
  } catch {
    return false
  }
}

/** Opened at the first use, and again if the browser closes it. What is done to more than one store is done to all or to none. */
export function createStorage<Names extends readonly StoreName[]>(...names: Names) {
  let opening: Promise<IDBDatabase> | null = null
  let hasOpened = false

  async function connect(): Promise<IDBDatabase> {
    opening ??= openDatabase(names, close)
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

  type Use<Result> = (...stores: StoresOf<Names>) => IDBRequest<Result> | void

  /** Done only when all of it is safe on the device. The use cannot wait for anything but the stores themselves. */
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
      const transaction = database.transaction([...names], mode, { durability: "strict" })
      const request = use(...(names.map((name) => transaction.objectStore(name)) as StoresOf<Names>))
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

function openDatabase(names: readonly StoreName[], onLost: () => void): Promise<IDBDatabase> {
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
      if (!names.every((name) => database.objectStoreNames.contains(name))) {
        database.close()
        return reject(new Error("The storage has no place for what is asked of it"))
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
  database.createObjectStore(SNAPSHOTS, { keyPath: ["accountId", "matchId"] })
  database.createObjectStore(DEVICE)
}
