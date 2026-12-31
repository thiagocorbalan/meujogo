import { useEffect, useRef, useState } from "react"
import { act, fireEvent, screen } from "@testing-library/react"
import { useQuery } from "@tanstack/react-query"
import { vi } from "vitest"
import type { AttendancePlayer, NextMatch, Session, SessionTeam } from "@meujogo/shared"
import { SESSION } from "../group-shell/testing"
import { renderInGroup, SLUG, stubApi } from "../players/test-support"
import { attendanceQuery } from "../sessions/attendance-queries"
import type { Pair } from "../sessions/next-match-view"
import { isSavingSession, sessionQuery } from "../sessions/session-queries"
import {
  attendanceOf,
  attendancePlayerOf,
  goalsOf,
  nextMatchOf,
  playedMatchOf,
  sessionOf,
  SESSIONS_PATH,
  sessionTeamsOf,
} from "../sessions/test-support"
import { NextLineup } from "./next-lineup"

const personOf = (name: string, fields: Partial<AttendancePlayer> = {}) =>
  attendancePlayerOf({ name, status: "confirmed", ...fields })
const teamIds = sessionTeamsOf([], [], []).map(({ id }) => id) as [string, string, string]
const [yellowId, redId, blackId] = teamIds

/** The red and the black are about to play. */
export const PEOPLE = {
  ANA: personOf("Ana", { teamId: yellowId }),
  CAIO: personOf("Caio", { teamId: redId }),
  BIA: personOf("Bia", { teamId: redId }),
  DUDA: personOf("Duda", { teamId: blackId }),
  GIL: personOf("Gil", { status: "queued", queuePosition: 1 }),
  IVO: personOf("Ivo", { status: null }),
  KIM: personOf("Kim", { position: "goalkeeper" }),
  REY: personOf("Rey", { position: "goalkeeper" }),
}
const { ANA, CAIO, BIA, DUDA } = PEOPLE

export const TEAMS = sessionTeamsOf([ANA], [CAIO, BIA], [DUDA]) as [SessionTeam, SessionTeam, SessionTeam]
export const PAIR: Pair = { teamAId: redId, teamBId: blackId }
const base = sessionOf({ status: "in_progress", teams: TEAMS, matches: [playedMatchOf()] })
const PATH = `${SESSIONS_PATH}/${base.id}`

export const ROUTES = {
  session: `GET ${PATH}`,
  attendance: `GET ${PATH}/attendance`,
  next: `GET ${PATH}/next-match`,
  substitutions: `POST ${PATH}/substitutions`,
  goalkeeperChanges: `POST ${PATH}/goalkeeper-changes`,
} as const

export const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
export const button = (name: string | RegExp) => screen.getByRole("button", { name })

/** Once what is on the screen takes the taps. */
export async function tap(name: string | RegExp) {
  await pass(500)
  fireEvent.click(button(name))
  await pass(50)
}

type Opening = {
  mode?: Session["config"]["goalkeeperMode"]
  pair?: Pair | null
  goals?: NonNullable<NextMatch["goals"]>
}

/** What the screen of the next match has of it. */
export async function openNextLineup({ mode = "fixed", pair = PAIR, goals = goalsOf() }: Opening = {}) {
  const session: Session = { ...base, config: { ...base.config, goalkeeperMode: mode } }
  const api = stubApi({
    [ROUTES.session]: () => Response.json(session),
    [ROUTES.attendance]: () => Response.json(attendanceOf({ players: Object.values(PEOPLE) })),
    [ROUTES.next]: () => Response.json(nextMatchOf({ goals })),
  })
  const endWrite = vi.fn()
  const follow = vi.fn(() => endWrite)
  const begin = () => !isSavingSession(queryClient, SLUG)

  let showPair: (pair: Pair) => void = () => {}

  function Lineup() {
    const unsavedChangeRef = useRef<string | null>(null)
    const [shownPair, setShownPair] = useState(pair)
    useEffect(() => {
      showPair = setShownPair
    }, [])
    const { data } = useQuery(sessionQuery(SLUG, session.id))
    if (!data) return null
    return (
      <NextLineup
        {...{ session: data, pair: data.config.goalkeeperMode === "none" ? null : shownPair, begin, follow }}
        slug={SLUG}
        accountId={SESSION.user.id}
        isBusy={false}
        unsavedChangeRef={unsavedChangeRef}
      />
    )
  }

  const queryClient = renderInGroup(<Lineup />, "moderator")
  await pass(50)
  /** Other teams are about to play. */
  const changePair = async (other: Pair) => {
    act(() => showPair(other))
    await pass(50)
  }
  return { ...api, queryClient, session, follow, endWrite, changePair }
}

type Opened = Awaited<ReturnType<typeof openNextLineup>>

/** Another device changed the game, and the screen read it. */
export async function changeSession({ handlers, queryClient, session }: Opened, fields: Partial<Session>) {
  handlers[ROUTES.session] = () => Response.json({ ...session, ...fields })
  await act(() => queryClient.invalidateQueries({ queryKey: sessionQuery(SLUG, session.id).queryKey }))
  await pass(50)
}

/** Leaves in the cache what a screen before this one read. */
export async function readBefore({ queryClient, session }: Opened) {
  await act(() => queryClient.fetchQuery(attendanceQuery(SLUG, session.id)))
}

/** The API saves the change, and gives the teams like this from then on. */
export function saveAs(
  api: { handlers: Record<string, unknown> },
  route: string,
  session: Session,
  answer: () => Response | Promise<Response> = () => Response.json(session)
) {
  api.handlers[route] = () => {
    api.handlers[ROUTES.session] = () => Response.json(session)
    return answer()
  }
}
