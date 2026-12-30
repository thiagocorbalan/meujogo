export interface TeamColor {
  readonly name: string
  readonly hex: string
}

export interface VestColor extends TeamColor {
  readonly isDefault: boolean
}

/** The provisional color of each team, in the order of the teams. */
export function teamColorsOf(
  vestSet: readonly VestColor[],
  palette: readonly TeamColor[],
  teamCount: number
): TeamColor[] {
  const candidates = [
    ...vestSet.filter(({ isDefault }) => isDefault),
    ...vestSet.filter(({ isDefault }) => !isDefault),
    ...palette,
  ]
  const chosen: TeamColor[] = []
  for (const { name, hex } of candidates) {
    if (chosen.length === teamCount) break
    if (!chosen.some((color) => looksLike(color, { name, hex }))) {
      chosen.push({ name, hex })
    }
  }
  return chosen
}

function looksLike(one: TeamColor, other: TeamColor): boolean {
  return (
    one.hex === other.hex || one.name.toLowerCase() === other.name.toLowerCase()
  )
}
