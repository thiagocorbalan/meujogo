import type { ChangeGoalkeeperInMatch, Injure, Substitute } from "@meujogo/engines"
import {
  matchSchema,
  MAX_PAUSES,
  MAX_PLAYED_SECONDS,
  sessionSchema,
  type ChangeGoalkeeperRequest,
  type Match,
  type PauseRequest,
  type RecordEventRequest,
  type ResumeRequest,
  type SetAssistRequest,
  type SubstituteInMatchRequest,
} from "@meujogo/shared"
import { ApiError, apiGet, apiWriteAs, isSenderChanged } from "../../../lib/api-client"
import {
  AnswerLost,
  GatewayUnavailable,
  SignInRequired,
  type GatewayCommand,
  type InSession,
  type MatchGateway,
  type ReceivedMatch,
  type SendResult,
} from "../application/match-gateway"

type HttpMatchReaderOptions = {
  /** `/groups/:slug/sessions/:sessionId` */
  sessionPath: string
  matchId: string
  /** Marks when a match got here. */
  receive: (match: Match) => ReceivedMatch
}

type HttpMatchGatewayOptions = HttpMatchReaderOptions & {
  sender: {
    /** Goes with each write, for the API to compare with the session. */
    accountId: string
    /** Runs right before each read and each write, and rejects when it would not be signed by who asked for it. */
    confirm: () => Promise<void>
  }
}

const CAPABILITIES: InSession = { corrections: true, session: true, outlivesScreen: true }

type Write = { method: "POST" | "PUT" | "DELETE"; path: string; body?: unknown }

type OfMatch = Exclude<GatewayCommand, ChangeGoalkeeperInMatch>

/** Reads the match as whoever is signed in. */
export async function readHttpMatch(options: HttpMatchReaderOptions): Promise<ReceivedMatch | null> {
  try {
    return options.receive(await apiGet(matchPathOf(options), matchSchema))
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw toGatewayError(error)
  }
}

export function createHttpMatchGateway(options: HttpMatchGatewayOptions): MatchGateway<InSession> {
  const { sessionPath, matchId, receive, sender } = options
  const path = matchPathOf(options)

  async function load(): Promise<ReceivedMatch | null> {
    await sender.confirm()
    return readHttpMatch(options)
  }

  async function send(command: GatewayCommand): Promise<SendResult> {
    await sender.confirm()
    try {
      if (command.type === "goalkeeper_change") {
        const change = goalkeeperRequestOf(command, matchId)
        await apiWriteAs(sender.accountId, "POST", `${sessionPath}/goalkeeper-changes`, sessionSchema, change)
      } else {
        const write = writeOf(command)
        const match = await apiWriteAs(sender.accountId, write.method, `${path}${write.path}`, matchSchema, write.body)
        return { status: "accepted", match: receive(match) }
      }
    } catch (error) {
      if (isSenderChanged(error)) {
        await sender.confirm()
        // The same account is back since then.
        throw new GatewayUnavailable(error)
      }
      const failure = toGatewayError(error)
      if (failure instanceof GatewayUnavailable && !isBusy(error)) throw new AnswerLost(error)
      if (!(failure instanceof ApiError) || failure.code === null) throw failure
      return { status: "rejected", code: failure.code, message: failure.message, cause: failure }
    }
    return { status: "accepted", match: await loadChanged() }
  }

  /** After a write that is answered without the match. */
  async function loadChanged(): Promise<ReceivedMatch> {
    const match = await load().catch((error: unknown) => {
      // What was asked is done, so it cannot be told as something that was not sent.
      throw error instanceof SignInRequired ? new AnswerLost() : new AnswerLost(error)
    })
    if (!match) throw new AnswerLost()
    return match
  }

  return { capabilities: CAPABILITIES, load, send }
}

function matchPathOf({ sessionPath, matchId }: Pick<HttpMatchReaderOptions, "sessionPath" | "matchId">): string {
  return `${sessionPath}/matches/${matchId}`
}

function writeOf(command: OfMatch): Write {
  switch (command.type) {
    case "finish":
      return { method: "POST", path: "/finish" }
    case "pause": {
      const { clientEventId, playedS } = command
      const body: PauseRequest = { clientEventId, playedS: sendable(playedS) }
      return { method: "POST", path: "/pause", body }
    }
    case "resume": {
      const { clientEventId, playedS, pausedForS } = command
      const body: ResumeRequest = { clientEventId, playedS: sendable(playedS), pausedForS: sendable(pausedForS) }
      return { method: "POST", path: "/resume", body }
    }
    case "undo":
      return { method: "DELETE", path: `/events/last?clientEventId=${command.targetId}` }
    case "assist": {
      const body: SetAssistRequest = { assistPlayerId: command.assistPlayerId }
      return { method: "PUT", path: `/events/${command.goalEventId}/assist`, body }
    }
    case "substitution":
    case "injury":
      return { method: "POST", path: "/substitutions", body: substitutionRequestOf(command) }
    default: {
      const body: RecordEventRequest = { ...command, ...seenIn(command) }
      return { method: "POST", path: "/events", body }
    }
  }
}

function substitutionRequestOf(command: Substitute | Injure): SubstituteInMatchRequest {
  const { clientEventId, outPlayerId, inPlayerId } = command
  const exchange = { clientEventId, outPlayerId, inPlayerId, ...seenIn(command) }
  if (command.type === "injury") return { ...exchange, reason: "injury", type: "permanent" }
  return { ...exchange, reason: command.reason, type: command.isTemporary ? "temporary" : "permanent" }
}

function goalkeeperRequestOf(command: ChangeGoalkeeperInMatch, matchId: string): ChangeGoalkeeperRequest {
  const { clientEventId, slot, outPlayerId, inPlayerId, replacementPlayerId } = command
  return { clientEventId, slot, outPlayerId, inPlayerId, replacementPlayerId, match: { id: matchId, ...seenIn(command) } }
}

function seenIn({ playedS, seenPauses }: Pick<Substitute, "playedS" | "seenPauses">) {
  return {
    playedS: sendable(playedS),
    // In order, only the last one can be too many: a pause of this device that the server will not take.
    seenPauses: seenPauses.slice(0, MAX_PAUSES),
  }
}

/** Within what the API takes, also for a match that somebody forgot to end. */
function sendable(seconds: number): number {
  return Math.min(Math.max(0, seconds), MAX_PLAYED_SECONDS)
}

/** The only failure of the API that comes before anything is written: the others can come after it. */
function isBusy(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503 && error.code !== null && error.code.endsWith("_busy")
}

/** Leaves alone what the API itself said about the request. */
function toGatewayError(error: unknown): unknown {
  // It did answer, but with something that is not a match.
  if (!(error instanceof ApiError)) return new GatewayUnavailable(error)
  if (error.status === 401) return new SignInRequired(error)
  // Without a code, it was not the API that answered.
  return error.status >= 500 || error.code === null ? new GatewayUnavailable(error) : error
}
