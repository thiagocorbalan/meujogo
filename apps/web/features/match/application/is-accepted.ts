import { changeOf, type ServerState } from "./build-match-view"
import { commandOf, type LineupIntent } from "./command-of"
import { stateOf } from "./match-state"

/** Whether the engines would take the change now, for the screen to offer only what works. */
export function isAccepted({ match, squad }: Pick<ServerState, "match" | "squad">, intent: LineupIntent): boolean {
  const atMs = Date.parse(match.serverNow)
  const command = commandOf(intent, { match, atMs, clientEventId: "preview", squad })
  if (!command) return false
  const state = stateOf(match, undefined, squad?.fieldPlayersPerTeam)
  return changeOf(state, { command, givenAtMs: atMs }, match).accepted
}
