import { z } from "zod"

/** A day: far beyond any match, even one that somebody forgot to finish. */
export const MAX_PLAYED_SECONDS = 86_400

export const PLAYED_SECOND_INVALID = "Tempo de jogo inválido."

export function secondsSchema(error: string) {
  return z.int(error).min(0, error).max(MAX_PLAYED_SECONDS, error)
}
