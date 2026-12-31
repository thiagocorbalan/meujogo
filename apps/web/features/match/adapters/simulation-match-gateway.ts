import { applyMatchCommand, type MatchClock, type MatchCommand, type MatchState } from "@meujogo/engines"
import type { Match } from "@meujogo/shared"
import type { GatewayCommand, MatchCapabilities, MatchGateway, ReceivedMatch, SendResult } from "../application/match-gateway"
import { stateOf, withState } from "../application/match-state"

type SimulationMatchGatewayOptions = Pick<Match, "teams" | "durationMin"> & {
  assistsEnabled: boolean
  /** In milliseconds since the epoch. */
  now: () => number
  newId: () => string
  /** Marks when a match got here. */
  receive: (match: Match) => ReceivedMatch
}

export type SimulationMatchGateway = MatchGateway & {
  /** Without waiting, for the first drawing of the screen. */
  read: () => ReceivedMatch
}

const CAPABILITIES: MatchCapabilities = { corrections: false, session: false, outlivesScreen: false }

/** A match that starts when it is created, is played by one admin and exists only in the memory of this object. */
export function createSimulationMatchGateway(options: SimulationMatchGatewayOptions): SimulationMatchGateway {
  const { teams, durationMin, assistsEnabled, newId, receive } = options
  const now = neverBack(options.now)
  const startedAt = new Date(now()).toISOString()
  const started: Match = {
    id: newId(),
    number: 1,
    status: "in_progress",
    teams,
    startedAt,
    endedAt: null,
    endedBy: null,
    pauses: [],
    events: [],
    voidedEventIds: [],
    undoableEventId: null,
    score: { a: 0, b: 0 },
    durationMin,
    advancingTeamId: null,
    serverNow: startedAt,
    lastFinishedAt: null,
  }
  let state = stateOf(started, assistsEnabled)

  function read(): ReceivedMatch {
    const { endedAt } = state.clock
    const end = endedAt === null ? null : new Date(endedAt).toISOString()
    const match = receive({
      ...started,
      status: end === null ? "in_progress" : "finished",
      endedAt: end,
      lastFinishedAt: end,
      serverNow: new Date(now()).toISOString(),
    })
    return withState(match, state)
  }

  async function send(command: GatewayCommand): Promise<SendResult> {
    if (command.type === "finish") {
      state = finished(state, now())
    } else {
      if (isAboutNothing(state, command)) return rejected("not_found")
      const change = applyMatchCommand(state, command, now())
      if (!change.accepted) return rejected(change.refusal)
      state = change.state
    }
    return { status: "accepted", match: read() }
  }

  return { capabilities: CAPABILITIES, load: async () => read(), read, send }
}

function rejected(code: string): SendResult {
  return { status: "rejected", code, message: "" }
}

/** An undone event is still known, so that undoing it again is not refused. */
function isAboutNothing({ events }: MatchState, command: MatchCommand): boolean {
  if (command.type === "undo") return !events.some(({ clientEventId }) => clientEventId === command.targetId)
  if (command.type !== "assist") return false
  return !events.some(({ clientEventId, isVoided }) => clientEventId === command.goalEventId && !isVoided)
}

/** At any time, as an admin can. One that is already over stays as it ended. */
function finished(state: MatchState, now: number): MatchState {
  if (state.clock.endedAt !== null) return state
  return { ...state, clock: endedClock(state.clock, now), undoableEventId: null }
}

function endedClock(clock: MatchClock, endedAt: number): MatchClock {
  return {
    ...clock,
    endedAt,
    pauses: clock.pauses.map((pause) => (pause.resumedAt === null ? { ...pause, resumedAt: endedAt } : pause)),
  }
}

/** The clock of the device can be adjusted in the middle of the match. */
function neverBack(now: () => number): () => number {
  let last = -Infinity
  return () => (last = Math.max(last, now()))
}
