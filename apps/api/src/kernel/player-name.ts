const MAX_PLAYER_NAME = 60

/**
 * Takes the account name from its first visible character on, and counts code points.
 * `null` when there is none.
 */
export function playerNameFromAccount(visibleName: string): string | null {
  const start = Array.from(visibleName).slice(0, MAX_PLAYER_NAME).join("")
  return start.trimEnd() || null
}
