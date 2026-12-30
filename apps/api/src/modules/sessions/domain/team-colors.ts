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
  const chosen: TeamColor[] = []
  for (const { name, hex } of candidatesOf(vestSet, palette)) {
    if (chosen.length === teamCount) break
    const color = { name, hex }
    if (!chosen.some((other) => looksLike(other, color, comparableName))) {
      chosen.push(color)
    }
  }
  return chosen
}

/** What `teamColorsOf` would give to one more team, without repeating the ones in use. */
export function nextFreeColor({
  vestSet,
  palette,
  teams,
  comparableName,
}: {
  readonly vestSet: readonly VestColor[]
  readonly palette: readonly TeamColor[]
  readonly teams: readonly ColoredTeam[]
  readonly comparableName: ComparableName
}): TeamColor | null {
  const color = candidatesOf(vestSet, palette).find(
    (candidate) => !ownerOf(candidate, teams, comparableName)
  )
  return color ? { name: color.name, hex: color.hex } : null
}

export function requireFreeColor(
  color: TeamColor,
  teams: readonly ColoredTeam[],
  comparableName: ComparableName
): void {
  const owner = ownerOf(color, teams, comparableName)
  if (owner) throw new VestAlreadyTakenError(owner.name)
}

/** Of two teams alike, the first one is the owner of the color. */
export function requireDifferentColors(
  teams: readonly ColoredTeam[],
  comparableName: ComparableName
): void {
  teams.forEach(({ color }, index) => {
    requireFreeColor(color, teams.slice(0, index), comparableName)
  })
}

function candidatesOf(
  vestSet: readonly VestColor[],
  palette: readonly TeamColor[]
): TeamColor[] {
  return [
    ...vestSet.filter(({ isDefault }) => isDefault),
    ...vestSet.filter(({ isDefault }) => !isDefault),
    ...palette,
  ]
}

function ownerOf(
  color: TeamColor,
  teams: readonly ColoredTeam[],
  comparableName: ComparableName
): ColoredTeam | undefined {
  return teams.find((team) => looksLike(team.color, color, comparableName))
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
