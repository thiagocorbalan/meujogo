/** Swaps the whole document, so nothing from the previous account stays in memory. */
export function leaveApp(): void {
  window.location.replace("/sign-in")
}
