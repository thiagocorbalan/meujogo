import { stayOnClock, withExitsOnClock, type MatchStay } from "@meujogo/engines"
import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"
import { serverTimeAt, type DeviceMoment } from "../../../lib/server-clock"
import type { ReceivedMatch } from "./match-gateway"
import { stateOf } from "./match-state"

type Field = Pick<Match, "teams">

export function teamsOf({ teams }: Field): [MatchTeam, MatchTeam] {
  return [teams.a, teams.b]
}

/** Who cannot leave the game without a change. After a draw they are still there only while the match can go on. */
export function playingIdsOf({ status, canReopen, teams }: Pick<Match, "status" | "canReopen" | "teams">): string[] {
  const isOver = status === "finished" || (status === "awaiting_tiebreak" && !canReopen)
  return isOver ? [] : teamsOf({ teams }).flatMap(({ players }) => players.map(({ id }) => id))
}

type StayOf = (playerId: string) => MatchStay | undefined

/**
 * The match with who could have done what happened in that second or, when nobody knows it, with everybody who played.
 * A pause that arrived late takes played time back, so it depends on the clock as it is at that moment of the device.
 */
export function matchAt(match: ReceivedMatch, minuteS: MatchEvent["minuteS"], moment: DeviceMoment): ReceivedMatch {
  const { stays, clock } = stateOf(match)
  return withWhoPlayed(match, (id) => stayOnClock({ stays, clock }, id, minuteS, serverTimeAt(match, moment)))
}

/** The same for something that is not recorded yet, which who left during such a pause cannot have done. */
export function matchAtNew(match: ReceivedMatch, minuteS: MatchEvent["minuteS"], moment: DeviceMoment): ReceivedMatch {
  const now = serverTimeAt(match, moment)
  const field = withExitsOnClock(stateOf(match), now)
  return withWhoPlayed(match, (id) => stayOnClock(field, id, minuteS, now))
}

function withWhoPlayed(match: ReceivedMatch, stayOf: StayOf): ReceivedMatch {
  const { a, b } = match.teams
  const withPlayers = (team: MatchTeam): MatchTeam => {
    const players = match.people.flatMap((player) => {
      const stay = stayOf(player.id)
      return stay?.teamId === team.id ? [{ ...player, role: stay.role }] : []
    })
    return {
      ...team,
      players: [...players.filter(({ role }) => role === "goalkeeper"), ...players.filter(({ role }) => role === "outfield")],
    }
  }
  return { ...match, teams: { a: withPlayers(a), b: withPlayers(b) } }
}

export function teamOfPlayer(field: Field, playerId: string): MatchTeam | undefined {
  return teamsOf(field).find(({ players }) => players.some(({ id }) => id === playerId))
}

/** Who can have given the pass of a goal: the teammates of who scored. */
export function assistantsOf(field: Field, { teamId, playerId }: Pick<MatchEvent, "teamId" | "playerId">): MatchTeam["players"] {
  const team = teamsOf(field).find(({ id }) => id === teamId)
  return team?.players.filter(({ id }) => id !== playerId) ?? []
}

/** Without one, a save counts for nobody. */
export function hasGoalkeeperAgainst(field: Field, kickerId: string): boolean {
  const team = teamOfPlayer(field, kickerId)
  const other = teamsOf(field).find((one) => one !== team)
  return other?.players.some(({ role }) => role === "goalkeeper") ?? false
}
