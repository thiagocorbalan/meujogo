import { goalsPerMatchOf, type DrawPlayer } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { requireTeamsUnlocked } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { CurrentPool, DrawPoolReader } from "./draw-pool-reader.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { GoalHistory } from "./ports/goal-history.js"
import type { PlayerAttributesReader } from "./ports/player-attributes-reader.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionRef } from "./session-ref.js"

export interface DrawState extends CurrentPool {
  readonly session: Session
  /** Every player of the group, with what counts in the balance. */
  readonly rated: ReadonlyMap<string, DrawPlayer>
}

/** What a draw starts from, while the teams of the session can still change. */
export class DrawStateReader {
  constructor(
    private readonly sessions: SessionFinder,
    private readonly pools: DrawPoolReader,
    private readonly attributes: PlayerAttributesReader,
    private readonly goals: GoalHistory
  ) {}

  async read(ref: SessionRef): Promise<DrawState> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    requireTeamsUnlocked(session.status)
    const current = await this.pools.read(ref, session)
    const rated = await this.rate(ref.groupId, current.roster)
    return { ...current, session, rated }
  }

  private async rate(
    groupId: string,
    { players }: Roster
  ): Promise<Map<string, DrawPlayer>> {
    const attributes = await this.attributes.readAttributes(groupId)
    const tallies = await this.goals.listTallies(groupId)
    const tallyOf = new Map(tallies.map((tally) => [tally.playerId, tally]))
    const goalsPerMatch = goalsPerMatchOf(
      players.map(({ id }) => ({
        id,
        goals: tallyOf.get(id)?.goals ?? 0,
        matches: tallyOf.get(id)?.matches ?? 0,
      }))
    )
    return new Map(
      players.map(({ id, elo }) => [
        id,
        {
          id,
          elo,
          ...valueOf(attributes, id),
          goalsPerMatch: valueOf(goalsPerMatch, id),
        },
      ])
    )
  }
}

export function valueOf<Value>(
  byId: ReadonlyMap<string, Value>,
  id: string
): Value {
  const value = byId.get(id)
  if (value === undefined) throw new Error("Player is not in the group")
  return value
}
