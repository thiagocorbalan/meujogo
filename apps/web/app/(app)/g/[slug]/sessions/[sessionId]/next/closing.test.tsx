import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { renderInGroup, SLUG } from "../../../../../../../features/players/test-support"
import {
  CLOSING_ROUTES as ROUTES,
  champion,
  inQuestion,
  question,
  ranking,
  reminder,
  stubClosing,
  unrated,
  wait,
} from "../../../../../../../features/sessions/closing-test-support"
import { button, pass, session, tap } from "../../../../../../../features/sessions/next-match-test-support"
import { nextMatchOf } from "../../../../../../../features/sessions/test-support"
import SessionPage from "../page"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const over = nextMatchOf({ step: "limit_reached", suggestion: null, waitingTeams: [] })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("scrollTo", vi.fn())
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(role: GroupRole, next: NextMatch, fields: Partial<Session> = {}) {
  const api = stubClosing({ ...ranking, unratedPlayers: unrated("Ana") }, { [ROUTES.next]: () => Response.json(next) })
  api.has.session = { ...session, ...fields }
  renderInGroup(<Router />, role)
  await wait()
}

/** Goes to the session once the page leads to it. */
function Router() {
  const [path, setPath] = useState<string | null>(null)
  navigation.replace.mockImplementation(setPath)
  return path === `/g/${SLUG}/sessions/${session.id}` ? <SessionPage /> : <Page />
}

test("after the last match, closing is the action of the hero, also for the moderator", async () => {
  await open("moderator", over, { plannedMatches: 1 })
  const hero = document.querySelector<HTMLElement>('[data-slot="hero"]')!
  expect(hero.contains(button("Encerrar a sessão"))).toBe(true)

  await tap("Encerrar a sessão")
  expect(question()).not.toBeNull()
})

test("between two matches it is an action in text, that leads to the result and to the reminder there", async () => {
  await open("admin", nextMatchOf())
  expect(document.querySelector('[data-slot="hero"]')?.textContent).not.toContain("Encerrar")
  await tap("Encerrar a sessão")
  await wait()
  fireEvent.click(inQuestion("Encerrar sessão"))
  await pass(50)

  expect(champion()).not.toBeNull()
  expect(reminder()).not.toBeNull()
  await wait()
  await tap("Depois")
  expect(document.activeElement).toBe(champion())
})
