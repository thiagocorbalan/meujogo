import {
  assignGoalkeepers,
  goalkeeperSlots,
  type AssignGoalkeepersInput,
  type FieldTeams,
  type GoalkeeperRefusal,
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
import { TEAM_GONE } from "./team-vests.js"

type Rule = Pick<SessionConfig, "goalkeeperMode">
type Goal = Omit<AssignGoalkeepersInput, "requests">
type Refusal = Exclude<GoalkeeperRefusal, "locked">

const REFUSED_FIELDS: Readonly<
  Record<Refusal, readonly [field: string, text: string]>
> = {
  mode_has_no_goalkeeper: ["slot", "Este jogo não tem goleiro fixo."],
  unknown_slot: ["slot", "Este gol não é deste jogo."],
  slot_taken: ["slot", "Este gol já tem goleiro."],
  player_repeated: ["playerId", "Este jogador está repetido."],
  player_unavailable: [
    "playerId",
    "Este jogador não pode ir para o gol agora.",
  ],
  replacement_required: [
    "replacementPlayerId",
    "Escolha quem entra na linha no lugar dele.",
  ],
  replacement_unavailable: [
    "replacementPlayerId",
    "Este jogador não pode entrar na linha agora.",
  ],
}

export function requireSetup(
  { firstMatch, goalkeepers }: Setup,
  roster: Roster,
  config: Rule
): void {
  requireTeamsOfSession(firstMatch, roster)
  const outcome = assignGoalkeepers({
    ...goalOf(roster, config, firstMatch),
    requests: goalkeepers,
  })
  if (outcome.accepted) return
  if (outcome.refusal === "locked") throw new GoalkeepersLockedError()
  const { refusal, slot } = outcome
  const index = goalkeepers.findIndex((request) => request.slot === slot)
  const isOldTeam =
    refusal === "unknown_slot" &&
    config.goalkeeperMode === "per_team" &&
    "teamId" in slot
  const [field, text] = REFUSED_FIELDS[refusal]
  throw new InvalidSetupError(
    `goalkeepers.${String(index)}.${field}`,
    isOldTeam ? TEAM_GONE : text
  )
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

function requireTeamsOfSession(
  match: FieldTeams,
  { teams }: Pick<Roster, "teams">
): void {
  for (const field of ["teamAId", "teamBId"] as const) {
    if (!teams.some(({ id }) => id === match[field])) {
      throw new InvalidSetupError(`firstMatch.${field}`, TEAM_GONE)
    }
  }
}
