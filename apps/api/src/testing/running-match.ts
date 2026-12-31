import type { SessionConfig } from "../modules/sessions/domain/session.js"
import { NOON, TONIGHT, idOf, type SessionsNight } from "./sessions-night.js"

export const eventIdOf = (number: number) => idOf(900 + number)

/** The clock of the server, in seconds from the start of the match. */
export const at = (second: number) => new Date(NOON.getTime() + second * 1000)

/** The first match of the night, with a goalkeeper on each side. */
export class RunningMatch {
  private constructor(
    private readonly night: SessionsNight,
    readonly id: string,
    readonly teamIds: readonly string[],
    readonly keepers: readonly string[]
  ) {}

  static async start(
    night: SessionsNight,
    config: Partial<SessionConfig> = {},
    teamCount = 3
  ): Promise<RunningMatch> {
    const { teamIds, keepers } = night.drawTeams(config, teamCount)
    const firstMatch = {
      teamAId: String(teamIds[0]),
      teamBId: String(teamIds[1]),
    }
    night.store.tables.setups = [
      {
        ...{ groupId: "racha", sessionId: TONIGHT, firstMatch },
        goalkeepers: [
          { slot: { side: "a" }, playerId: String(keepers[0]) },
          { slot: { side: "b" }, playerId: String(keepers[1]) },
        ],
      },
    ]
    const { body } = await night.send("mila", "POST", "/matches", firstMatch)
    return new RunningMatch(night, String(body.id), teamIds, keepers)
  }

  /** Of the field, by the index of the team. */
  player(team: number, place = 0): string {
    const members = this.night.store.tables.members.filter(
      ({ teamId }) => teamId === this.teamIds[team]
    )
    return String(members[place]?.playerId)
  }

  score(
    playerId: string,
    clientEventId: string,
    { account = "mila", playedS = 60, ...change }: ScoredGoal = {}
  ) {
    return this.send(account, "POST", "/events", {
      ...{ type: "goal", clientEventId, playerId, playedS },
      ...{ isPenalty: false, seenPauses: [], ...change },
    })
  }

  /** For good, unless `change` says otherwise. */
  substitute(
    outPlayerId: string,
    inPlayerId: string | undefined,
    clientEventId: string,
    { account = "mila", playedS = 60, ...change }: Substituted = {}
  ) {
    return this.send(account, "POST", "/substitutions", {
      ...{ clientEventId, outPlayerId, inPlayerId, playedS, seenPauses: [] },
      ...{ reason: "none", type: "permanent", ...change },
    })
  }

  /** Of side `a`, unless `change` says otherwise. */
  changeGoalkeeper(
    inPlayerId: string,
    clientEventId: string,
    { account = "mila", playedS = 60, ...change }: ChangedGoalkeeper = {}
  ) {
    return this.night.send(account, "POST", "/goalkeeper-changes", {
      ...{ clientEventId, inPlayerId, slot: { side: "a" } },
      match: { id: this.id, playedS, seenPauses: [] },
      ...change,
    })
  }

  undo(clientEventId: string, account = "mila") {
    const path = `/events/last?clientEventId=${clientEventId}`
    return this.send(account, "DELETE", path)
  }

  /** Who is there now, by the team that they play for. */
  onField(team: number): string[] {
    return this.night.store.tables.participations
      .filter(({ teamId, leftAtS }) => {
        return teamId === this.teamIds[team] && leftAtS === null
      })
      .map(({ playerId }) => playerId)
  }

  finish() {
    return this.send("ana", "POST", "/finish")
  }

  read(account = "pedro") {
    return this.send(account, "GET", "")
  }

  send(
    account: string,
    method: string,
    path: string,
    body?: object,
    { matchId = this.id, ...where }: Where = {}
  ) {
    const url = `/matches/${matchId}${path}`
    return this.night.send(account, method, url, body, where)
  }
}

interface ScoredGoal {
  account?: string
  playedS?: number
  assistPlayerId?: string
}

interface Substituted {
  account?: string
  playedS?: number
  reason?: string
  type?: string
  seenPauses?: readonly string[]
}

interface ChangedGoalkeeper {
  account?: string
  playedS?: number
  slot?: object
  outPlayerId?: string
  replacementPlayerId?: string
  match?: object
}

export interface Where {
  matchId?: string
  slug?: string
  sessionId?: string
}
