import type { MatchRefusal } from "@meujogo/engines"
import { CLOCK_FIELD_TEXTS, EVENT_FIELD_TEXTS, SUBSTITUTION_FIELD_TEXTS } from "@meujogo/shared"
import { ApiError, isSessionOver } from "../../../lib/api-client"
import { AccountChangedError, AccountNotConfirmedError } from "../../../lib/account-errors"
import { NEEDS_INTERNET } from "../../connection/connection-view"
import { COMMANDS_PENDING } from "../application/command-sender"
import { CommandRefused, GatewayUnavailable, SignInRequired } from "../application/match-gateway"

/** Of the API, for a command of the match that the device let through. */
type RefusalOfApi =
  | "not_found"
  | "forbidden"
  | "session_closed"
  | "invalid_transition"
  | "too_many_pauses"
  | "too_many_events"
  | "only_admin_before_time"
/** Only this device knows of them. */
type RefusalOfDevice = "voided_event" | typeof COMMANDS_PENDING

/** What the API says for each of them, for when the device refuses first, or only the code was kept. */
export const REFUSAL_TEXTS: Record<MatchRefusal | RefusalOfApi | RefusalOfDevice, string> = {
  match_not_running: "Essa partida já acabou.",
  impossible_played_second: CLOCK_FIELD_TEXTS.playedS,
  impossible_pause_length: CLOCK_FIELD_TEXTS.pausedForS,
  unknown_pause: CLOCK_FIELD_TEXTS.clientEventId,
  player_not_on_field: "Essa pessoa não estava em campo.",
  assist_not_allowed: "Esse lance não tem assistência.",
  assist_already_set: "Esse gol já tem assistência. Só o admin muda.",
  unknown_event: "Não encontramos o que você procurou.",
  not_last_event: "Esse não é mais o seu último lance.",
  place_taken: "A vaga já foi ocupada.",
  event_id_taken: EVENT_FIELD_TEXTS.clientEventId,
  impossible_minute: EVENT_FIELD_TEXTS.minuteS,
  player_not_available: "Essa pessoa não pode entrar agora.",
  second_goalkeeper: "Esse time já tem goleiro. Use Trocar goleiro.",
  guest_only_for_the_match: SUBSTITUTION_FIELD_TEXTS.type,
  returns_only_for_the_match: SUBSTITUTION_FIELD_TEXTS.typeOfWhoReturns,
  unknown_slot: SUBSTITUTION_FIELD_TEXTS.slot,
  event_not_correctable: "Trocas e lesões não são corrigidas por aqui.",
  not_found: "Não encontramos o que você procurou.",
  session_closed: "A sessão já foi encerrada.",
  invalid_transition: "Isso não dá mais para fazer neste jogo.",
  too_many_pauses: "Essa partida já teve pausas demais.",
  too_many_events: "Essa partida já teve lances demais.",
  only_admin_before_time: "Só o admin pode encerrar antes.",
  forbidden: "Você não tem permissão para isso.",
  [COMMANDS_PENDING]: NEEDS_INTERNET,
  voided_event: "Esse lance já foi mexido em outro aparelho.",
}

/** It did answer, so this is not a lack of connection. */
const UNKNOWN_REFUSAL_TEXT = "O servidor não aceitou."

/** In the words of the match, why nothing can be read or sent. */
export function toSenderError(error: unknown): unknown {
  if (isSessionOver(error) || error instanceof AccountChangedError) return new SignInRequired(error)
  if (error instanceof AccountNotConfirmedError) return new GatewayUnavailable(error)
  return error
}

/** In the words of the rest of the app, which has a text and a way out for each error of the API. */
export function toAppError(error: unknown): Error {
  const isWrapped =
    error instanceof CommandRefused || error instanceof GatewayUnavailable || error instanceof SignInRequired
  const cause = isWrapped ? (error.cause ?? error) : error
  if (cause instanceof CommandRefused) return new ApiError(409, cause.code, refusalText(cause.code))
  return cause instanceof Error ? cause : new Error("Unknown failure", { cause })
}

function refusalText(code: string): string {
  return Object.hasOwn(REFUSAL_TEXTS, code) ? REFUSAL_TEXTS[code as keyof typeof REFUSAL_TEXTS] : UNKNOWN_REFUSAL_TEXT
}
