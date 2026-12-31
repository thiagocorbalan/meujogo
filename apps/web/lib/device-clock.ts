import { useSyncExternalStore } from "react"
import { serverTimeAt, type DeviceMoment, type Received } from "./server-clock"

/** Short enough for no second to be skipped on the screen. */
const READ_EVERY_MS = 250

export function received<Answer extends { serverNow: string }>(answer: Answer): Received<Answer> {
  const { ms, wallMs } = deviceMoment()
  return { ...answer, receivedAtMs: ms, receivedAtWallMs: wallMs }
}

export function deviceMoment(): DeviceMoment {
  return { ms: deviceNow(), wallMs: Date.now() }
}

/** The hour of the server, in milliseconds. */
export function serverTimeNow(answer: Received<{ serverNow: string }>): number {
  return serverTimeAt(answer, deviceMoment())
}

/** A clock that nobody can adjust, in milliseconds. */
export function deviceNow(): number {
  return performance.now()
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
