import type { ClosingPreview, GroupRole, Session, SessionResult } from "@meujogo/shared"
import { fireEvent, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { refusal, renderInGroup, stubApi } from "../players/test-support"
import { rankingOf } from "./day-ranking-testing"
import { pass, session, tap, teams } from "./next-match-test-support"
import { identityOf, nextMatchOf, SESSIONS_PATH } from "./test-support"

const [yellow, red, black] = teams
const PATH = `${SESSIONS_PATH}/${session.id}`

export const CLOSING_ROUTES = {
  session: `GET ${PATH}`,
  next: `GET ${PATH}/next-match`,
  attendance: `GET ${PATH}/attendance`,
  preview: `GET ${PATH}/closing-preview`,
  close: `POST ${PATH}/close`,
  ranking: `GET ${PATH}/ranking`,
} as const

const standingOf = (teamId: string, position: number, points: number) => ({
  teamId,
  position,
  points,
  matches: 1,
  wins: points === 3 ? 1 : 0,
  draws: 0,
  losses: points === 3 ? 0 : 1,
  goalsFor: 1,
  goalsAgainst: 0,
  goalDifference: points === 3 ? 1 : -1,
})

/** Not what the matches on the screen add up to, so that a table made here would show. */
export const ranking: ClosingPreview = {
  standings: [standingOf(black.id, 1, 3), standingOf(yellow.id, 2, 1), standingOf(red.id, 3, 0)],
  champions: [black.id],
}

export const unrated = (...names: string[]) => names.map((name) => identityOf(name))

export const seven: ClosingPreview = {
  ...ranking,
  unratedPlayers: unrated("Ana", "Bia", "Caio", "Duda", "Enzo", "Gil", "Hugo"),
}

export const result: SessionResult = {
  ...ranking,
  elo: [
    { ...identityOf("Ana", { isMe: true }), before: 1200, after: 1214, delta: 14 },
    { ...identityOf("Caio"), before: 1210, after: 1202, delta: -8 },
  ],
  closedAt: "2026-11-11T01:00:00.000Z",
}

export const closed: Session = { ...session, status: "closed", result }

/** The API of a session that `close` closes. */
export function stubClosing(preview: ClosingPreview = ranking, handlers: Parameters<typeof stubApi>[0] = {}) {
  const has = { session }
  const api = stubApi({
    [CLOSING_ROUTES.session]: () => Response.json(has.session),
    [CLOSING_ROUTES.preview]: () => Response.json(preview),
    [CLOSING_ROUTES.close]: () => {
      has.session = closed
      return Response.json(closed)
    },
    [CLOSING_ROUTES.ranking]: () => Response.json(rankingOf()),
    [CLOSING_ROUTES.next]: () => refusal(409, "invalid_transition", "A sessão já foi encerrada."),
    ...handlers,
  })
  return { ...api, has }
}

/** Longer than a double tap, with what was asked for already on the screen. */
export const wait = () => pass(600)

export const question = () => screen.queryByRole("alertdialog", { name: "Encerrar a sessão?" })
export const inQuestion = (name: string) => within(question()!).getByRole<HTMLButtonElement>("button", { name })
export const reminder = () => screen.queryByRole("dialog", { name: /sem avaliação/ })
/** Also with the reminder over it. */
export const champion = () => screen.queryByRole("region", { name: /ampe/, hidden: true })
/** With the slow transition, which only who allows motion gets. */
export const isRevealed = () => champion()?.classList.contains("motion-safe:animate-in")

export const ASK = "Encerrar a sessão"
export const CONFIRM = "Encerrar sessão"

export type Opening = { role?: GroupRole; preview?: ClosingPreview; handlers?: Parameters<typeof stubApi>[0] }

/** The page of a session between two matches. */
export async function openSession(page: ReactNode, { role = "admin", preview, handlers }: Opening = {}) {
  const api = stubClosing(preview, { [CLOSING_ROUTES.next]: () => Response.json(nextMatchOf()), ...handlers })
  const queryClient = renderInGroup(page, role)
  await wait()
  return { ...api, queryClient }
}

/** The same, with the question open and ready to be confirmed. */
export async function askToClose(page: ReactNode, opening?: Opening) {
  const api = await openSession(page, opening)
  await tap(ASK)
  await wait()
  return api
}

export async function confirm() {
  fireEvent.click(inQuestion(CONFIRM))
  await pass(50)
}
