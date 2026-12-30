import { addLateGoal, type LateGoal } from "@meujogo/engines"
import type { MatchCorrector } from "./match-corrector.js"
import type { MatchRef } from "./ports/match-store.js"

/** A goal that nobody recorded when it happened. */
export class AddLateGoal {
  constructor(private readonly corrector: MatchCorrector) {}

  /** A goal that the match already has stays as it was. */
  execute(
    request: MatchRef & { readonly userId: string },
    goal: LateGoal
  ): Promise<void> {
    return this.corrector.apply(request, ({ state, now }) =>
      addLateGoal(state, goal, now.getTime())
    )
  }
}
