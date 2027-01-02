import type { SeasonClosingBlock } from "@meujogo/shared"

export const BLOCK_REASONS: Record<SeasonClosingBlock, string> = {
  session_in_progress: "Tem jogo rolando. Encerre a sessão antes.",
  season_without_sessions: "Esta temporada ainda não tem jogo encerrado.",
}

/** As `seasonTitle`, in the middle of a sentence. */
export function seasonInText(name: string): string {
  return /^temporada/i.test(name) ? name : `temporada ${name}`
}

export function movingSessionsText(count: number): string | null {
  if (count === 0) return null
  return count === 1
    ? "1 jogo marcado passa para a próxima temporada."
    : `${String(count)} jogos marcados passam para a próxima temporada.`
}

export function sessionsText(count: number): string {
  return count === 1 ? "1 sessão" : `${String(count)} sessões`
}
