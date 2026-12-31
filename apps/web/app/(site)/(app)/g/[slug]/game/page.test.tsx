import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole } from "@meujogo/shared"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import { currentOf, sessionOf, SESSIONS_PATH } from "../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["game"],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const CURRENT = `GET ${SESSIONS_PATH}/current`

beforeEach(() => {
  navigation.slug = SLUG
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function open(answer: () => Response | Promise<Response>, role: GroupRole = "admin") {
  const api = stubApi({ [CURRENT]: answer })
  renderInGroup(<Page />, role)
  return api
}

describe("without a game", () => {
  test.each(["owner", "admin", "moderator"] as const)("the %s can schedule one", async (role) => {
    open(() => Response.json(currentOf()), role)

    expect(await screen.findByRole("heading", { level: 2, name: "Nenhum jogo marcado" })).toBeDefined()
    expect(screen.getByText("Marque o próximo jogo para a turma confirmar presença.")).toBeDefined()
    expect(screen.getByRole("link", { name: "Marcar o jogo" }).getAttribute("href")).toBe(`/g/${SLUG}/sessions/new`)
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("the admin can simulate a match", async () => {
    open(() => Response.json(currentOf()), "admin")

    expect(await screen.findByRole("link", { name: "Simular uma partida" })).toBeDefined()
  })

  test("the second tap of a double one on what led here schedules nothing", async () => {
    vi.useFakeTimers({ toFake: ["performance"] })
    open(() => Response.json(currentOf()))
    const link = await screen.findByRole("link", { name: "Marcar o jogo" })

    expect(fireEvent.click(link, { detail: 1 })).toBe(false)
  })

  test("the player only learns where the game will appear", async () => {
    open(() => Response.json(currentOf()), "player")

    expect(await screen.findByText("Quando o organizador marcar o jogo, ele aparece aqui.")).toBeDefined()
    expect(screen.queryByRole("link", { name: "Marcar o jogo" })).toBeNull()
  })
})

test.each(["preparing", "drawn", "in_progress"] as const)("leads to the game that is %s", async (status) => {
  const session = sessionOf({ status })
  open(() => Response.json(currentOf({ session })), "player")

  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${session.id}`))
  expect(screen.queryByText("Nenhum jogo marcado")).toBeNull()
})

test("says that it is loading", async () => {
  open(() => new Promise(() => {}))

  expect(await screen.findByRole("status", { name: "Carregando o jogo" })).toBeDefined()
  expect(screen.queryByText("Nenhum jogo marcado")).toBeNull()
})

test("offers a new try when it cannot be read", async () => {
  const api = open(() => refusal(403, "forbidden", "Você não pode fazer isso."))
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  api.handlers[CURRENT] = () => Response.json(currentOf())
  fireEvent.click(retry)

  expect(await screen.findByText("Nenhum jogo marcado")).toBeDefined()
})
