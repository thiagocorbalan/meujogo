import type { MatchCommand } from "../apply-match-command.ts"
import type { MatchStay, Score } from "../types.ts"

const idOf = (number: number) =>
  `5e7a1c9d-2b4f-4d6e-8a3c-${String(number).padStart(12, "0")}`

const TEAM_A = idOf(1)
const TEAM_B = idOf(2)
const [KEEPER_A, ANA, BIA] = [idOf(10), idOf(11), idOf(12)]
const [KEEPER_B, CAIO, DUDA] = [idOf(20), idOf(21), idOf(22)]
const LATE_ASSIST_GOAL = idOf(102)
const PAUSE = idOf(200)

const stayOf = (
  playerId: string,
  teamId: string,
  role: MatchStay["role"]
): MatchStay => ({ playerId, teamId, role, enteredAtS: 0, leftAtS: null })

const OWN_GOAL: MatchCommand = {
  type: "own_goal",
  clientEventId: idOf(103),
  playedS: 120,
  seenPauses: [],
  playerId: BIA,
}

interface ExampleCommand {
  /** When it reached the server, in seconds from the start, pauses included. */
  readonly at: number
  readonly command: MatchCommand
}

const COMMANDS: readonly ExampleCommand[] = [
  {
    at: 60,
    command: {
      type: "goal",
      clientEventId: idOf(101),
      playedS: 60,
      seenPauses: [],
      playerId: ANA,
      isPenalty: false,
      assistPlayerId: BIA,
    },
  },
  {
    at: 90,
    command: {
      type: "goal",
      clientEventId: LATE_ASSIST_GOAL,
      playedS: 90,
      seenPauses: [],
      playerId: CAIO,
      isPenalty: false,
    },
  },
  {
    at: 95,
    command: {
      type: "assist",
      goalEventId: LATE_ASSIST_GOAL,
      assistPlayerId: DUDA,
    },
  },
  { at: 120, command: OWN_GOAL },
  { at: 125, command: OWN_GOAL },
  {
    at: 180,
    command: {
      type: "goal",
      clientEventId: idOf(104),
      playedS: 180,
      seenPauses: [],
      playerId: CAIO,
      isPenalty: true,
    },
  },
  {
    at: 200,
    command: { type: "pause", clientEventId: PAUSE, playedS: 200 },
  },
  {
    at: 210,
    command: {
      type: "goal",
      clientEventId: idOf(105),
      playedS: 200,
      seenPauses: [PAUSE],
      playerId: KEEPER_A,
      isPenalty: false,
    },
  },
  {
    at: 230,
    command: {
      type: "resume",
      clientEventId: PAUSE,
      playedS: 200,
      pausedForS: 30,
    },
  },
  {
    at: 300,
    command: {
      type: "missed_penalty",
      clientEventId: idOf(106),
      playedS: 270,
      seenPauses: [PAUSE],
      playerId: ANA,
      result: "saved",
    },
  },
  {
    at: 310,
    command: {
      type: "missed_penalty",
      clientEventId: idOf(107),
      playedS: 280,
      seenPauses: [PAUSE],
      playerId: DUDA,
      result: "off_target",
    },
  },
  {
    at: 700,
    command: {
      type: "goal",
      clientEventId: idOf(108),
      playedS: 670,
      seenPauses: [PAUSE],
      playerId: BIA,
      isPenalty: false,
    },
  },
  {
    at: 705,
    command: {
      type: "goal",
      clientEventId: idOf(109),
      playedS: 675,
      seenPauses: [PAUSE],
      playerId: ANA,
      isPenalty: false,
      assistPlayerId: KEEPER_A,
    },
  },
]

const SCORE: Score = { a: 4, b: 3 }

/** Commands of every type that keeps who is on the field, in the order they arrive, and the score they end with. */
export const EXAMPLE_MATCH = {
  teams: { teamAId: TEAM_A, teamBId: TEAM_B },
  stays: [
    stayOf(KEEPER_A, TEAM_A, "goalkeeper"),
    stayOf(ANA, TEAM_A, "outfield"),
    stayOf(BIA, TEAM_A, "outfield"),
    stayOf(KEEPER_B, TEAM_B, "goalkeeper"),
    stayOf(CAIO, TEAM_B, "outfield"),
    stayOf(DUDA, TEAM_B, "outfield"),
  ],
  commands: COMMANDS,
  score: SCORE,
} as const
