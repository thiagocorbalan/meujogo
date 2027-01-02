import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import { pickCurrentSession } from "../domain/current-session.js"
import { nextWeeklyDate } from "../domain/game-day.js"
import { matchDurationOf, planMatches } from "../domain/match-plan.js"
import type { DescribeSession, SessionDescription } from "./describe-session.js"
import type { CurrentSessionReader } from "./ports/current-session-reader.js"

export interface CurrentSession {
  readonly session: SessionDescription | null
  readonly suggestedStartsAt: Date | null
  readonly newSession: {
    readonly plannedMatches: number
    readonly matchDurationMin: number
  }
}

export class GetCurrentSession {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: CurrentSessionReader,
    private readonly describeSession: DescribeSession,
    private readonly now: () => Date
  ) {}

  execute(groupId: string): Promise<CurrentSession> {
    const now = this.now()
    return this.snapshot.inSnapshot(() => this.read(groupId, now))
  }

  private async read(groupId: string, now: Date): Promise<CurrentSession> {
    // One at a time: inside a snapshot they share a connection.
    const candidates = await this.sessions.listCandidates(groupId, now)
    const latestStart = await this.sessions.findLatestStart(groupId)
    const config = await this.sessions.readConfig(groupId)
    const { matchFormat, plannedMatches } = planMatches("short", config)
    const session = pickCurrentSession(candidates, now)
    return {
      session:
        session && (await this.describeSession.execute(groupId, session, now)),
      suggestedStartsAt: latestStart && nextWeeklyDate(latestStart, now),
      newSession: {
        plannedMatches,
        matchDurationMin: matchDurationOf({ matchFormat, config }),
      },
    }
  }
}
