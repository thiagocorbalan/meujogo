import { act, screen, waitFor } from "@testing-library/react"
import { expect } from "vitest"
import type { GroupRole, Match, MatchEvent, NextMatch, Session } from "@meujogo/shared"
import { renderInGroup, SLUG, stubApi } from "../../players/test-support"
import { matchOf, nextMatchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf } from "../../sessions/test-support"
import { MatchScreen } from "./match-screen"

const MATCH = matchOf()
const [KEEPER, ANA] = MATCH.teams.a.players as [Player, Player]
const [CAIO] = MATCH.teams.b.players as [Player]
export type Player = Match["teams"]["a"]["players"][number]
export const PLAYERS = { KEEPER, ANA, CAIO }

const base = sessionOf()
const { a, b } = MATCH.teams
/** With the 4th match, of `matchOf`, and with assists. */
export const SESSION: Session = {
  ...base,
  status: "in_progress",
  config: { ...base.config, assistsEnabled: true },
  teams: sessionTeamsOf([], [], []),
  matches: [
    { id: MATCH.id, number: 4, status: "in_progress", teamAId: a.id, teamBId: b.id, advancingTeamId: null, score: MATCH.score },
  ],
}
export const WITHOUT_ASSISTS = { session: { ...SESSION, config: { ...SESSION.config, assistsEnabled: false } } }
export const PLACE = { slug: SLUG, sessionId: SESSION.id, matchId: MATCH.id }
const PATH = `${SESSIONS_PATH}/${SESSION.id}/matches/${MATCH.id}`
export const ROUTES = {
  match: `GET ${PATH}`,
  session: `GET ${SESSIONS_PATH}/${SESSION.id}`,
  next: `GET ${SESSIONS_PATH}/${SESSION.id}/next-match`,
  events: `POST ${PATH}/events`,
  undo: `DELETE ${PATH}/events/last`,
  late: `POST ${PATH}/events/late`,
  substitutions: `POST ${PATH}/substitutions`,
  goalkeeperChanges: `POST ${SESSIONS_PATH}/${SESSION.id}/goalkeeper-changes`,
  attendance: `GET ${SESSIONS_PATH}/${SESSION.id}/attendance`,
  correct: (id: string) => `PATCH ${PATH}/events/${id}`,
  delete: (id: string) => `DELETE ${PATH}/events/${id}`,
}

export const idOf = (number: number) => `99999999-9999-4999-8999-${String(number).padStart(12, "0")}`

export function goalOf(number: number, player: Player, fields: Partial<Extract<MatchEvent, { type: "goal" }>> = {}): MatchEvent {
  return {
    type: "goal",
    id: idOf(number),
    minuteS: 30,
    teamId: player === CAIO ? b.id : a.id,
    playerId: player.id,
    recordedByMe: true,
    isPenalty: false,
    relatedPlayerId: null,
    ...fields,
  }
}

let answered = 0

/** The match with these events, always the same one and newer than the ones before it. */
export function matchWith(events: MatchEvent[], fields: Partial<Match> = {}): Match {
  answered += 1
  const goalsOf = (teamId: string) =>
    events.filter((event) => (event.type === "goal" ? event.teamId === teamId : event.type === "own_goal" && event.teamId !== teamId)).length
  return {
    ...MATCH,
    events,
    score: { a: goalsOf(a.id), b: goalsOf(b.id) },
    serverNow: new Date(Date.parse(MATCH.serverNow) + answered).toISOString(),
    ...fields,
  }
}

/** What comes after the match, as the API tells it. */
export const nextWith = (fields: Partial<NextMatch> = {}) => nextMatchOf({ lastMatchId: MATCH.id, ...fields })

export const ENDED = { status: "finished", endedAt: "2026-11-10T23:02:59.000Z" } as const

/** Opens the match, and lets the test change what the API has. */
export async function openMatch(...opening: Parameters<typeof startMatch>) {
  const opened = startMatch(...opening)
  await screen.findByRole("heading", { name: /de 6$/ })
  return opened
}

/** Without waiting for it, for a test that moves every timer by itself. */
export function startMatch(match: Match, { role = "admin", session = SESSION }: { role?: GroupRole; session?: Session } = {}) {
  const has = { match, session, next: nextWith() }
  const api = stubApi({
    [ROUTES.match]: () => Response.json(has.match),
    [ROUTES.session]: () => Response.json(has.session),
    [ROUTES.next]: () => Response.json(has.next),
  })
  const queryClient = renderInGroup(<MatchScreen />, role)
  return { ...api, has, queryClient }
}

export type OpenedMatch = ReturnType<typeof startMatch>

/** What another device did gets here. */
export async function changeElsewhere({ has, queryClient }: OpenedMatch, match: Match) {
  has.match = match
  await act(() => queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "sessions"] }))
}

/** Nothing is being read any more, not even what is tried a second time. */
export const idle = ({ queryClient }: OpenedMatch) => waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 3000 })
/** For a handler, without a connection. */
export const lost = () => Promise.reject(new TypeError("Failed to fetch"))

export const button = (name: string | RegExp) => screen.getByRole("button", { name })
export const scoreIs = (home: number, away: number) =>
  expect(screen.getByLabelText(`Time Amarelo ${String(home)}, Time Vermelho ${String(away)}`)).toBeDefined()
