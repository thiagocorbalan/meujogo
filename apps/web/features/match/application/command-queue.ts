import type { MatchCommand } from "@meujogo/engines"

/** A command of the match, with everything that was only known at the tap. The end of the match is never one. */
export type GivenCommand = {
  readonly command: MatchCommand
  /** When it was given, by the clock of the server. */
  readonly givenAtMs: number
  /** The same by the clock on the wall of the device, which is all that there is to tell how old it is. */
  readonly givenAtWallMs: number
  /** By which the person knows the game, when it was known at the tap. */
  readonly gameStartsAt?: string | undefined
}

export type QueuedCommand = GivenCommand & {
  /** Given by the queue, and never the same for two of them. */
  readonly key: number
}

/** It will not be sent again, and stays only until the person is told. */
export type RejectedCommand = QueuedCommand & { readonly code: string }

export type QueuedCommands = {
  /** In the order that they were given. */
  readonly pending: readonly QueuedCommand[]
  readonly rejected: readonly RejectedCommand[]
}

/** Whoever gave it may be waiting for its answer in this tab. */
export type RejectionElsewhere = Pick<RejectedCommand, "key" | "code">

/** What one account gave to one match and has no answer yet. Each change is either whole or, when it rejects, not at all. */
export interface CommandQueue {
  /** Only once it is safe there. When it could not be kept, rejects, and nothing of it stays. */
  append(given: GivenCommand): Promise<QueuedCommand>
  read(): Promise<QueuedCommands>
  /** Takes out what has its answer, or does not need one any more. */
  settle(keys: readonly number[]): Promise<void>
  /** All at once: `dependents` made sense only with the one that was rejected, and go without a word. */
  reject(key: number, code: string, dependents: readonly number[]): Promise<void>
  /** The person was told. */
  dismissRejected(keys: readonly number[]): Promise<void>
  /** Waits while another tab is sending for the same account and match. */
  runAsOnlySender<Result>(send: () => Promise<Result>): Promise<Result>
  /** When another tab changed it, with what it says that was rejected there. */
  subscribe(onChange: (rejection: RejectionElsewhere | null) => void): () => void
  /** Nobody will use it any more in this page. What is on the device stays there. */
  close(): void
}
