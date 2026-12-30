/** An answer with the hour of the server, and when it got here by both clocks of the device. */
export type Received<Answer extends { serverNow: string }> = Answer & {
  /** By the one that nobody can adjust, but that can stop while the device sleeps. */
  receivedAtMs: number
  /** By the one on the wall, which never stops but can be wrong. */
  receivedAtWallMs: number
}

/** The two clocks of the device at the same moment, in milliseconds. */
export type DeviceMoment = { readonly ms: number; readonly wallMs: number }

/** More than what an adjustment by the network usually is. */
const CLOCK_TOLERANCE_MS = 2_000

/** The hour of the server, in milliseconds, at a moment of the clock of the device, which only gives the difference. */
export function serverTimeAt(
  { serverNow, receivedAtMs }: Pick<Received<{ serverNow: string }>, "serverNow" | "receivedAtMs">,
  momentMs: number
): number {
  return Date.parse(serverNow) + momentMs - receivedAtMs
}

/** Whether the device slept since the answer, and `serverTimeAt` is in the past. */
export function hasClockStopped(answer: Received<{ serverNow: string }>, { ms, wallMs }: DeviceMoment): boolean {
  return wallMs - answer.receivedAtWallMs - (ms - answer.receivedAtMs) > CLOCK_TOLERANCE_MS
}
