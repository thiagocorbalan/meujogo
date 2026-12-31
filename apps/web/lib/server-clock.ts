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

/**
 * The hour of the server, in milliseconds, at a moment of the device, whose clocks only give the difference. The one on
 * the wall is believed only when it is well ahead, which is what a device that slept looks like: a small difference is
 * an adjustment, and one that was put back would take away time that did pass.
 */
export function serverTimeAt(
  { serverNow, receivedAtMs, receivedAtWallMs }: Received<{ serverNow: string }>,
  { ms, wallMs }: DeviceMoment
): number {
  const awakeMs = ms - receivedAtMs
  const onWallMs = wallMs - receivedAtWallMs
  return Date.parse(serverNow) + (onWallMs - awakeMs > CLOCK_TOLERANCE_MS ? onWallMs : awakeMs)
}
