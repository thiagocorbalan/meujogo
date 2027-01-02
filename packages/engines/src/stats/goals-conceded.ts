import { teamThatScored } from "../match/score-of.ts"
import { goalkeeperAgainst } from "../match/stays.ts"
import type { GoalEvent, MatchStay, OwnGoalEvent } from "../match/types.ts"
import type { CountedEvent } from "./counted-events.ts"
import type { PlayedMatch } from "./types.ts"

/** Who conceded each goal, once per goal. A goal against an empty goal has nobody. */
export function concedersOf(
  match: PlayedMatch,
  events: readonly CountedEvent[]
): string[] {
  return events.flatMap((event) => {
    if (event.type === "missed_penalty") return []
    return concederOf(event, match)?.playerId ?? []
  })
}

function concederOf(
  event: GoalEvent | OwnGoalEvent,
  match: PlayedMatch
): MatchStay | undefined {
  const { stays } = match
  const scoringTeamId = teamThatScored(event, match)
  if (event.minuteS === null) return starterAgainst(stays, scoringTeamId)
  // Who scored may take the goal of the other team in that same second.
  const others =
    event.type === "goal"
      ? stays.filter(({ playerId }) => playerId !== event.playerId)
      : stays
  return goalkeeperAgainst(
    withoutEnd(others, match.playedS),
    scoringTeamId,
    event.minuteS
  )
}

/** When the clock goes back, a goal may be later than the exits at the end of the match. */
function withoutEnd(stays: readonly MatchStay[], playedS: number): MatchStay[] {
  return stays.map((stay) =>
    stay.leftAtS !== null && stay.leftAtS >= playedS
      ? { ...stay, leftAtS: null }
      : stay
  )
}

function starterAgainst(
  stays: readonly MatchStay[],
  scoringTeamId: string
): MatchStay | undefined {
  return stays.find(
    ({ role, teamId, enteredAtS }) =>
      role === "goalkeeper" && teamId !== scoringTeamId && enteredAtS === 0
  )
}
