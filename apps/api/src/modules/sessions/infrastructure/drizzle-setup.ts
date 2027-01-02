import type { GoalkeeperRequest } from "@meujogo/engines"
import { and, asc, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  sessionGoalkeeper,
  team,
} from "../../../db/schema/index.js"
import type {
  Setup,
  SetupReader,
  SetupWriter,
  TeamVest,
} from "../application/ports/setup-store.js"
import type { SessionRef } from "../application/session-ref.js"
import type { MatchPlan } from "../domain/match-plan.js"
import { isGoalkeeperOf, isSession } from "./session-rows.js"

type GoalkeeperRow = Pick<
  typeof sessionGoalkeeper.$inferSelect,
  "side" | "teamId" | "playerId" | "replacementPlayerId"
>

export class DrizzleSetup implements SetupReader, SetupWriter {
  constructor(private readonly db: Database) {}

  async readSetup(ref: SessionRef): Promise<Setup | null> {
    const [session] = await this.db
      .select({
        teamAId: gameSession.firstTeamAId,
        teamBId: gameSession.firstTeamBId,
      })
      .from(gameSession)
      .where(isSession(ref))
    if (!session?.teamAId || !session.teamBId) return null
    const { teamAId, teamBId } = session
    const goalkeepers = await this.readGoalkeepers(ref)
    return { firstMatch: { teamAId, teamBId }, goalkeepers }
  }

  async saveVests(ref: SessionRef, vests: readonly TeamVest[]): Promise<void> {
    if (vests.length === 0) return
    const parked = freeColors(await this.readColors(ref), vests)
    // The colors are unique at every step, so two teams cannot trade them directly.
    for (const [index, { teamId }] of vests.entries()) {
      await this.updateTeam(ref, teamId, { colorHex: parked[index] })
    }
    for (const { teamId, ...label } of vests) {
      await this.updateTeam(ref, teamId, label)
    }
  }

  async saveSetup(
    ref: SessionRef,
    { firstMatch, goalkeepers }: Setup
  ): Promise<void> {
    await this.db
      .update(gameSession)
      .set({
        firstTeamAId: firstMatch.teamAId,
        firstTeamBId: firstMatch.teamBId,
      })
      .where(isSession(ref))
    await this.db.delete(sessionGoalkeeper).where(isGoalkeeperOf(ref))
    if (goalkeepers.length === 0) return
    await this.db
      .insert(sessionGoalkeeper)
      .values(goalkeepers.map((goalkeeper) => toRow(ref, goalkeeper)))
  }

  async savePlan(
    ref: SessionRef,
    { matchFormat, plannedMatches }: MatchPlan
  ): Promise<void> {
    await this.db
      .update(gameSession)
      .set({ matchFormat, plannedMatches })
      .where(isSession(ref))
  }

  private async readGoalkeepers(ref: SessionRef): Promise<GoalkeeperRequest[]> {
    const rows = await this.db
      .select({
        side: sessionGoalkeeper.side,
        teamId: sessionGoalkeeper.teamId,
        playerId: sessionGoalkeeper.playerId,
        replacementPlayerId: sessionGoalkeeper.replacementPlayerId,
      })
      .from(sessionGoalkeeper)
      .where(isGoalkeeperOf(ref))
      .orderBy(asc(sessionGoalkeeper.side), asc(sessionGoalkeeper.teamId))
    return rows.map(toRequest)
  }

  private async readColors({
    groupId,
    sessionId,
  }: SessionRef): Promise<string[]> {
    const rows = await this.db
      .select({ colorHex: team.colorHex })
      .from(team)
      .where(and(eq(team.groupId, groupId), eq(team.sessionId, sessionId)))
    return rows.map(({ colorHex }) => colorHex)
  }

  private async updateTeam(
    { groupId, sessionId }: SessionRef,
    teamId: string,
    changes: Partial<typeof team.$inferInsert>
  ): Promise<void> {
    await this.db
      .update(team)
      .set(changes)
      .where(
        and(
          eq(team.groupId, groupId),
          eq(team.sessionId, sessionId),
          eq(team.id, teamId)
        )
      )
  }
}

/** One for each vest, that no team has or is about to have. */
function freeColors(
  current: readonly string[],
  vests: readonly TeamVest[]
): string[] {
  const taken = new Set([...current, ...vests.map(({ colorHex }) => colorHex)])
  return Array.from(
    { length: taken.size + vests.length },
    (_, index) => `#${index.toString(16).toUpperCase().padStart(6, "0")}`
  )
    .filter((color) => !taken.has(color))
    .slice(0, vests.length)
}

function toRow(
  ref: SessionRef,
  { slot, playerId, replacementId }: GoalkeeperRequest
): typeof sessionGoalkeeper.$inferInsert {
  return { ...ref, ...slot, playerId, replacementPlayerId: replacementId }
}

function toRequest({
  side,
  teamId,
  playerId,
  replacementPlayerId,
}: GoalkeeperRow): GoalkeeperRequest {
  return {
    slot: slotOf({ side, teamId }),
    playerId,
    replacementId: replacementPlayerId ?? undefined,
  }
}

function slotOf({
  side,
  teamId,
}: Pick<GoalkeeperRow, "side" | "teamId">): GoalkeeperRequest["slot"] {
  if (side) return { side }
  if (teamId) return { teamId }
  throw new Error("Goalkeeper without a side and a team")
}
