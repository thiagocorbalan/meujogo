import { useSyncExternalStore } from "react"

/** Short enough for no second to be skipped on the screen. */
const READ_EVERY_MS = 250

/** An answer with the hour of the server, and when it got here by a clock that nobody can adjust. */
export type Received<Answer extends { serverNow: string }> = Answer & { receivedAtMs: number }

export function received<Answer extends { serverNow: string }>(answer: Answer): Received<Answer> {
  return { ...answer, receivedAtMs: performance.now() }
}

/** The hour of the server, in milliseconds, at a moment of `performance.now()`. */
export function serverTimeAt(
  { serverNow, receivedAtMs }: Received<{ serverNow: string }>,
  momentMs = performance.now()
): number {
  return Date.parse(serverNow) + momentMs - receivedAtMs
}

/** Reads a number that changes with time, and draws the screen again only when it is another one. */
export function useTimeReading(read: () => number): number {
  return useSyncExternalStore(subscribeToTime, read)
}

/** "3:12" */
export function clockLabel(seconds: number): string {
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, "0")}`
}

function subscribeToTime(onChange: () => void): () => void {
  const timer = setInterval(onChange, READ_EVERY_MS)
  return () => clearInterval(timer)
}
