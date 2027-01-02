import type { DayRanking, PlayerIdentity } from "@meujogo/shared"
import type { DayRankingView } from "../application/get-day-ranking.js"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"

export function toDayRanking(
  {
    scorers,
    assists,
    penalties,
    ownGoals,
    champions,
    titles,
  }: Omit<DayRankingView, "championPhotoKey">,
  toPlayer: (player: RosterPlayer) => PlayerIdentity
): Omit<DayRanking, "championPhotoUrl"> {
  const withPlayer = <Row extends { readonly player: RosterPlayer }>(
    row: Row
  ) => ({ ...row, player: toPlayer(row.player) })
  return {
    scorers: scorers.map(withPlayer),
    assists: assists.map(withPlayer),
    penalties: penalties.map(withPlayer),
    ownGoals: ownGoals.map(withPlayer),
    champions: champions.map(({ teamId, players }) => ({
      teamId,
      players: players.map(toPlayer),
    })),
    titles: titles.map(({ type, winners }) => ({
      type,
      winners: winners.map(withPlayer),
    })),
  }
}
