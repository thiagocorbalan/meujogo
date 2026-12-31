import type { PlayerIdentity, Setup } from "@meujogo/shared"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"
import type { GoalsView, SetupView } from "../application/setup-view.js"

export function toSetupResponse(
  setup: SetupView,
  toPlayer: (player: RosterPlayer) => PlayerIdentity
): Setup {
  return {
    vestSet: [...setup.vestSet],
    ...toGoalsResponse(setup, toPlayer),
    firstMatch: setup.firstMatch,
  }
}

export function toGoalsResponse(
  setup: GoalsView,
  toPlayer: (player: RosterPlayer) => PlayerIdentity
): Pick<Setup, "goalkeepers" | "missingGoalkeepers" | "availableGoalkeepers"> {
  return {
    goalkeepers: setup.goalkeepers.map(({ player, replacement, ...goal }) => ({
      ...goal,
      player: toPlayer(player),
      replacement: replacement && toPlayer(replacement),
    })),
    missingGoalkeepers: setup.missingGoalkeepers.map(({ slot, fallbacks }) => ({
      slot,
      fallbacks: {
        guestIds: fallbacks.guests,
        fieldPlayerIds: fallbacks.fieldPlayers,
        replacementIds: fallbacks.replacements,
      },
    })),
    availableGoalkeepers: setup.availableGoalkeepers.map(toPlayer),
  }
}
