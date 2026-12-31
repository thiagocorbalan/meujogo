import {
  goalkeeperFallbacks,
  type FieldTeams,
  type GoalkeeperAssignment,
  type GoalkeeperFallbacks,
  type GoalkeeperSlot,
} from "@meujogo/engines"
import type { SessionConfig } from "../domain/session.js"
import type { VestColor } from "../domain/team-colors.js"
import type { Roster, RosterPlayer } from "./ports/attendance-roster.js"
import type { Setup } from "./ports/setup-store.js"
import { sessionPlayersOf } from "./session-players.js"
import { valueOf } from "./session-roster.js"
import {
  areTeamsOfSession,
  currentGoalkeepers,
  slotsOf,
} from "./setup-goalkeepers.js"

const NO_FALLBACKS: GoalkeeperFallbacks = {
  guests: [],
  fieldPlayers: [],
  replacements: [],
}

export interface ChosenGoalkeeper {
  readonly slot: GoalkeeperSlot
  readonly player: RosterPlayer
  readonly replacement: RosterPlayer | null
  readonly isImprovised: boolean
}

export interface MissingGoalkeeper {
  readonly slot: GoalkeeperSlot
  readonly fallbacks: GoalkeeperFallbacks
}

/** Who defends each goal in a match, and who can defend the ones without anybody. */
export interface GoalsView {
  readonly goalkeepers: readonly ChosenGoalkeeper[]
  readonly missingGoalkeepers: readonly MissingGoalkeeper[]
  readonly availableGoalkeepers: readonly RosterPlayer[]
}

export interface SetupView extends GoalsView {
  readonly vestSet: readonly VestColor[]
  readonly firstMatch: FieldTeams | null
}

/** What was saved, without what no longer holds. */
export function describeSetup({
  saved,
  roster,
  config,
  vestSet,
}: {
  readonly saved: Setup | null
  readonly roster: Roster
  readonly config: SessionConfig
  readonly vestSet: readonly VestColor[]
}): SetupView {
  // The teams may have been saved again between the two reads.
  const setup =
    saved && areTeamsOfSession(saved.firstMatch, roster) ? saved : null
  return {
    vestSet,
    ...describeGoals(setup, roster, config),
    firstMatch: setup?.firstMatch ?? null,
  }
}

/** Without a match, nobody knows yet who could stand in for a goalkeeper. */
export function describeGoals(
  setup: Setup | null,
  roster: Roster,
  config: Pick<SessionConfig, "goalkeeperMode">
): GoalsView {
  const match = setup?.firstMatch ?? null
  const { assignments, missing } = setup
    ? currentGoalkeepers(setup, roster, config)
    : { assignments: [], missing: slotsOf(roster, config) }
  const players = sessionPlayersOf(roster.players, config, match)
  return {
    goalkeepers: describeGoalkeepers(assignments, roster),
    missingGoalkeepers: missing.map((slot) => ({
      slot,
      fallbacks: match
        ? goalkeeperFallbacks({ slot, match, players, assignments })
        : NO_FALLBACKS,
    })),
    availableGoalkeepers: roster.players.filter(
      ({ id }, index) =>
        players[index]?.situation === "available_goalkeeper" &&
        !assignments.some(({ playerId }) => playerId === id)
    ),
  }
}

function describeGoalkeepers(
  assignments: readonly GoalkeeperAssignment[],
  { players }: Roster
): ChosenGoalkeeper[] {
  const byId = new Map(players.map((player) => [player.id, player]))
  return assignments.map(({ slot, playerId, replacementId, isImprovised }) => ({
    slot,
    player: valueOf(byId, playerId),
    replacement:
      replacementId === undefined ? null : valueOf(byId, replacementId),
    isImprovised,
  }))
}
