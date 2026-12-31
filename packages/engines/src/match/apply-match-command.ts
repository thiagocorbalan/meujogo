import { completeAssist, type CompleteAssist } from "./assist.ts"
import {
  pauseAt,
  resumeAfter,
  type PauseRequest,
  type ResumeRequest,
} from "./change-clock.ts"
import {
  changeGoalkeeperInMatch,
  type ChangeGoalkeeperInMatch,
} from "./change-goalkeeper-in-match.ts"
import { withClock } from "./late-pause.ts"
import { accepted, refused } from "./match-change.ts"
import { recordEvent, type RecordEvent } from "./record-event.ts"
import { substitute, type Injure, type Substitute } from "./substitute.ts"
import type { ClockChange, MatchChange, MatchState } from "./types.ts"
import { undoEvent, type UndoEvent } from "./undo-event.ts"

export type ClockCommand =
  | ({ readonly type: "pause" } & PauseRequest)
  | ({ readonly type: "resume" } & ResumeRequest)

/** The ones that change who is on the field. */
export type LineupCommand = Substitute | Injure | ChangeGoalkeeperInMatch

export type MatchCommand =
  | RecordEvent
  | LineupCommand
  | ({ readonly type: "undo" } & UndoEvent)
  | ({ readonly type: "assist" } & CompleteAssist)
  | ClockCommand

/** The only one to say whether a command holds, and what it does to the match. */
export function applyMatchCommand(
  state: MatchState,
  command: MatchCommand,
  now: number
): MatchChange {
  switch (command.type) {
    case "goal":
    case "own_goal":
    case "missed_penalty":
      return recordEvent(state, command, now)
    case "substitution":
    case "injury":
      return substitute(state, command, now)
    case "goalkeeper_change":
      return changeGoalkeeperInMatch(state, command, now)
    case "undo":
      return undoEvent(state, command)
    case "assist":
      return completeAssist(state, command, now)
    case "pause":
      return changeClock(state, pauseAt(state.clock, command, now))
    case "resume":
      return changeClock(state, resumeAfter(state.clock, command, now))
  }
}

function changeClock(state: MatchState, change: ClockChange): MatchChange {
  if (!change.accepted) {
    return refused(
      change.refusal === "match_ended" ? "match_not_running" : change.refusal
    )
  }
  const { clock } = change
  return accepted(clock === state.clock ? state : withClock(state, clock))
}
