import {
  matchSchema,
  MAX_PAUSES,
  MAX_PLAYED_SECONDS,
  type Match,
  type PauseRequest,
  type RecordEventRequest,
  type ResumeRequest,
  type SetAssistRequest,
} from "@meujogo/shared"
import { ApiError, apiGet, apiWrite } from "../../../lib/api-client"
import {
  AnswerLost,
  GatewayUnavailable,
  SignInRequired,
  type GatewayCommand,
  type MatchCapabilities,
  type MatchGateway,
  type ReceivedMatch,
  type SendResult,
} from "../application/match-gateway"

type HttpMatchGatewayOptions = {
  /** `/groups/:slug/sessions/:sessionId/matches/:matchId` */
  path: string
  /** Marks when a match got here. */
  receive: (match: Match) => ReceivedMatch
  /** Runs right before each read and each write, and rejects when it would not be signed by who asked for it. */
  confirmSender: () => Promise<void>
}

const CAPABILITIES: MatchCapabilities = { corrections: true, session: true, outlivesScreen: true }

type Write = { method: "POST" | "PUT" | "DELETE"; path: string; body?: unknown }

export function createHttpMatchGateway({ path, receive, confirmSender }: HttpMatchGatewayOptions): MatchGateway {
  async function load(): Promise<ReceivedMatch | null> {
    await confirmSender()
    try {
      return receive(await apiGet(path, matchSchema))
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw toGatewayError(error)
    }
  }

  async function send(command: GatewayCommand): Promise<SendResult> {
    const write = writeOf(command)
    await confirmSender()
    try {
      const match = await apiWrite(write.method, `${path}${write.path}`, matchSchema, write.body)
      return { status: "accepted", match: receive(match) }
    } catch (error) {
      const failure = toGatewayError(error)
      if (failure instanceof GatewayUnavailable && !isBusy(error)) throw new AnswerLost(error)
      if (!(failure instanceof ApiError) || failure.code === null) throw failure
      return { status: "rejected", code: failure.code, message: failure.message, cause: failure }
    }
  }

  return { capabilities: CAPABILITIES, load, send }
}

function writeOf(command: GatewayCommand): Write {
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
    default: {
      const body: RecordEventRequest = {
        ...command,
        playedS: sendable(command.playedS),
        // In order, only the last one can be too many: a pause of this device that the server will not take.
        seenPauses: command.seenPauses.slice(0, MAX_PAUSES),
      }
      return { method: "POST", path: "/events", body }
    }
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
