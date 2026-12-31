import type { Squad, SquadPlayer } from "../squad.ts"
import type {
  GoalkeeperChangeEvent,
  InjuryEvent,
  SubstitutionEvent,
  GoalEvent,
  MatchChange,
  MatchState,
  MatchStay,
  MissedPenaltyEvent,
  OwnGoalEvent,
} from "../types.ts"
import { withClock } from "../late-pause.ts"
import { clockWith, second } from "./clocks.ts"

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
  playersPerTeam: 2,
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

export const substitution = (
  change: Partial<SubstitutionEvent> = {}
): SubstitutionEvent => ({
  type: "substitution",
  clientEventId: "substitution-1",
  minuteS: 60,
  teamId: "A",
  playerId: "bia",
  relatedPlayerId: "gil",
  reason: "none",
  isTemporary: true,
  isVoided: false,
  ...change,
})

export const injury = (change: Partial<InjuryEvent> = {}): InjuryEvent => ({
  type: "injury",
  clientEventId: "injury-1",
  minuteS: 60,
  teamId: "A",
  playerId: "bia",
  relatedPlayerId: null,
  isVoided: false,
  ...change,
})

export const goalkeeperChange = (
  change: Partial<GoalkeeperChangeEvent> = {}
): GoalkeeperChangeEvent => ({
  type: "goalkeeper_change",
  clientEventId: "goalkeeper-1",
  minuteS: 60,
  teamId: "A",
  slot: { side: "a" },
  playerId: "kim",
  relatedPlayerId: "kai",
  replacementPlayerId: null,
  isBetweenMatches: false,
  isVoided: false,
  ...change,
})

const playerOf = (
  playerId: string,
  change: Partial<SquadPlayer> = {}
): SquadPlayer => ({
  playerId,
  status: "confirmed",
  teamId: null,
  position: "outfield",
  ...change,
})

/** Team C and two of the queue wait, with Kim free for a goal. */
export const SQUAD: Squad = {
  goalkeeperMode: "fixed",
  reservedGoalkeeperIds: [],
  players: [
    ...["kai", "keo", "kim"].map((id) =>
      playerOf(id, { position: "goalkeeper" })
    ),
    ...["ana", "bia"].map((id) => playerOf(id, { teamId: "A" })),
    ...["caio", "duda"].map((id) => playerOf(id, { teamId: "B" })),
    playerOf("eva", { teamId: "C" }),
    ...["gil", "hugo"].map((id) => playerOf(id, { status: "queued" })),
    playerOf("ivo", { status: null }),
    playerOf("kaua", { status: null, position: "goalkeeper" }),
    playerOf("leo", { status: "injured" }),
    playerOf("mel", { status: "declined" }),
    playerOf("nina", { status: "inactive" }),
  ],
}

export function stateOf(change: MatchChange): MatchState {
  if (!change.accepted) throw new Error(`refused: ${change.refusal}`)
  return change.state
}

/** The match after the end of its open pause. */
export const pausedUntil = (state: MatchState, to: number): MatchState =>
  withClock(state, {
    ...state.clock,
    pauses: state.clock.pauses.map((pause) => ({
      ...pause,
      resumedAt: pause.resumedAt ?? second(to),
    })),
  })

export const refusedAs = (refusal: string) => ({ accepted: false, refusal })
