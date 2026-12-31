import type { NextMatch, Session, SessionTeam } from "@meujogo/shared"
import { act, fireEvent, screen } from "@testing-library/react"
import { vi } from "vitest"
import { FakeEventSource } from "../live/test-support"
import { identityOf, nextMatchOf, playedMatchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf } from "./test-support"

export const [ana, bia, caio, duda, enzo, gil] = ["Ana", "Bia", "Caio", "Duda", "Enzo", "Gil"].map((name) =>
  identityOf(name)
) as [Player, Player, Player, Player, Player, Player]
type Player = ReturnType<typeof identityOf>

export const teams = sessionTeamsOf([ana, bia], [caio], [duda]) as [SessionTeam, SessionTeam, SessionTeam]
export const [yellow, red, black] = teams
/** The yellow lost the 1st match to the red, and the black waits. */
export const session = sessionOf({ status: "in_progress", teams, matches: [playedMatchOf()] })
const PATH = `${SESSIONS_PATH}/${session.id}`

export const ROUTES = {
  session: `GET ${PATH}`,
  next: `GET ${PATH}/next-match`,
  start: `POST ${PATH}/matches`,
  rotate: `POST ${PATH}/matches/${playedMatchOf().id}/rotation`,
  queueTeam: `PUT ${PATH}/matches/${playedMatchOf().id}/queue-team`,
  formTeam: `POST ${PATH}/teams`,
} as const

/** With two teams, the queue enters the one that lost. */
export const twoTeams: Partial<Session> = {
  teams: [yellow, red],
  queue: [enzo],
  config: { ...session.config, leftoverPolicy: "rotate_loser" },
}
const sameTeams = {
  suggestion: { teamA: yellow, teamB: red, reason: "same_teams" as const },
  waitingTeams: [],
  queue: [enzo],
}
export const rotated = nextMatchOf({ ...sameTeams, queue: [ana] })
export const queueTeamMissing = nextMatchOf({ ...sameTeams, step: "queue_team" })
export const leaving = (fields: Partial<NonNullable<NextMatch["rotation"]>> = {}): NextMatch =>
  nextMatchOf({
    ...sameTeams,
    step: "leaving",
    rotation: {
      team: yellow,
      canChangeTeam: false,
      entering: [enzo],
      leavingCount: 1,
      canLeave: [ana, bia],
      ...fields,
    },
  })

/** The queue fills one more team. */
export const withNewTeam = (fields: Partial<NonNullable<NextMatch["newTeam"]>> = {}): NextMatch =>
  nextMatchOf({
    queue: [enzo, gil],
    newTeam: {
      position: 4,
      vest: { name: "Azul", hex: "#2F6FD6" },
      vestSet: [
        { name: "Amarelo", hex: "#F2C200", isDefault: true },
        { name: "Azul", hex: "#2F6FD6", isDefault: false },
        { name: "Branco", hex: "#FFFFFF", isDefault: false },
      ],
      players: [enzo, gil],
      ...fields,
    },
  })

export const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** Longer than a double tap. */
export const SETTLED_MS = 500

export const button = (name: string | RegExp) => screen.getByRole("button", { name })
export const tap = async (name: string | RegExp) => {
  fireEvent.click(button(name))
  await pass(50)
}

/** Somebody else changed something, and the screen had the time to read it. */
export async function hear() {
  FakeEventSource.last.update({ changes: ["session", "attendance", "teams"] })
  await pass(300)
  await pass(50)
}
