import { areSizesClose } from "./team-sizes.ts"

/**
 * The previous team of each drawn player, or undefined when the drawn players
 * cannot repeat those teams: someone else played, or a team had another size.
 */
export function previousDivision(
  drawn: readonly { readonly id: string }[],
  teamCount: number,
  previousTeams: readonly (readonly string[])[]
): number[] | undefined {
  const filledTeams = previousTeams.filter((team) => team.length > 0)
  if (
    filledTeams.length !== teamCount ||
    filledTeams.flat().length !== drawn.length ||
    !areSizesClose(filledTeams.map((team) => team.length))
  ) {
    return undefined
  }
  const teamById = new Map(
    filledTeams.flatMap((team, index) => team.map((id) => [id, index] as const))
  )
  const teamOf: number[] = []
  for (const { id } of drawn) {
    const team = teamById.get(id)
    if (team === undefined) return undefined
    teamOf.push(team)
  }
  return teamOf
}
