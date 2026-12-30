import type {
  RosterPlayer,
  RosterReader,
  RosterTeam,
} from "./ports/attendance-roster.js"
import type { SessionRef } from "./session-ref.js"
import { queueOf } from "./session-roster.js"

export interface TeamWithPlayers extends RosterTeam {
  readonly players: readonly RosterPlayer[]
}

export interface SessionTeams {
  readonly teams: readonly TeamWithPlayers[]
  readonly queue: readonly RosterPlayer[]
}

export class GetSessionTeams {
  constructor(private readonly rosters: RosterReader) {}

  async execute(ref: SessionRef): Promise<SessionTeams> {
    const { players, teams } = await this.rosters.read(ref)
    return {
      teams: teams.map((team) => ({
        ...team,
        players: players.filter(({ teamId }) => teamId === team.id),
      })),
      queue: queueOf(players),
    }
  }
}
