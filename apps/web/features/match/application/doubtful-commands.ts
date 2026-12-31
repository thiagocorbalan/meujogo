import type { MatchCommand } from "@meujogo/engines"
import { idIn } from "./command-ids"
import type { GivenCommand } from "./command-queue"
import { GatewayUnavailable, SignInRequired, type MatchGateway, type ReceivedMatch } from "./match-gateway"

/** Gives the command again as it would be with the hour of `match`, and what was given before it as `settled` has it. */
export type Correction = (match: ReceivedMatch, settled: (given: GivenCommand) => GivenCommand) => GivenCommand

/** Given while nobody knew how long ago the last answer of the server was. */
export function createDoubtfulCommands(gateway: Pick<MatchGateway, "load">) {
  /** In the order that they were given, which each one needs of the ones before it. */
  const corrections = new Map<string, Correction>()
  /** As each one goes from then on: with another second, the server would take the same id for something else. */
  const settled = new Map<string, GivenCommand>()

  function asSettled(given: GivenCommand): GivenCommand {
    return settled.get(nameOf(given.command)) ?? given
  }

  /** With an answer that is not in doubt itself. */
  function settleAll(match: ReceivedMatch): void {
    corrections.forEach((correct, name) => settled.set(name, correct(match, asSettled)))
    corrections.clear()
  }

  function forget({ command }: GivenCommand): void {
    corrections.delete(nameOf(command))
    settled.delete(nameOf(command))
  }

  return {
    /** Another one can have the same name, as when a pause is ended again after the first time did not hold. */
    add(given: GivenCommand, correction?: Correction): void {
      forget(given)
      if (correction) corrections.set(nameOf(given.command), correction)
    },
    /** It left the queue. */
    forget,
    asSettled,
    settleAll,
    async settle(given: GivenCommand): Promise<GivenCommand> {
      const name = nameOf(given.command)
      if (corrections.has(name)) {
        const match = await gateway.load().catch(whenNotAboutTheMatch)
        if (match) settleAll(match)
        else if (corrections.delete(name)) settled.set(name, given)
      }
      return asSettled(given)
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
