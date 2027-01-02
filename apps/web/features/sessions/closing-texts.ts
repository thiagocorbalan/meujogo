import type { TeamIdentity } from "@meujogo/shared"
import { AccountChangedError, AccountNotConfirmedError } from "../../lib/account-errors"
import { codeOf } from "../../lib/api-client"
import { mayHaveClosed } from "./closing-doubt"

const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" })

export const ONLY_ADMIN_CLOSES = "Só o admin encerra antes da última partida."
const NOTHING_SAVED = "Não deu para encerrar. Nada foi aplicado. Tenta de novo."
const MAYBE_CLOSED = "Não deu para confirmar se a sessão foi encerrada. Tenta de novo."

/** "Ana, Bia e Caio" */
export function listText(names: readonly string[]): string {
  return LIST.format(names)
}

/** "Campeão: Time Vermelho", "Cocampeões: Vermelho e Preto" */
export function championsText(champions: readonly TeamIdentity[]): string {
  const [first, ...others] = champions
  if (!first) return "Classificação"
  if (others.length === 0) return `Campeão: ${first.name}`
  return `Cocampeões: ${listText(champions.map(({ colorName }) => colorName))}`
}

export function unratedTitle(count: number): string {
  return count === 1 ? "1 jogador sem avaliação" : `${String(count)} jogadores sem avaliação`
}

/** `null` for what the API, or the sign-in, has its own words for. */
export function closingFailureText(error: Error, { isInDoubt }: { isInDoubt: boolean }): string | null {
  if (error instanceof AccountChangedError) return null
  if (mayHaveClosed(error)) return MAYBE_CLOSED
  const wasNotTried = error instanceof AccountNotConfirmedError || codeOf(error) === "session_busy"
  if (!wasNotTried) return null
  // Says nothing about the try before it.
  return isInDoubt ? MAYBE_CLOSED : NOTHING_SAVED
}
