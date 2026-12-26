/** Unlike `history.length`, the Navigation API does not count pages of other sites. Older browsers lack it. */
export function hasPreviousScreen(): boolean {
  return "navigation" in window && window.navigation.canGoBack
}

/** Whether going back leads to this path. */
export function isPreviousScreen(path: string): boolean {
  if (!hasPreviousScreen()) return false
  const { currentEntry } = window.navigation
  const previousUrl = currentEntry ? window.navigation.entries()[currentEntry.index - 1]?.url : null
  return previousUrl ? new URL(previousUrl).pathname === path : false
}
