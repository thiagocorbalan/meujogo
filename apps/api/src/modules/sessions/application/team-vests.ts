import { comparableVestName } from "@meujogo/shared"
import { InvalidSetupError } from "../domain/session-errors.js"
import {
  requireDifferentColors,
  requireFreeColor,
  type ColoredTeam,
  type TeamColor,
} from "../domain/team-colors.js"
import type { RosterTeam } from "./ports/attendance-roster.js"
import type { TeamVest } from "./ports/setup-store.js"
import { labelOf, type TeamLabel } from "./team-labels.js"

export interface VestChange extends TeamColor {
  readonly teamId: string
}

/** The new label of each team that changes, when no two teams end up alike. */
export function changeTeamVests(
  teams: readonly RosterTeam[],
  changes: readonly VestChange[]
): TeamVest[] {
  changes.forEach(({ teamId }, index) => {
    if (!teams.some(({ id }) => id === teamId)) {
      throw new InvalidSetupError(`vests.${String(index)}.teamId`, "team_gone")
    }
  })
  const changed = changes.map((change) => ({
    teamId: change.teamId,
    ...labelOf(change),
  }))
  const kept = teams.filter(
    ({ id }) => !changes.some(({ teamId }) => teamId === id)
  )
  requireDifferentColors(
    [...kept, ...changed].map(coloredTeam),
    comparableVestName
  )
  return changed
}

/** Throws when it looks like a team that is already there. */
export function labelNewTeam(
  teams: readonly RosterTeam[],
  color: TeamColor
): TeamLabel {
  requireFreeColor(color, teams.map(coloredTeam), comparableVestName)
  return labelOf(color)
}

/** The team is the one that the queue formed with that color. */
export function isFormedAs(
  { matchesBeforeCreation, colorName, colorHex }: RosterTeam,
  { name, hex }: TeamColor
): boolean {
  return (
    matchesBeforeCreation !== null && colorName === name && colorHex === hex
  )
}

export function hasNewVest(
  teams: readonly RosterTeam[],
  vests: readonly TeamVest[]
): boolean {
  return vests.some(({ teamId, name, colorName, colorHex }) => {
    const team = teams.find(({ id }) => id === teamId)
    return (
      team?.name !== name ||
      team.colorName !== colorName ||
      team.colorHex !== colorHex
    )
  })
}

export function coloredTeam({
  name,
  colorName,
  colorHex,
}: Pick<RosterTeam, "name" | "colorName" | "colorHex">): ColoredTeam {
  return { name, color: { name: colorName, hex: colorHex } }
}
