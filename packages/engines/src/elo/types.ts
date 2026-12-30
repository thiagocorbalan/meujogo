import type { GoalkeeperMode } from "../goalkeepers/types.ts"
import type { MatchScore, Participation } from "../standings/types.ts"

export interface PlayerElo {
  readonly id: string
  /** At the start of the session. */
  readonly elo: number
}

export type MatchRole = "outfield" | "goalkeeper"

export interface EloParticipation extends Omit<Participation, "matchId"> {
  readonly role: MatchRole
}

export interface EloMatch extends MatchScore {
  readonly participations: readonly EloParticipation[]
}

export interface SessionEloInput {
  /** The most a match can move the ELO of a player. */
  readonly kFactor: number
  readonly goalkeeperMode: GoalkeeperMode
  /** Everyone who has a participation. Who has none stays out of the result. */
  readonly players: readonly PlayerElo[]
  /** Only the finished ones, each of them once. */
  readonly matches: readonly EloMatch[]
}

export interface EloChange {
  readonly playerId: string
  readonly before: number
  /** Not rounded: what a person reads is `after` minus `before`. */
  readonly delta: number
  readonly after: number
}

export type EloTier = "bronze" | "silver" | "gold" | "diamond"

/** The lowest ELO of each tier. Below `silver` is bronze. */
export type TierCuts = Readonly<Record<Exclude<EloTier, "bronze">, number>>
