/**
 * How many entries right behind the current one are of the same screen. It stops at an entry of another
 * document, because going there loads the page again. Older browsers do not tell, and get `fallback`.
 */
export function countEntriesBehind(path: string, fallback: number, { acrossDocuments = false } = {}): number {
  if (!("navigation" in window)) return fallback
  const { currentEntry } = window.navigation
  if (!currentEntry) return fallback

  const entries = window.navigation.entries()
  const isOfScreen = (entry: NavigationHistoryEntry | undefined) =>
    entry !== undefined && pathOf(entry) === path && (acrossDocuments || entry.sameDocument)
  let first = currentEntry.index
  while (isOfScreen(entries[first - 1])) first -= 1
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

function pathOf({ url }: NavigationHistoryEntry): string | null {
  return url ? new URL(url).pathname : null
}
