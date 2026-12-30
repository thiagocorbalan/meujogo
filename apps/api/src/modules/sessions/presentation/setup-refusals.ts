import { MAX_VESTS } from "@meujogo/shared"
import { ValidationFailedError } from "../../../http/validation-failed.error.js"
import {
  InvalidSetupError,
  type SetupRefusal,
} from "../domain/session-errors.js"

export const TEAM_GONE = "Esse time não é mais deste jogo."

const TEXTS: Readonly<Record<SetupRefusal, string>> = {
  team_gone: TEAM_GONE,
  mode_has_no_goalkeeper: "Este jogo não tem goleiro fixo.",
  unknown_slot: "Este gol não é deste jogo.",
  slot_taken: "Este gol já tem goleiro.",
  player_repeated: "Este jogador está repetido.",
  player_unavailable: "Este jogador não pode ir para o gol agora.",
  replacement_required: "Escolha quem entra na linha no lugar dele.",
  replacement_unavailable: "Este jogador não pode entrar na linha agora.",
  name_taken: "A quadra já tem uma cor com esse nome.",
  vest_set_full: `A quadra já tem ${String(MAX_VESTS)} cores, o máximo.`,
}

/** Answers a refused choice as any other invalid field of the body. */
export function throwAsInvalidField(error: unknown): never {
  if (!(error instanceof InvalidSetupError)) throw error
  throw new ValidationFailedError({ [error.field]: [TEXTS[error.reason]] })
}
