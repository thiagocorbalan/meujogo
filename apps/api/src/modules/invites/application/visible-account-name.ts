import { fromFirstVisible } from "@meujogo/shared"
import { playerNameFromAccount } from "../../../kernel/player-name.js"

/** With the size that a player name takes; `null` when there is nothing to show. */
export function visibleAccountName(accountName: string): string | null {
  return playerNameFromAccount(fromFirstVisible(accountName))
}
