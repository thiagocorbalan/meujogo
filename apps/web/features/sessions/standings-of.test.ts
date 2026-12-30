import type { SessionMatch, SessionTeam } from "@meujogo/shared"
import { expect, test } from "vitest"
import { standingsOf } from "./standings-of"

const idOf = (number: number) => `9a9a9a9a-0000-4000-8000-${String(number).padStart(12, "0")}`

const [yellow, red, black] = [1, 2, 3].map((position): SessionTeam => ({
  id: idOf(position),
  name: `Time ${String(position)}`,
  colorName: String(position),
  colorHex: "#000000",
  position,
  players: [],
})) as [SessionTeam, SessionTeam, SessionTeam]

let played = 0
const matchOf = (a: SessionTeam, b: SessionTeam, score: SessionMatch["score"], status: SessionMatch["status"] = "finished") => ({
  id: idOf((played += 1) + 10),
  number: played,
  status,
  teamAId: a.id,
  teamBId: b.id,
  advancingTeamId: null,
  score,
})

test("CALC-04: ranks the teams by the matches that are over", () => {
  const standings = standingsOf({
    teams: [yellow, red, black],
    matches: [
      matchOf(yellow, red, { a: 1, b: 1 }),
      matchOf(yellow, black, { a: 0, b: 1 }),
      matchOf(black, red, { a: 1, b: 2 }),
      matchOf(red, yellow, { a: 0, b: 9 }, "in_progress"),
    ],
  })

  expect(standings.map(({ team, standing }) => [team.id, standing.position, standing.points, standing.goalDifference])).toEqual([
    [red.id, 1, 4, 1],
    [black.id, 2, 3, 0],
    [yellow.id, 3, 1, -1],
  ])
})
