import { and, eq, sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  attendance,
  gameSession,
  sessionGoalkeeper,
  team,
  teamPlayer,
} from "../../../db/schema/index.js"
import type {
  DrawWriter,
  NewDraw,
  NewTeam,
} from "../application/ports/draw-writer.js"
import type { SessionRef } from "../application/session-ref.js"
import type { MatchPlan } from "../domain/match-plan.js"
import type { SessionStatus } from "../domain/session-status.js"
import { isGoalkeeperOf, isSession } from "./session-rows.js"

export class DrizzleDrawWriter implements DrawWriter {
  constructor(private readonly db: Database) {}

  async saveDraw(
    ref: SessionRef,
    { teams, queue }: NewDraw,
    plan: MatchPlan,
    { changedBy, at }: { changedBy: string; at: Date }
  ): Promise<void> {
    await this.eraseTeams(ref, plan, changedBy)
    const teamIds = await this.insertTeams(ref, teams)
    const members = teams.flatMap(({ playerIds }, index) => {
      const teamId = teamIds.get(index + 1)
      if (!teamId) throw new Error("Team was not created")
      return playerIds.map((playerId) => ({
        ...ref,
        teamId,
        playerId,
        joinedAt: at,
      }))
    })
    if (members.length > 0) await this.db.insert(teamPlayer).values(members)
    await this.enqueue(ref, queue, changedBy)
    await this.saveStatus(ref, "drawn")
  }

  async discardDraw(
    ref: SessionRef,
    plan: MatchPlan,
    changedBy: string
  ): Promise<void> {
    await this.eraseTeams(ref, plan, changedBy)
    await this.saveStatus(ref, "preparing")
  }

  private async eraseTeams(
    ref: SessionRef,
    plan: MatchPlan,
    changedBy: string
  ): Promise<void> {
    const { groupId, sessionId } = ref
    await this.eraseSetup(ref, plan)
    await this.db
      .delete(teamPlayer)
      .where(
        and(
          eq(teamPlayer.groupId, groupId),
          eq(teamPlayer.sessionId, sessionId)
        )
      )
    await this.db
      .delete(team)
      .where(and(eq(team.groupId, groupId), eq(team.sessionId, sessionId)))
    await this.db
      .update(attendance)
      .set({ status: "confirmed", queuePosition: null, updatedBy: changedBy })
      .where(
        and(
          eq(attendance.groupId, groupId),
          eq(attendance.sessionId, sessionId),
          eq(attendance.status, "queued")
        )
      )
  }

  /** Points to the teams, so it goes before them. */
  private async eraseSetup(
    ref: SessionRef,
    { matchFormat, plannedMatches }: MatchPlan
  ): Promise<void> {
    await this.db.delete(sessionGoalkeeper).where(isGoalkeeperOf(ref))
    await this.db
      .update(gameSession)
      .set({
        matchFormat,
        plannedMatches,
        firstTeamAId: null,
        firstTeamBId: null,
      })
      .where(isSession(ref))
  }

  /** Answers the id of the team in each position. */
  private async insertTeams(
    ref: SessionRef,
    teams: readonly NewTeam[]
  ): Promise<Map<number, string>> {
    const created = await this.db
      .insert(team)
      .values(
        teams.map(({ name, colorName, colorHex }, index) => ({
          ...ref,
          name,
          colorName,
          colorHex,
          position: index + 1,
        }))
      )
      .returning({ id: team.id, position: team.position })
    return new Map(created.map(({ id, position }) => [position, id]))
  }

  private async enqueue(
    ref: SessionRef,
    queue: readonly string[],
    changedBy: string
  ): Promise<void> {
    if (queue.length === 0) return
    await this.db
      .insert(attendance)
      .values(
        queue.map((playerId, index) => ({
          ...ref,
          playerId,
          status: "queued" as const,
          queuePosition: index + 1,
          updatedBy: changedBy,
        }))
      )
      .onConflictDoUpdate({
        target: [attendance.sessionId, attendance.playerId],
        set: {
          status: sql`excluded.status`,
          queuePosition: sql`excluded.queue_position`,
          updatedBy: changedBy,
        },
        setWhere: eq(attendance.groupId, ref.groupId),
      })
  }

  private async saveStatus(
    ref: SessionRef,
    status: SessionStatus
  ): Promise<void> {
    await this.db.update(gameSession).set({ status }).where(isSession(ref))
  }
}
