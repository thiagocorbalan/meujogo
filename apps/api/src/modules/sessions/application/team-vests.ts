import { comparableVestName } from "@meujogo/shared"
import {
  InvalidSetupError,
  VestAlreadyTakenError,
} from "../domain/session-errors.js"
import type { TeamColor } from "../domain/team-colors.js"
import type { RosterTeam } from "./ports/attendance-roster.js"
import type { TeamVest } from "./ports/setup-store.js"
import { labelOf } from "./team-labels.js"

export const TEAM_GONE = "Esse time não é mais deste jogo."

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
      throw new InvalidSetupError(`vests.${String(index)}.teamId`, TEAM_GONE)
    }
  })
  const changed = changes.map((change) => ({
    teamId: change.teamId,
    ...labelOf(change),
  }))
  requireDifferentVests([...keptVests(teams, changes), ...changed])
  return changed
}

function keptVests(
  teams: readonly RosterTeam[],
  changes: readonly VestChange[]
): TeamVest[] {
  return teams
    .filter(({ id }) => !changes.some(({ teamId }) => teamId === id))
    .map(({ id, name, colorName, colorHex }) => ({
      teamId: id,
      name,
      colorName,
      colorHex,
    }))
}

function requireDifferentVests(vests: readonly TeamVest[]): void {
  vests.forEach((vest, index) => {
    const owner = vests.slice(0, index).find((other) => looksLike(other, vest))
    if (owner) throw new VestAlreadyTakenError(owner.name)
  })
}

function looksLike(one: TeamVest, other: TeamVest): boolean {
  return (
    one.colorHex === other.colorHex ||
    comparableVestName(one.colorName) === comparableVestName(other.colorName)
  )
}
