import type { MatchCommand } from "@meujogo/engines"
import type { Match } from "@meujogo/shared"
import type { Received } from "../../../lib/server-clock"

export type ReceivedMatch = Received<Match>

/** What can be asked to whoever keeps the match. Ending it is not a command of the engines, which cannot undo it. */
export type GatewayCommand = Exclude<MatchCommand, { type: "undo" }> | { readonly type: "finish" }

export type SendResult =
  | { readonly status: "accepted"; readonly match: ReceivedMatch }
  | { readonly status: "rejected"; readonly code: string; readonly message: string; readonly cause?: unknown }

/** Both throw `GatewayUnavailable` or `SignInRequired` when there is no answer about the match itself. */
export interface MatchGateway {
  /** `null` when there is no such match. */
  load(): Promise<ReceivedMatch | null>
  send(command: GatewayCommand): Promise<SendResult>
}

/** The match cannot be read or changed now. Trying later can work. */
export class GatewayUnavailable extends Error {
  constructor(cause?: unknown) {
    super("The match could not be reached", { cause })
    this.name = "GatewayUnavailable"
  }
}

/** It was sent, and nobody said what became of it: it may have been written. */
export class AnswerLost extends GatewayUnavailable {
  constructor(cause?: unknown) {
    super(cause)
    this.name = "AnswerLost"
  }
}

/** Nothing works until the person who opened the match signs in again. */
export class SignInRequired extends Error {
  constructor(cause?: unknown) {
    super("The person has to sign in again", { cause })
    this.name = "SignInRequired"
  }
}

/** The command does not hold, by the engines on the device or by the server, and sending it again does not help. */
export class CommandRefused extends Error {
  readonly code: string

  constructor(code: string, message = "", cause?: unknown) {
    super(message, { cause })
    this.name = "CommandRefused"
    this.code = code
  }
}
