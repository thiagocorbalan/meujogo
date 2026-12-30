import {
  assignGoalkeepers,
  goalkeeperSlots,
  type AssignGoalkeepersInput,
  type AssignmentRefused,
  type FieldTeams,
  type GoalkeeperRefusal,
  type GoalkeeperRequest,
  type GoalkeeperSlot,
  type GoalkeepersAssigned,
} from "@meujogo/engines"
import {
  GoalkeepersLockedError,
  InvalidSetupError,
} from "../domain/session-errors.js"
import type { SessionConfig } from "../domain/session.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { Setup } from "./ports/setup-store.js"
import { sessionPlayersOf } from "./session-players.js"

type Rule = Pick<SessionConfig, "goalkeeperMode">
type Goal = Omit<AssignGoalkeepersInput, "requests">
type Refusal = Exclude<GoalkeeperRefusal, "locked">

const REFUSED_FIELDS: Readonly<
  Record<Refusal, "slot" | "playerId" | "replacementPlayerId">
> = {
  mode_has_no_goalkeeper: "slot",
  unknown_slot: "slot",
  slot_taken: "slot",
  player_repeated: "playerId",
  player_unavailable: "playerId",
  replacement_required: "replacementPlayerId",
  replacement_unavailable: "replacementPlayerId",
}

export function requireSetup(
  { firstMatch, goalkeepers }: Setup,
  roster: Roster,
  config: Rule
): void {
  requireTeamsOfSession(firstMatch, roster, "firstMatch.")
  const outcome = assignGoalkeepers({
    ...goalOf(roster, config, firstMatch),
    requests: goalkeepers,
  })
  if (!outcome.accepted) throw errorOf(outcome, goalkeepers, config)
}

/** The saved goalkeepers that still hold, and the goals without one. */
export function currentGoalkeepers(
  { firstMatch, goalkeepers }: Setup,
  roster: Roster,
  config: Rule
): Omit<GoalkeepersAssigned, "accepted"> {
  const goal = goalOf(roster, config, firstMatch)
  const none = { assignments: [], missing: slotsOf(roster, config) }
  return goalkeepers.reduce<Omit<GoalkeepersAssigned, "accepted">>(
    (current, request) => {
      const requests = [...current.assignments, request]
      const outcome = assignGoalkeepers({ ...goal, requests })
      return outcome.accepted ? outcome : current
    },
    none
  )
}

/** Whoever has a team is in the goal for a single match. */
export function withoutImprovised(
  goalkeepers: readonly GoalkeeperRequest[],
  { players }: Pick<Roster, "players">
): GoalkeeperRequest[] {
  const inTeams = new Set(
    players.filter(({ teamId }) => teamId !== null).map(({ id }) => id)
  )
  return goalkeepers.filter(({ playerId }) => !inTeams.has(playerId))
}

export function slotsOf(
  { teams }: Roster,
  { goalkeeperMode }: Rule
): GoalkeeperSlot[] {
  return goalkeeperSlots(
    goalkeeperMode,
    teams.map(({ id }) => id)
  )
}

export function areTeamsOfSession(
  { teamAId, teamBId }: FieldTeams,
  { teams }: Roster
): boolean {
  return [teamAId, teamBId].every((teamId) =>
    teams.some(({ id }) => id === teamId)
  )
}

function goalOf(roster: Roster, config: Rule, match: FieldTeams): Goal {
  return {
    mode: config.goalkeeperMode,
    teamIds: roster.teams.map(({ id }) => id),
    match,
    players: sessionPlayersOf(roster.players, config, match),
    firstMatchStarted: false,
  }
}

/** `path` is where the teams are in the request. */
export function requireTeamsOfSession(
  match: FieldTeams,
  { teams }: Pick<Roster, "teams">,
  path = ""
): void {
  for (const field of ["teamAId", "teamBId"] as const) {
    if (!teams.some(({ id }) => id === match[field])) {
      throw new InvalidSetupError(`${path}${field}`, "team_gone")
    }
  }
}

function errorOf(
  outcome: AssignmentRefused,
  requests: readonly GoalkeeperRequest[],
  { goalkeeperMode }: Rule
): GoalkeepersLockedError | InvalidSetupError {
  if (outcome.refusal === "locked") return new GoalkeepersLockedError()
  const { refusal, slot } = outcome
  const index = requests.findIndex((request) => isSameSlot(request.slot, slot))
  const isOldTeam =
    refusal === "unknown_slot" &&
    goalkeeperMode === "per_team" &&
    "teamId" in slot
  return new InvalidSetupError(
    `goalkeepers.${String(index)}.${REFUSED_FIELDS[refusal]}`,
    isOldTeam ? "team_gone" : refusal
  )
}

function isSameSlot(one: GoalkeeperSlot, other: GoalkeeperSlot): boolean {
  if ("side" in one) return "side" in other && one.side === other.side
  return "teamId" in other && one.teamId === other.teamId
}
