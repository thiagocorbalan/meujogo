import type { PendingCommand } from "./build-match-view"
import type { MatchIntent } from "./command-of"

export type GivenCommand = PendingCommand & {
  readonly intent: MatchIntent
  /** Of the tap, by the clock of the device. */
  readonly momentMs: number
  readonly clientEventId: string
  /** Its second depends on a match that has to be read again. */
  readonly needsNewClock: boolean
}

export type FailedCommand = GivenCommand & { readonly error: unknown }

export type CommandsSnapshot = {
  /** Given and without an answer yet, in order. */
  readonly pending: readonly GivenCommand[]
  /** Until each one is asked again or dismissed. The end of the match is told only to who asked for it. */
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
    /** Whether anybody would see what changes here. */
    isWatched: () => listeners.size > 0,
    subscribe(onChange: () => void): () => void {
      listeners.add(onChange)
      return () => void listeners.delete(onChange)
    },
    add: (command: GivenCommand) => change({ pending: [...snapshot.pending, command] }),
    remove: (commands: readonly GivenCommand[]) =>
      change({ pending: snapshot.pending.filter((one) => !commands.includes(one)) }),
    addFailure: (failure: FailedCommand) => change({ failures: [...snapshot.failures, failure] }),
    /** One at a time, because each try is for one of the times that it failed. */
    forgetFailureOf(intent: MatchIntent): void {
      const retried = snapshot.failures.find((failure) => keyOf(failure.intent) === keyOf(intent))
      if (retried) change({ failures: snapshot.failures.filter((one) => one !== retried) })
    },
    dismiss: (failure: FailedCommand) => change({ failures: snapshot.failures.filter((one) => one !== failure) }),
  }
}

/** The same for two taps that asked for the same thing. */
export function keyOf(intent: MatchIntent): string {
  return JSON.stringify(intent)
}
