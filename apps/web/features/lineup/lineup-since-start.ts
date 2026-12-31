import type { Match } from "@meujogo/shared"

/** Everybody of the teams on the field since the start. */
export function lineupSinceStart({ a, b }: Match["teams"]): Pick<Match, "participations" | "people"> {
  const present = [a, b].flatMap(({ id, players }) => players.map((player) => ({ teamId: id, player })))
  return {
    participations: present.map(({ teamId, player: { id, role } }) => ({
      playerId: id,
      teamId,
      role,
      enteredAtS: 0,
      leftAtS: null,
    })),
    people: present.map(({ player }) => player),
  }
}
