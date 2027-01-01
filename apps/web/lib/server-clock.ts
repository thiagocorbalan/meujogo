/** An answer with the hour of the server, and when it got here by both clocks of the device. */
export type Received<Answer extends { serverNow: string }> = Answer & {
  /** By the one that nobody can adjust, with the time that the page slept. It only means something in this page. */
  receivedAtMs: number
  /** By the one on the wall, which is still there after the page is closed, but can be wrong. */
  receivedAtWallMs: number
  /** Kept by a page that was closed, so `receivedAtMs` is only what the clock on the wall makes of it. */
  isFromClosedPage?: true
}

/** The two clocks of the device at the same moment, in milliseconds. */
export type DeviceMoment = {
  readonly ms: number
  readonly wallMs: number
  /** By `ms`, the last time that the clocks came apart, if they ever did. */
  readonly jumpedAtMs?: number
}

/** The hour of the server, in milliseconds, at a moment of the device, whose clock only gives the difference. */
export function serverTimeAt(
  { serverNow, receivedAtMs }: Pick<Received<{ serverNow: string }>, "serverNow" | "receivedAtMs">,
  { ms }: Pick<DeviceMoment, "ms">
): number {
  return Date.parse(serverNow) + ms - receivedAtMs
}

/**
 * Whether the clocks came apart since the answer, or may have, with the page closed. A device that slept and one whose
 * clock was changed look the same, so only another answer of the server tells for sure how long ago it was.
 */
export function isInDoubt(
  { receivedAtMs, isFromClosedPage }: Pick<Received<{ serverNow: string }>, "receivedAtMs" | "isFromClosedPage">,
  { jumpedAtMs }: DeviceMoment
): boolean {
  return isFromClosedPage === true || (jumpedAtMs !== undefined && receivedAtMs < jumpedAtMs)
}
