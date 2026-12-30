import type { MatchRefusal } from "@meujogo/engines"
import { CLOCK_FIELD_TEXTS } from "@meujogo/shared"
import { ApiError } from "../../../lib/api-client"
import { AccountChangedError, AccountNotConfirmedError } from "../../access/access-query"
import { CommandRefused, GatewayUnavailable, SignInRequired } from "../application/match-gateway"

/** What the API says for each of them, for when the device refuses first. */
const REFUSAL_TEXTS: Record<MatchRefusal, string> = {
  match_not_running: "Essa partida já acabou.",
  impossible_played_second: CLOCK_FIELD_TEXTS.playedS,
  impossible_pause_length: CLOCK_FIELD_TEXTS.pausedForS,
  unknown_pause: CLOCK_FIELD_TEXTS.clientEventId,
  player_not_on_field: "Essa pessoa não estava em campo.",
  assist_not_allowed: "Esse lance não tem assistência.",
  assist_already_set: "Esse gol já tem assistência. Só o admin muda.",
  unknown_event: "Não encontramos.",
}

const STATUSES: Readonly<Record<string, number>> = { not_found: 404, forbidden: 403, only_admin_before_time: 403 }

/** In the words of the match, why the write was not sent. */
export function toSenderError(error: unknown): unknown {
  if (error instanceof AccountChangedError) return new SignInRequired(error)
  if (error instanceof AccountNotConfirmedError) return new GatewayUnavailable(error)
  return error
}

/** In the words of the rest of the app, which has a text and a way out for each error of the API. */
export function toAppError(error: unknown): Error {
  if (error instanceof CommandRefused) {
    const { code, message } = error
    return new ApiError(STATUSES[code] ?? 409, code, message || refusalText(code))
  }
  const isWrapped = error instanceof GatewayUnavailable || error instanceof SignInRequired
  const cause = isWrapped ? (error.cause ?? error) : error
  return cause instanceof Error ? cause : new Error("Unknown failure", { cause })
}

function refusalText(code: string): string {
  return code in REFUSAL_TEXTS ? REFUSAL_TEXTS[code as MatchRefusal] : ""
}
