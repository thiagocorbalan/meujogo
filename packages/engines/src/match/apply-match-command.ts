import { completeAssist, type CompleteAssist } from "./assist.ts"
import {
  pauseAt,
  resumeAfter,
  type PauseRequest,
  type ResumeRequest,
} from "./change-clock.ts"
import { accepted, refused } from "./match-change.ts"
import { recordEvent, type RecordEvent } from "./record-event.ts"
import type { ClockChange, MatchChange, MatchState } from "./types.ts"
import { undoEvent, type UndoEvent } from "./undo-event.ts"

export type ClockCommand =
  | ({ readonly type: "pause" } & PauseRequest)
  | ({ readonly type: "resume" } & ResumeRequest)

export type MatchCommand =
  | RecordEvent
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
    case "undo":
      return undoEvent(state, command)
    case "assist":
      return completeAssist(state, command, now)
    case "pause":
      return withClock(state, pauseAt(state.clock, command, now))
    case "resume":
      return withClock(state, resumeAfter(state.clock, command, now))
  }
}

function withClock(state: MatchState, change: ClockChange): MatchChange {
  if (!change.accepted) {
    return refused(
      change.refusal === "match_ended" ? "match_not_running" : change.refusal
    )
  }
  const { clock } = change
  return accepted(clock === state.clock ? state : { ...state, clock })
}
