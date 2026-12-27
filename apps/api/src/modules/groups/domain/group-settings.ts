import { requireDefaultVests } from "../../../kernel/default-vests.js"

export interface GroupSettings {
  readonly fieldPlayersPerTeam: number
  readonly maxTeams: number
  readonly sessionDurationMin: number
  readonly matchDurationMin: number
  readonly changeoverEnabled: boolean
  readonly changeoverMin: number
  readonly goalkeeperMode: "fixed" | "per_team" | "none"
  readonly rotationMode: "two_in_a_row" | "winner_stays"
  readonly leftoverPolicy: "rotate_loser" | "substitution_only" | "distribute"
  readonly assistsEnabled: boolean
  readonly drawMode: "random" | "balanced"
  readonly eloKFactor: number
  readonly initialElo: number
  readonly requiresApproval: boolean
}

/** The initial ELO is fixed: each player's own moves with the games. */
export type EditableGroupSettings = Omit<GroupSettings, "initialElo">

interface DefaultVenueChoice {
  readonly defaultVenueId: string | null
}

export type GroupSettingsWithVenue = GroupSettings & DefaultVenueChoice

/** Only what changes. */
export type GroupSettingsUpdate = Partial<
  EditableGroupSettings & DefaultVenueChoice
>

export interface SettingsVenue {
  readonly id: string
  readonly isDefault: boolean
  readonly vestSet: readonly { readonly isDefault: boolean }[]
}

export const DEFAULT_GROUP_SETTINGS: GroupSettings = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  initialElo: 1200,
  requiresApproval: false,
}

export function requireVestPerTeam(
  { vestSet }: Pick<SettingsVenue, "vestSet">,
  maxTeams: number
): void {
  requireDefaultVests(vestSet, maxTeams, (defaultVests) => {
    const colors = defaultVests === 1 ? "1 cor" : `${defaultVests} cores`
    return {
      maxTeams: [
        `A quadra padrão tem ${colors} de colete. Para ${maxTeams} times, precisa de ${maxTeams}.`,
      ],
    }
  })
}
