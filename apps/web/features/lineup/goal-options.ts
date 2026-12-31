import { goalkeeperSlots, type FieldTeams } from "@meujogo/engines"
import type { GoalkeeperSlot, PlayerIdentity, Session } from "@meujogo/shared"
import { displayName } from "../players/player-names"
import { goalKeyOf } from "../sessions/setup-draft"
import type { GoalOption } from "./goalkeeper-steps"
import { goalNameOf } from "./lineup-texts"
import type { TeamOfNight } from "./who-comes-in"

type GoalsOfMatch = {
  mode: Session["config"]["goalkeeperMode"]
  field: FieldTeams
  teams: readonly Pick<TeamOfNight, "id" | "name">[]
  keeperOf: (slot: GoalkeeperSlot) => Pick<PlayerIdentity, "id" | "name" | "nickname"> | undefined
}

/** The two goals of a match, the one of the Time A first. */
export function goalOptions({ mode, field, teams, keeperOf }: GoalsOfMatch): GoalOption[] {
  return goalkeeperSlots(mode, [field.teamAId, field.teamBId]).map((slot) => {
    const keeper = keeperOf(slot)
    const name = goalNameOf(slot, teams)
    return {
      key: goalKeyOf(slot),
      slot,
      name,
      label: name.charAt(0).toUpperCase() + name.slice(1),
      keeper: keeper && { id: keeper.id, name: displayName(keeper) },
    }
  })
}
