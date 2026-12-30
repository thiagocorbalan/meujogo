import { z } from "zod"

/** A day: far beyond any match, even one that somebody forgot to finish. */
export const MAX_PLAYED_SECONDS = 86_400

/** That people can make in a match, with the ones that are over. */
export const MAX_REQUESTED_PAUSES = 100

/** Of a match, also with the ones that the server makes when an end is canceled. */
export const MAX_PAUSES = 150

export const PAUSE_INVALID = "Pausa inválida."
export const PLAYED_SECOND_INVALID = "Tempo de jogo inválido."

export function secondsSchema(error: string) {
  return z.int(error).min(0, error).max(MAX_PLAYED_SECONDS, error)
}
