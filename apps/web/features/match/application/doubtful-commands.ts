import type { MatchCommand } from "@meujogo/engines"
import { idIn } from "./command-ids"
import type { GivenCommand, QueuedCommand } from "./command-queue"
import { GatewayUnavailable, SignInRequired, type MatchGateway, type ReceivedMatch } from "./match-gateway"

/** Gives the command again as it would be with the hour of `match`, and what was given before it as `corrected` has it. */
export type Correction = (match: ReceivedMatch, corrected: (given: GivenCommand) => GivenCommand) => GivenCommand

/** Given while nobody knew how long ago the last answer of the server was. */
export function createDoubtfulCommands(gateway: Pick<MatchGateway, "load">) {
  /** In the order that they were given, which each one needs of the ones before it. */
  const corrections = new Map<number, Correction>()
  const corrected = new Map<number, GivenCommand>()

  function correctAll(match: ReceivedMatch): void {
    const known = new Map([...corrected.values()].map((given) => [nameOf(given.command), given]))
    for (const [key, correct] of corrections) {
      const given = correct(match, (one) => known.get(nameOf(one.command)) ?? one)
      known.set(nameOf(given.command), given)
      corrected.set(key, given)
    }
    corrections.clear()
  }

  return {
    add: (key: number, correction: Correction) => void corrections.set(key, correction),
    /** As it has to be sent, always the same after the first time. */
    async settled(one: QueuedCommand): Promise<GivenCommand> {
      if (corrections.has(one.key)) {
        const match = await gateway.load().catch(whenNotAboutTheMatch)
        if (match) correctAll(match)
      }
      return corrected.get(one.key) ?? one
    },
  }
}

/** Anything else is for the server to say about the command itself. */
function whenNotAboutTheMatch(error: unknown): null {
  if (error instanceof GatewayUnavailable || error instanceof SignInRequired) throw error
  return null
}

/** A pause and its end have the same id. */
function nameOf(command: MatchCommand): string {
  return `${command.type} ${String(idIn(command))}`
}
