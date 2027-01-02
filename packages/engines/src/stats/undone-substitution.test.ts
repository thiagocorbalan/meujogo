import { describe, expect, it } from "vitest"
import { addLateGoal } from "../match/add-late-goal.ts"
import {
  applyMatchCommand,
  type MatchCommand,
} from "../match/apply-match-command.ts"
import { PAUSE_1, second } from "../match/testing/clocks.ts"
import { SQUAD, stateOf, stateWith } from "../match/testing/states.ts"
import type { MatchState } from "../match/types.ts"
import { playerStats } from "./player-stats.ts"

const GOAL = {
  type: "goal",
  clientEventId: "goal-1",
  playerId: "ana",
  isPenalty: false,
} as const

const GOAL_AT_60 = { ...GOAL, playedS: 60, seenPauses: [] }

const giveTheAssistToGilAndUndo = (
  playedS: number,
  seenPauses: readonly string[] = []
): MatchCommand[] => [
  {
    ...{ type: "substitution", clientEventId: "substitution-1" },
    ...{ playedS, seenPauses, squad: SQUAD },
    ...{ outPlayerId: "bia", inPlayerId: "gil" },
    ...{ reason: "none", isTemporary: true },
  },
  { type: "assist", goalEventId: "goal-1", assistPlayerId: "gil" },
  { type: "undo", targetId: "substitution-1" },
]

const after = (state: MatchState, ...commands: readonly MatchCommand[]) =>
  commands.reduce(
    (last, command) => stateOf(applyMatchCommand(last, command, second(100))),
    state
  )

describe("playerStats: the assist of who has no stay after an undone substitution", () => {
  it.each([
    [
      "in the second of the goal",
      after(stateWith(), GOAL_AT_60, ...giveTheAssistToGilAndUndo(60)),
    ],
    [
      "in a pause",
      after(
        stateWith(),
        { type: "pause", clientEventId: PAUSE_1, playedS: 60 },
        { ...GOAL_AT_60, seenPauses: [PAUSE_1] },
        ...giveTheAssistToGilAndUndo(60, [PAUSE_1])
      ),
    ],
    [
      "after a goal without a minute",
      after(
        stateOf(
          addLateGoal(stateWith(), { ...GOAL, minuteS: null }, second(100))
        ),
        ...giveTheAssistToGilAndUndo(90)
      ),
    ],
  ])("%s, counts for nobody, and the goal stays", (_when, state) => {
    const { teams, stays, events } = state
    expect(events[0]).toMatchObject({ type: "goal", relatedPlayerId: "gil" })
    expect(stays.map(({ playerId }) => playerId)).not.toContain("gil")

    const stats = playerStats({
      matches: [
        {
          id: "m1",
          ...teams,
          goalsA: 1,
          goalsB: 0,
          playedS: 600,
          stays,
          events,
        },
      ],
    })

    const people = stats.map(({ playerId }) => playerId)
    expect(people).toEqual(["ana", "bia", "caio", "duda", "kai", "keo"])
    expect(stats.filter(({ assists }) => assists > 0)).toEqual([])
    expect(stats[0]).toMatchObject({ playerId: "ana", goals: 1, wins: 1 })
    expect(stats.at(-1)).toMatchObject({ playerId: "keo", goalsConceded: 1 })
  })
})
