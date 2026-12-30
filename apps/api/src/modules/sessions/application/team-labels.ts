import { VEST_PALETTE } from "@meujogo/shared"
import { teamColorsOf } from "../domain/team-colors.js"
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
  return teamColorsOf(vestSet, VEST_PALETTE, teamCount).map(
    ({ name, hex }) => ({
      name: `Time ${name}`,
      colorName: name,
      colorHex: hex,
    })
  )
}
