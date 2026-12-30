import { z } from "zod"

/** A day: far beyond any match, even one that somebody forgot to finish. */
export const MAX_PLAYED_SECONDS = 86_400

/** Of a match, with the ones that are over. */
export const MAX_PAUSES = 100

export const PAUSE_INVALID = "Pausa inválida."
export const PLAYED_SECOND_INVALID = "Tempo de jogo inválido."

export function secondsSchema(error: string) {
  return z.int(error).min(0, error).max(MAX_PLAYED_SECONDS, error)
}
