import type { Session } from "../../domain/session.js"

export const OPEN_GAMES_READER = Symbol("OpenGamesReader")

export interface OpenGame extends Pick<Session, "id" | "status"> {
  readonly venueId: string
}

export interface OpenGamesReader {
  /** Without locks: the ones that did not start and the ones in progress. */
  listOpen(groupId: string): Promise<OpenGame[]>
}
