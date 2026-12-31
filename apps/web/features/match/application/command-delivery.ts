import type { MatchCommand } from "@meujogo/engines"
import { resumeOf } from "./command-of"
import type { GivenCommand } from "./command-queue"
import { CommandRefused, type GatewayCommand, type MatchGateway, type ReceivedMatch } from "./match-gateway"
import { openPauseOf } from "./match-time"

/** What the answer about a pause that nobody else knows can be. The API says the same of any request that it cannot take. */
const PAUSE_REFUSALS: readonly string[] = ["unknown_pause", "validation_failed", "invalid_match_request"]

/** Gives the match that has the command, when it could be read, and throws `CommandRefused` when it does not hold. */
export function createCommandDelivery(gateway: MatchGateway) {
  async function answerTo(command: GatewayCommand): Promise<ReceivedMatch | null> {
    const result = await gateway.send(command)
    if (result.status === "rejected") throw new CommandRefused(result.code, result.message, result.cause)
    return result.match
  }

  /** The pause of this device may have lost to one that was already open, and then it is that one that ends. */
  async function resume(command: Extract<MatchCommand, { type: "resume" }>, givenAtMs: number): Promise<ReceivedMatch | null> {
    try {
      return await answerTo(command)
    } catch (error) {
      if (!(error instanceof CommandRefused) || !PAUSE_REFUSALS.includes(error.code)) throw error
      const match = await gateway.load()
      if (!match || match.pauses.some(({ clientEventId }) => clientEventId === command.clientEventId)) throw error
      const open = openPauseOf(match)
      // Whoever paused after this tap did not see the match go on because of it.
      const ended = open && Date.parse(open.pausedAt) <= givenAtMs ? resumeOf(match, givenAtMs) : null
      return ended ? answerTo(ended) : match
    }
  }

  return {
    answerTo,
    deliver: ({ command, givenAtMs }: GivenCommand) => (command.type === "resume" ? resume(command, givenAtMs) : answerTo(command)),
  }
}
