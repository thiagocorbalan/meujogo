import {
  goalkeepersAfterMatch,
  type GoalkeeperAssignment,
  type GoalkeeperRequest,
  type MatchEvent,
} from "@meujogo/engines"
import type { MatchTeams } from "../domain/match.js"
import type { Session, SessionConfig } from "../domain/session.js"
import { sessionPlayersOf } from "./match-squad.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { Participation } from "./ports/match-store.js"
import type { SetupReader, SetupWriter } from "./ports/setup-store.js"
import { isSameSetup } from "./same-setup.js"
import type { SessionRef } from "./session-ref.js"
import { currentGoalkeepers } from "./setup-goalkeepers.js"

export interface EndedMatch {
  readonly teams: MatchTeams
  readonly config: Pick<SessionConfig, "goalkeeperMode">
  readonly roster: Roster
  /** Of everyone who passed by it, open for who was on the field at the end. */
  readonly participations: readonly Participation[]
  /** Of the match before this one. */
  readonly eventsBefore: readonly MatchEvent[]
}

/** What each match does to the goalkeepers that the setup chose. */
export class MatchGoalkeepers {
  constructor(
    private readonly reader: SetupReader,
    private readonly writer: SetupWriter
  ) {}

  /** Keeps only who can still be in the goal. A goal without anybody stops no match. */
  async settle(
    ref: SessionRef,
    teams: MatchTeams,
    roster: Roster,
    { status, config }: Session
  ): Promise<GoalkeeperAssignment[]> {
    const saved = await this.reader.readSetup(ref)
    const { assignments } = currentGoalkeepers(
      { firstMatch: teams, goalkeepers: saved?.goalkeepers ?? [] },
      roster,
      config
    )
    const firstMatch = status === "drawn" || !saved ? teams : saved.firstMatch
    await this.writer.saveSetup(ref, { firstMatch, goalkeepers: assignments })
    return assignments
  }

  async keepAfter(
    ref: SessionRef,
    { teams, config, roster, participations, eventsBefore }: EndedMatch
  ): Promise<void> {
    await this.change(ref, (chosen) =>
      goalkeepersAfterMatch({
        mode: config.goalkeeperMode,
        match: teams,
        chosen,
        players: sessionPlayersOf(roster.players, config, null),
        stays: participations,
        eventsBefore,
      })
    )
  }

  /** The goals of who changed place, and the ones where they gave the line to somebody. */
  forget(ref: SessionRef, playerIds: readonly string[]): Promise<void> {
    return this.change(ref, (goalkeepers) =>
      goalkeepers.filter(
        ({ playerId, replacementId = "" }) =>
          !playerIds.includes(playerId) && !playerIds.includes(replacementId)
      )
    )
  }

  private async change(
    { groupId, sessionId }: SessionRef,
    next: (goalkeepers: readonly GoalkeeperRequest[]) => GoalkeeperRequest[]
  ): Promise<void> {
    const ref = { groupId, sessionId }
    const saved = await this.reader.readSetup(ref)
    if (!saved) return
    const changed = { ...saved, goalkeepers: next(saved.goalkeepers) }
    if (isSameSetup(saved, changed)) return
    await this.writer.saveSetup(ref, changed)
  }
}
