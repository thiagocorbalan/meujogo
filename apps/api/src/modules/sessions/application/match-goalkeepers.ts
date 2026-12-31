import {
  isSameSlot,
  type GoalkeeperAssignment,
  type GoalkeeperRequest,
  type GoalkeeperSlot,
} from "@meujogo/engines"
import type { MatchTeams } from "../domain/match.js"
import type { Session, SessionConfig } from "../domain/session.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { Participant } from "./ports/match-store.js"
import type { SetupReader, SetupWriter } from "./ports/setup-store.js"
import { isSameSetup } from "./same-setup.js"
import { sessionPlayersOf } from "./session-players.js"
import type { SessionRef } from "./session-ref.js"
import { currentGoalkeepers } from "./setup-goalkeepers.js"

export interface EndedMatch {
  readonly teams: MatchTeams
  readonly config: Pick<SessionConfig, "goalkeeperMode">
  readonly roster: Roster
  /** Who was on the field at the end. */
  readonly present: readonly Participant[]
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

  /**
   * Each goal of the match stays with who defended it at the end. Who has a team or
   * waits in the queue was there for a single match.
   */
  async keepAfter(ref: SessionRef, match: EndedMatch): Promise<void> {
    const { roster, config } = match
    const available = sessionPlayersOf(roster.players, config, null)
      .filter(({ situation }) => situation === "available_goalkeeper")
      .map(({ id }) => id)
    const defended = goalsOf(match)
    await this.change(ref, (goalkeepers) => [
      ...goalkeepers.filter(
        ({ slot, playerId }) =>
          available.includes(playerId) &&
          !defended.some((goal) => isSameSlot(goal.slot, slot))
      ),
      ...defended.flatMap(({ slot, playerId }) =>
        playerId !== undefined && available.includes(playerId)
          ? [{ slot, playerId }]
          : []
      ),
    ])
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

function goalsOf({
  teams: { teamAId, teamBId },
  config: { goalkeeperMode },
  present,
}: EndedMatch): {
  readonly slot: GoalkeeperSlot
  readonly playerId: string | undefined
}[] {
  if (goalkeeperMode === "none") return []
  const sides = [
    { side: "a", teamId: teamAId },
    { side: "b", teamId: teamBId },
  ] as const
  return sides.map(({ side, teamId }) => ({
    slot: goalkeeperMode === "fixed" ? { side } : { teamId },
    playerId: present.find(
      (one) => one.teamId === teamId && one.role === "goalkeeper"
    )?.playerId,
  }))
}
