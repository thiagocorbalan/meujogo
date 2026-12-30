/** An answer with the hour of the server, and when it got here by the clock of the device. */
export type Received<Answer extends { serverNow: string }> = Answer & { receivedAtMs: number }

/** The hour of the server, in milliseconds, at a moment of the clock of the device, which only gives the difference. */
export function serverTimeAt({ serverNow, receivedAtMs }: Received<{ serverNow: string }>, momentMs: number): number {
  return Date.parse(serverNow) + momentMs - receivedAtMs
}
