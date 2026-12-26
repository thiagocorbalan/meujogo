const STORAGE_KEY = "meujogo:last-group"

/** The slug of the group this browser opened last. It can name a group the person already left. */
export function readLastGroup(): string | null {
  return withStorage((storage) => storage.getItem(STORAGE_KEY))
}

export function saveLastGroup(slug: string): void {
  withStorage((storage) => storage.setItem(STORAGE_KEY, slug))
}

export function clearLastGroup(): void {
  withStorage((storage) => storage.removeItem(STORAGE_KEY))
}

/** The browser can refuse the storage, on access or when it is full; the memory is only a convenience. */
function withStorage<T>(action: (storage: Storage) => T): T | null {
  try {
    return action(window.localStorage)
  } catch {
    return null
  }
}
