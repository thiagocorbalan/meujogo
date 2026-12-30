import { ValidationFailedError } from "../../../http/validation-failed.error.js"
import { InvalidClockRequestError } from "../domain/match-errors.js"

const TEXTS: Readonly<Record<InvalidClockRequestError["field"], string>> = {
  playedS: "Tempo de jogo inválido.",
  pausedForS: "Tempo de pausa inválido.",
  clientEventId: "Pausa inválida.",
}

/** Answers a refused time as any other invalid field of the body. */
export function throwAsInvalidClock(error: unknown): never {
  if (!(error instanceof InvalidClockRequestError)) throw error
  throw new ValidationFailedError({ [error.field]: [TEXTS[error.field]] })
}
