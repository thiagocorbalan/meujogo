import type { ReceivedMatch } from "./match-gateway"

/** Answers can arrive in another order than the server gave them. */
export function newestMatch(current: ReceivedMatch, arrived: ReceivedMatch): ReceivedMatch {
  return Date.parse(arrived.serverNow) < Date.parse(current.serverNow) ? current : arrived
}
