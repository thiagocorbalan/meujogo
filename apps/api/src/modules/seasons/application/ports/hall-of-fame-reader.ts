import type { SeasonRef } from "../../domain/season.js"

export const HALL_OF_FAME_READER = Symbol("HallOfFameReader")

export interface ClosedSession {
  readonly id: string
  readonly startsAt: Date
  readonly championPhotoKey: string | null
}

export interface ChampionTeam {
  readonly sessionId: string
  readonly id: string
  readonly name: string
  readonly colorName: string
  readonly colorHex: string
}

/** Someone who played for a champion in at least one match. */
export interface ChampionPlayer {
  readonly teamId: string
  readonly playerId: string
}

/** Each one reads the whole season at once, and only its closed sessions. */
export interface HallOfFameReader {
  /** From the newest to the oldest. */
  listClosedSessions(ref: SeasonRef): Promise<ClosedSession[]>
  /** The saved ones, in the order of the session. */
  listChampionTeams(ref: SeasonRef): Promise<ChampionTeam[]>
  listChampionPlayers(ref: SeasonRef): Promise<ChampionPlayer[]>
}
