import { act, fireEvent, screen } from "@testing-library/react"
import { vi, type Mock } from "vitest"
import type { AttendancePlayer, GroupRole, Match, Session } from "@meujogo/shared"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { attendanceOf, attendancePlayerOf } from "../../sessions/test-support"
import { button, matchWith, openMatch, PLACE, PLAYERS, ROUTES, SESSION, type Player } from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const [yellow, red, black] = SESSION.teams as [Team, Team, Team]
type Team = Session["teams"][number]

const playing = (player: Player, teamId: string | null): AttendancePlayer => ({
  ...player,
  status: "confirmed",
  queuePosition: null,
  teamId,
  isActive: true,
})

/** One in each place that somebody can come in from, and two free goalkeepers. */
export const OUTSIDE = {
  GIL: attendancePlayerOf({ name: "Gil", status: "queued", queuePosition: 1 }),
  EVA: attendancePlayerOf({ name: "Eva", status: "confirmed", teamId: black.id }),
  IVO: attendancePlayerOf({ name: "Ivo" }),
  KIM: attendancePlayerOf({ name: "Kim", status: "confirmed", position: "goalkeeper" }),
  REY: attendancePlayerOf({ name: "Rey", status: "confirmed", position: "goalkeeper" }),
}
const LEO = attendancePlayerOf({ name: "Léo", status: "injured" })

const PEOPLE = [playing(KEEPER, null), playing(ANA, yellow.id), playing(CAIO, red.id), ...Object.values(OUTSIDE), LEO]

type Opening = {
  mode?: Session["config"]["goalkeeperMode"]
  fieldPlayersPerTeam?: number
  role?: GroupRole
  match?: Partial<Match>
}

/** The match, with Rey waiting to defend the Time Preto. */
export async function openLineup({ mode = "per_team", fieldPlayersPerTeam = 5, role = "moderator", match = {} }: Opening = {}) {
  const session = { ...SESSION, config: { ...SESSION.config, goalkeeperMode: mode, fieldPlayersPerTeam } }
  const api = await openMatch(matchWith([], { reservedGoalkeeperIds: [OUTSIDE.REY.id], ...match }), { role, session })
  api.handlers[ROUTES.attendance] = () => Response.json(attendanceOf({ players: PEOPLE }))
  const unanswered = () => new Promise<Response>(() => {})
  api.handlers[ROUTES.substitutions] = unanswered
  api.handlers[ROUTES.goalkeeperChanges] = unanswered
  return api
}

/** The list that came with the match. */
export async function readList({ queryClient }: Awaited<ReturnType<typeof openLineup>>) {
  await act(() => queryClient.refetchQueries({ queryKey: attendanceQuery(PLACE.slug, PLACE.sessionId).queryKey }))
}

/** After the list, no answer at all. */
export async function loseConnection(api: Awaited<ReturnType<typeof openLineup>>, getSession: Mock) {
  const { handlers } = api
  await readList(api)
  const lost = () => Promise.reject(new TypeError("Failed to fetch"))
  getSession.mockImplementation(lost)
  for (const route of Object.keys(handlers)) handlers[route] = lost
}

/** What just showed up starts to take the taps. */
export const settle = () => vi.advanceTimersByTime(500)

export async function openMenu() {
  fireEvent.click(button("Mais opções"))
  await screen.findByRole("menuitem", { name: "Ver a sessão" })
}

export async function choose(action: "Substituir jogador" | "Trocar goleiro") {
  await openMenu()
  fireEvent.click(screen.getByRole("menuitem", { name: action }))
  await screen.findByRole("heading", { name: action === "Trocar goleiro" ? "Quem vai para o gol?" : "Quem sai?" })
  settle()
}

export function tap(name: string | RegExp) {
  fireEvent.click(button(name))
  settle()
}
