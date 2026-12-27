/**
 * How many entries right behind the current one are of the same screen. Older browsers do not tell, and
 * for them the answer is `fallback`.
 */
export function countEntriesBehind(path: string, fallback: number): number {
  if (!("navigation" in window)) return fallback
  const { currentEntry } = window.navigation
  if (!currentEntry) return fallback

  const entries = window.navigation.entries()
  let first = currentEntry.index
  while (first > 0 && pathOf(entries[first - 1]) === path) first -= 1
  return currentEntry.index - first
}

/** Goes back over `count` entries and only then runs `next`, which can replace the one it lands on. */
export function rewind(count: number, next: () => void): void {
  if (count === 0) {
    next()
    return
  }
  window.addEventListener("popstate", next, { once: true })
  window.history.go(-count)
}

function pathOf(entry: NavigationHistoryEntry | undefined): string | null {
  return entry?.url ? new URL(entry.url).pathname : null
}
