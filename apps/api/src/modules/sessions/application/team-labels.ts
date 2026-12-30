import { VEST_PALETTE, comparableVestName } from "@meujogo/shared"
import { teamColorsOf, type TeamColor } from "../domain/team-colors.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"

export interface TeamLabel {
  readonly name: string
  readonly colorName: string
  readonly colorHex: string
}

export async function readTeamLabels(
  vests: VestSetReader,
  ref: SessionRef,
  teamCount: number
): Promise<TeamLabel[]> {
  const vestSet = await vests.readVestSet(ref)
  return teamColorsOf({
    vestSet,
    palette: VEST_PALETTE,
    teamCount,
    comparableName: comparableVestName,
  }).map(labelOf)
}

/** The name of a team follows its color. */
export function labelOf({ name, hex }: TeamColor): TeamLabel {
  return { name: `Time ${name}`, colorName: name, colorHex: hex }
}
