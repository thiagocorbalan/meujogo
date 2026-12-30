import { summarizeTeam, type TeamSummary } from "@meujogo/engines"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import { saveRefusalOf, type Lineup, type SaveRefusal } from "../domain/draw.js"
import type { DrawState } from "./draw-state-loader.js"
import { lineupRuleOf } from "./lineup-rule.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"
import { valueOf } from "./session-roster.js"
import type { TeamLabel } from "./team-labels.js"

export interface VisibleSummary extends Pick<
  TeamSummary,
  "averageElo" | "goalsPerMatch"
> {
  readonly attributes?: Pick<TeamSummary, "positions" | "skill" | "pace">
}

export interface PreviewedTeam extends TeamLabel {
  readonly players: readonly RosterPlayer[]
  readonly summary: VisibleSummary
}

export interface DrawPreview {
  readonly teams: readonly PreviewedTeam[]
  readonly queue: readonly RosterPlayer[]
  readonly repeated: boolean
  readonly saveRefusal: SaveRefusal | null
  readonly attendanceVersion: string
}

export function describeDraw(
  state: DrawState,
  {
    lineup,
    labels,
    repeated,
    role,
  }: {
    readonly lineup: Lineup
    readonly labels: readonly TeamLabel[]
    readonly repeated: boolean
    readonly role: GroupRole
  }
): DrawPreview {
  const { roster, rated, session, attendanceVersion } = state
  const byId = new Map(roster.players.map((player) => [player.id, player]))
  const toPlayers = (ids: readonly string[]) =>
    ids.map((id) => valueOf(byId, id))
  return {
    teams: labels.map((label, index) => {
      const ids = lineup.teams[index] ?? []
      const summary = summarizeTeam(ids.map((id) => valueOf(rated, id)))
      return {
        ...label,
        players: toPlayers(ids),
        summary: summaryFor(role, summary),
      }
    }),
    queue: toPlayers(lineup.queue),
    repeated,
    saveRefusal: saveRefusalOf(lineup, lineupRuleOf(state, session.config)),
    attendanceVersion,
  }
}

function summaryFor(
  role: GroupRole,
  { averageElo, goalsPerMatch, ...attributes }: TeamSummary
): VisibleSummary {
  const visible = { averageElo, goalsPerMatch }
  return hasMinimumRole(role, "admin") ? { ...visible, attributes } : visible
}
