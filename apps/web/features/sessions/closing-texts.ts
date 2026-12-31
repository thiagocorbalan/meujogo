import type { TeamIdentity } from "@meujogo/shared"
import { AccountChangedError, AccountNotConfirmedError } from "../../lib/account-errors"
import { ApiError, mayHaveBeenWritten } from "../../lib/api-client"

const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" })

export const ONLY_ADMIN_CLOSES = "Só o admin encerra antes da última partida."
const NOTHING_SAVED = "Não deu para encerrar. Nada foi aplicado. Tenta de novo."
const MAYBE_CLOSED = "Não deu para confirmar se a sessão foi encerrada. Tenta de novo."

/** "Campeão: Time Vermelho", "Cocampeões: Vermelho e Preto" */
export function championsText(champions: readonly TeamIdentity[]): string {
  const [first, ...others] = champions
  if (!first) return "Classificação"
  if (others.length === 0) return `Campeão: ${first.name}`
  return `Cocampeões: ${LIST.format(champions.map(({ colorName }) => colorName))}`
}

export function unratedTitle(count: number): string {
  return count === 1 ? "1 jogador sem avaliação" : `${String(count)} jogadores sem avaliação`
}

/** `null` for what the API, or the sign-in, has its own words for. */
export function closingFailureText(error: Error): string | null {
  if (error instanceof AccountChangedError) return null
  if (error instanceof AccountNotConfirmedError) return NOTHING_SAVED
  if (mayHaveBeenWritten(error)) return MAYBE_CLOSED
  return error instanceof ApiError && error.status >= 500 ? NOTHING_SAVED : null
}
