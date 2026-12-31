import {
  rankTeams,
  scoreOf,
  sessionElo,
  type EloChange,
  type EloMatch,
  type EloParticipation,
  type PlayerElo,
  type ScoringEvent,
  type TeamStanding,
} from "@meujogo/engines"
import type { MatchSummary } from "../domain/match.js"
import type { SessionConfig } from "../domain/session.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"

/** One stay on the field, of who left it or not. */
export interface Stay extends EloParticipation {
  readonly matchId: string
}

export interface PlayedNight {
  readonly config: Pick<SessionConfig, "eloKFactor" | "goalkeeperMode">
  /** In the order of the session. */
  readonly teams: readonly { readonly id: string }[]
  /** Who did not play stays out of the result. */
  readonly players: readonly PlayerElo[]
  /** All of them finished. */
  readonly matches: readonly MatchSummary[]
  /** By the id of the match. */
  readonly events: ReadonlyMap<string, readonly ScoringEvent[]>
  readonly stays: readonly Stay[]
}

export interface SessionResult {
  /** Best first. */
  readonly standings: readonly TeamStanding[]
  readonly elo: readonly EloChange[]
}

export interface SavedResult extends SessionResult {
  readonly closedAt: Date
}

export interface ResultView extends Pick<
  SavedResult,
  "standings" | "closedAt"
> {
  /** By name. */
  readonly elo: readonly {
    readonly player: RosterPlayer
    readonly before: number
    readonly after: number
  }[]
}

/** The only source of the preview and of what the closing saves. */
export function resultOf({
  config,
  teams,
  players,
  matches,
  events,
  stays,
}: PlayedNight): SessionResult {
  const playedIds = playerIdsOf(stays)
  const scored = matches.map(({ id, teamAId, teamBId }): EloMatch => {
    const field = { teamAId, teamBId }
    const { a, b } = scoreOf(events.get(id) ?? [], field)
    return {
      ...field,
      goalsA: a,
      goalsB: b,
      participations: stays.filter(({ matchId }) => matchId === id),
    }
  })
  return {
    standings: rankTeams({
      teamIds: teams.map(({ id }) => id),
      matches: scored,
    }),
    elo: sessionElo({
      kFactor: config.eloKFactor,
      goalkeeperMode: config.goalkeeperMode,
      players: players.filter(({ id }) => playedIds.has(id)),
      matches: scored,
    }),
  }
}

export function championIdsOf(standings: readonly TeamStanding[]): string[] {
  return standings
    .filter(({ isChampion }) => isChampion)
    .map(({ teamId }) => teamId)
}

export function playerIdsOf(stays: readonly Stay[]): ReadonlySet<string> {
  return new Set(stays.map(({ playerId }) => playerId))
}

export function describeResult(
  { standings, elo, closedAt }: SavedResult,
  players: readonly RosterPlayer[]
): ResultView {
  const changes = new Map(elo.map((change) => [change.playerId, change]))
  return {
    standings,
    closedAt,
    elo: players.flatMap((player) => {
      const change = changes.get(player.id)
      if (!change) return []
      return [{ player, before: change.before, after: change.after }]
    }),
  }
}
