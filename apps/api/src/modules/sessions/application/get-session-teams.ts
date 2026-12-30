import type { RosterPlayer, RosterReader } from "./ports/attendance-roster.js"
import type { SessionRef } from "./session-ref.js"
import {
  queueOf,
  teamsWithPlayers,
  type TeamWithPlayers,
} from "./session-roster.js"

export interface SessionTeams {
  readonly teams: readonly TeamWithPlayers[]
  readonly queue: readonly RosterPlayer[]
}

export class GetSessionTeams {
  constructor(private readonly rosters: RosterReader) {}

  async execute(ref: SessionRef): Promise<SessionTeams> {
    const roster = await this.rosters.read(ref)
    return {
      teams: teamsWithPlayers(roster),
      queue: queueOf(roster.players),
    }
  }
}
