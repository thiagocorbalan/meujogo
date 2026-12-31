import type { MatchCommand } from "@meujogo/engines"
import type { Match } from "@meujogo/shared"
import type { Received } from "../../../lib/server-clock"

export type ReceivedMatch = Received<Match>

/** What can be asked to whoever keeps the match. Ending it is not a command of the engines. */
export type GatewayCommand = MatchCommand | { readonly type: "finish" }

export type SendResult =
  /** Without the match, it is done all the same, but could not be read after it. */
  | { readonly status: "accepted"; readonly match: ReceivedMatch | null }
  | { readonly status: "rejected"; readonly code: string; readonly message: string; readonly cause?: unknown }

/** What there is in a match besides playing it. The screen leaves out what depends on what its gateway does not have. */
export type MatchCapabilities = InSession | OnItsOwn

/** Of a match that is one of a session. */
export type InSession = {
  /** Only tells the two kinds apart: what the screen shows of the session comes from where the match is. */
  readonly session: true
  /** An admin can change the events that are no longer the last one, and add a forgotten one. */
  readonly corrections: boolean
} & Lasting

export type OnItsOwn = { readonly session: false; readonly corrections: false } & Lasting

type Lasting = {
  /** What was recorded goes on after the person leaves the screen, and so do the notices about it. */
  readonly outlivesScreen: boolean
}

export interface MatchGateway<Capabilities extends MatchCapabilities = MatchCapabilities> {
  readonly capabilities: Capabilities
  /**
   * `null` when there is no such match. As `send`, throws `GatewayUnavailable` or `SignInRequired` when there is no
   * answer about the match itself.
   */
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

/** For a reading of the match: anything else is an answer about the match itself, which is then not there. */
export function rethrowUnanswered(error: unknown): null {
  if (error instanceof GatewayUnavailable || error instanceof SignInRequired) throw error
  return null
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
