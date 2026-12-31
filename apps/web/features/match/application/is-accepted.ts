import { changeOf, type ServerState } from "./build-match-view"
import { commandOf, type LineupIntent } from "./command-of"
import { stateOf } from "./match-state"

/** Whether the engines would take the change now, for the screen to offer only what works. */
export function isAccepted({ match, squad }: Pick<ServerState, "match" | "squad">, intent: LineupIntent): boolean {
  const command = commandOf(intent, { match, momentMs: match.receivedAtMs, clientEventId: "preview", squad })
  if (!command) return false
  const state = stateOf(match, undefined, squad?.fieldPlayersPerTeam)
  return changeOf(state, { command, givenAtMs: Date.parse(match.serverNow) }, match).accepted
}
