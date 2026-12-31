import type { PendingCommand } from "./build-match-view"
import type { MatchIntent } from "./command-of"
import type { NightSquad } from "../../lineup/squad"

export type GivenCommand = PendingCommand & {
  readonly intent: MatchIntent
  /** Of the tap, by the clock of the device. */
  readonly momentMs: number
  readonly clientEventId: string
  /** As it was at the tap. */
  readonly squad: NightSquad | undefined
  /** Its second depends on a match that has to be read again. */
  readonly needsNewClock: boolean
  /** Whether whoever asked is still there to tell what came out of it. */
  readonly isAwaited: () => boolean
}

export type FailedCommand = GivenCommand & {
  readonly error: unknown
  readonly mayBeWritten: boolean
}

export type CommandsSnapshot = {
  /** Given and without an answer yet, in order. */
  readonly pending: readonly GivenCommand[]
  /** Until each one is asked again, or turns out to have worked. The end of the match is told only to who asked for it. */
  readonly failures: readonly FailedCommand[]
}

export type CommandStore = ReturnType<typeof createCommandStore>

export function createCommandStore() {
  let snapshot: CommandsSnapshot = { pending: [], failures: [] }
  const listeners = new Set<() => void>()

  function change(next: Partial<CommandsSnapshot>): void {
    snapshot = { ...snapshot, ...next }
    listeners.forEach((listener) => listener())
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(onChange: () => void): () => void {
      listeners.add(onChange)
      return () => void listeners.delete(onChange)
    },
    add: (command: GivenCommand) => change({ pending: [...snapshot.pending, command] }),
    remove: (commands: readonly GivenCommand[]) =>
      change({ pending: snapshot.pending.filter((one) => !commands.includes(one)) }),
    addFailure: (failure: FailedCommand) => change({ failures: [...snapshot.failures, failure] }),
    /** Only the oldest one, because each try is for one of the times that it failed. */
    failureOf: (intent: MatchIntent) => snapshot.failures.find((failure) => keyOf(failure.intent) === keyOf(intent)),
    forget: (failure: FailedCommand) => change({ failures: snapshot.failures.filter((one) => one !== failure) }),
  }
}

/** The same for two taps that asked for the same thing. */
export function keyOf(intent: MatchIntent): string {
  return JSON.stringify(intent)
}
