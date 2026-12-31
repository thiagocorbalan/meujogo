import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react"
import { serverTimeAt, type DeviceMoment, type Received } from "./server-clock"
import { createSteadyClock } from "./steady-clock"

/** Short enough for no second to be skipped on the screen. */
const READ_EVERY_MS = 250

const clock = createSteadyClock()

if (typeof document !== "undefined") {
  const leave = () => clock.setAway(true)
  const look = () => clock.setAway(document.visibilityState === "hidden")
  document.addEventListener("visibilitychange", look)
  document.addEventListener("freeze", leave)
  document.addEventListener("resume", look)
  window.addEventListener("pagehide", leave)
  window.addEventListener("pageshow", look)
}

export function received<Answer extends { serverNow: string }>(answer: Answer): Received<Answer> {
  const { ms, wallMs } = deviceMoment()
  return { ...answer, receivedAtMs: ms, receivedAtWallMs: wallMs }
}

export function deviceMoment(): DeviceMoment {
  return clock.read()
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

/** When the clocks of the device come apart with the screen open: what it knows of the time may be wrong. */
export function useClockJump(onJump: () => void): void {
  const jumpedAtMs = useSyncExternalStore(subscribeToTime, () => clock.read().jumpedAtMs, () => undefined)
  const [seenAtMs] = useState(jumpedAtMs)
  const tell = useEffectEvent(onJump)
  useEffect(() => {
    if (jumpedAtMs !== seenAtMs) tell()
  }, [jumpedAtMs, seenAtMs])
}

/** "3:12" */
export function clockLabel(seconds: number): string {
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, "0")}`
}

function subscribeToTime(onChange: () => void): () => void {
  const timer = setInterval(onChange, READ_EVERY_MS)
  return () => clearInterval(timer)
}
