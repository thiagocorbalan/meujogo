import { pickCurrentSession } from "../domain/current-session.js"
import { nextWeeklyDate } from "../domain/game-day.js"
import { countPlannedMatches } from "../domain/planned-matches.js"
import type { Session } from "../domain/session.js"
import type { CurrentSessionReader } from "./ports/current-session-reader.js"

export interface CurrentSession {
  readonly session: Session | null
  readonly suggestedStartsAt: Date | null
  readonly newSession: {
    readonly plannedMatches: number
    readonly matchDurationMin: number
  }
}

export class GetCurrentSession {
  constructor(
    private readonly sessions: CurrentSessionReader,
    private readonly now: () => Date
  ) {}

  async execute(groupId: string): Promise<CurrentSession> {
    const now = this.now()
    const [candidates, latestStart, config] = await Promise.all([
      this.sessions.listCandidates(groupId, now),
      this.sessions.findLatestStart(groupId),
      this.sessions.readConfig(groupId),
    ])
    return {
      session: pickCurrentSession(candidates, now),
      suggestedStartsAt: latestStart && nextWeeklyDate(latestStart, now),
      newSession: {
        plannedMatches: countPlannedMatches(config),
        matchDurationMin: config.matchDurationMin,
      },
    }
  }
}
