import { pauseAt, type PauseRequest } from "@meujogo/engines"
import type { ChangeMatchClock } from "./change-match-clock.js"
import type { MatchRef } from "./ports/match-store.js"

export class PauseMatch {
  constructor(private readonly clock: ChangeMatchClock) {}

  execute(ref: MatchRef, request: PauseRequest): Promise<void> {
    return this.clock.execute(ref, (clock, now) => pauseAt(clock, request, now))
  }
}
