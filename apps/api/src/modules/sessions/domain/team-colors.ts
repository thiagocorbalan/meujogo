import { VestAlreadyTakenError } from "./session-errors.js"

export interface TeamColor {
  readonly name: string
  readonly hex: string
}

export interface VestColor extends TeamColor {
  readonly isDefault: boolean
}

export interface ColoredTeam {
  readonly name: string
  readonly color: TeamColor
}

/** Names that look the same on the screen have the same comparable name. */
export type ComparableName = (name: string) => string

/** The provisional color of each team, in the order of the teams. */
export function teamColorsOf({
  vestSet,
  palette,
  teamCount,
  comparableName,
}: {
  readonly vestSet: readonly VestColor[]
  readonly palette: readonly TeamColor[]
  readonly teamCount: number
  readonly comparableName: ComparableName
}): TeamColor[] {
  const candidates = [
    ...vestSet.filter(({ isDefault }) => isDefault),
    ...vestSet.filter(({ isDefault }) => !isDefault),
    ...palette,
  ]
  const chosen: TeamColor[] = []
  for (const { name, hex } of candidates) {
    if (chosen.length === teamCount) break
    const color = { name, hex }
    if (!chosen.some((other) => looksLike(other, color, comparableName))) {
      chosen.push(color)
    }
  }
  return chosen
}

/** Of two teams alike, the first one is the owner of the color. */
export function requireDifferentColors(
  teams: readonly ColoredTeam[],
  comparableName: ComparableName
): void {
  teams.forEach(({ color }, index) => {
    const owner = teams
      .slice(0, index)
      .find((other) => looksLike(other.color, color, comparableName))
    if (owner) throw new VestAlreadyTakenError(owner.name)
  })
}

function looksLike(
  one: TeamColor,
  other: TeamColor,
  comparableName: ComparableName
): boolean {
  return (
    one.hex === other.hex ||
    comparableName(one.name) === comparableName(other.name)
  )
}
