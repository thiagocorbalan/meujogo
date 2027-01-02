import type { DayRanking, Session, SessionResult } from "@meujogo/shared"
import { displayName } from "../players/player-names"
import { championsText, listText } from "./closing-texts"
import { counted } from "./day-ranking-texts"
import { shortDay, weekday } from "./game-clock"
import { championsOf, standingsRows } from "./standings-rows"

type Result = {
  session: Pick<Session, "startsAt" | "teams">
  result: SessionResult
  ranking: Pick<DayRanking, "scorers">
  url: string
}

/** What is sent to the group. Of the players, only the names of the top scorers. */
export function resultText({ session: { startsAt, teams }, result, ranking, url }: Result): string {
  const standings = standingsRows(teams, result.standings, result.champions).map(
    ({ position, name, points }) => `${String(position)}º ${name} · ${counted(points, "ponto")}`
  )
  return [
    [`Sessão de ${weekday(startsAt)}, ${shortDay(startsAt)}`, championsText(championsOf(teams, result))],
    ["Classificação", ...standings],
    topScorersLines(ranking),
    [url],
  ]
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.join("\n"))
    .join("\n\n")
}

function topScorersLines({ scorers }: Result["ranking"]): string[] {
  const top = scorers.filter(({ position }) => position === 1)
  const [first] = top
  if (!first) return []
  const title = top.length === 1 ? "Artilheiro" : "Artilheiros"
  return [`${title}: ${listText(top.map(({ player }) => displayName(player)))} · ${counted(first.goals, "gol")}`]
}
