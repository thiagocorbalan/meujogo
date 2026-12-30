import type {
  GoalEvent,
  MatchChange,
  MatchState,
  MatchStay,
  MissedPenaltyEvent,
  OwnGoalEvent,
} from "../types.ts"
import { clockWith } from "./clocks.ts"

export const TEAMS = { teamAId: "A", teamBId: "B" }

export const stay = (
  playerId: string,
  teamId: string,
  { role = "outfield", enteredAtS = 0, leftAtS = null }: Partial<MatchStay> = {}
): MatchStay => ({ playerId, teamId, role, enteredAtS, leftAtS })

/** Ana, Bia and Kai in the goal against Caio, Duda and Keo in the goal. */
export const stateWith = (change: Partial<MatchState> = {}): MatchState => ({
  teams: TEAMS,
  stays: [
    stay("kai", "A", { role: "goalkeeper" }),
    stay("ana", "A"),
    stay("bia", "A"),
    stay("keo", "B", { role: "goalkeeper" }),
    stay("caio", "B"),
    stay("duda", "B"),
  ],
  events: [],
  clock: clockWith([]),
  assistsEnabled: true,
  undoableEventId: null,
  ...change,
})

export const goal = (change: Partial<GoalEvent> = {}): GoalEvent => ({
  type: "goal",
  clientEventId: "goal-1",
  minuteS: 60,
  teamId: "A",
  playerId: "ana",
  isPenalty: false,
  relatedPlayerId: null,
  isVoided: false,
  ...change,
})

export const ownGoal = (change: Partial<OwnGoalEvent> = {}): OwnGoalEvent => ({
  type: "own_goal",
  clientEventId: "own-goal-1",
  minuteS: 60,
  teamId: "A",
  playerId: "ana",
  relatedPlayerId: null,
  isVoided: false,
  ...change,
})

export const missedPenalty = (
  change: Partial<MissedPenaltyEvent> = {}
): MissedPenaltyEvent => ({
  type: "missed_penalty",
  clientEventId: "penalty-1",
  minuteS: 60,
  teamId: "A",
  playerId: "ana",
  result: "off_target",
  relatedPlayerId: null,
  isVoided: false,
  ...change,
})

export function stateOf(change: MatchChange): MatchState {
  if (!change.accepted) throw new Error(`refused: ${change.refusal}`)
  return change.state
}

export const refusedAs = (refusal: string) => ({ accepted: false, refusal })
