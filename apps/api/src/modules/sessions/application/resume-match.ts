import { resumeAfter, type ResumeRequest } from "@meujogo/engines"
import type { ChangeMatchClock } from "./change-match-clock.js"
import type { MatchRef } from "./ports/match-store.js"

export class ResumeMatch {
  constructor(private readonly clock: ChangeMatchClock) {}

  execute(ref: MatchRef, request: ResumeRequest): Promise<void> {
    return this.clock.execute(ref, (clock, now) =>
      resumeAfter(clock, request, now)
    )
  }
}
