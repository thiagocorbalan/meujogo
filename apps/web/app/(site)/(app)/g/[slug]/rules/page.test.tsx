import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { OTHER_SESSION, settle } from "../../../../../../features/access/test-support"
import { ROLES, SESSION } from "../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import { NO_RULES, RULES_PATH, rulesOf } from "../../../../../../features/rules/test-support"
import Page from "./page"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["rules"],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const GET = `GET ${RULES_PATH}`
const SEEN = `POST ${RULES_PATH}/seen`
const KEY = ["groups", SLUG, "rules"]
const noContent = () => new Response(null, { status: 204 })

beforeEach(() => {
  vi.clearAllMocks()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("the reading", () => {
  test.each(ROLES)("opens for the role %s, with the pencil only for who manages", async (role) => {
    stubApi({ [GET]: () => Response.json(rulesOf("# Horário\n\nTerça, **20h**.")) })
    renderInGroup(<Page />, role)

    expect(await screen.findByRole("heading", { level: 2, name: "Horário" })).toBeDefined()
    expect(screen.getByRole("heading", { level: 1, name: "Regras" })).toBeDefined()
    expect(screen.getByText(/^Versão/).textContent).toBe("Versão 3 · 28/10")
    const pencil = screen.queryByRole("button", { name: "Editar regras" })
    expect(pencil !== null).toBe(role === "owner" || role === "admin")
    if (pencil) {
      fireEvent.click(pencil)
      expect(router.push).toHaveBeenCalledWith(`/g/${SLUG}/rules/edit`)
    }
  })

  test("shows a list inside another", async () => {
    stubApi({ [GET]: () => Response.json(rulesOf("1. Empate\n   - Saem os dois")) })
    renderInGroup(<Page />, "player")

    const [outside] = await screen.findAllByRole("listitem")
    expect(within(outside).getByRole("listitem").textContent).toBe("Saem os dois")
  })

  test("RN-016: HTML shows as text and the link gets its rel", async () => {
    stubApi({ [GET]: () => Response.json(rulesOf('<img src=x onerror="alert(1)">\n\n[mapa](https://a.com)')) })
    renderInGroup(<Page />, "player")

    expect(await screen.findByText('<img src=x onerror="alert(1)">')).toBeDefined()
    expect(screen.getByRole("link", { name: "mapa" }).getAttribute("rel")).toBe("noopener nofollow")
  })

  test("goes back to the Grupo tab", async () => {
    stubApi({ [GET]: () => Response.json(NO_RULES) })
    renderInGroup(<Page />, "player")
    fireEvent.click(await screen.findByRole("button", { name: "Voltar" }))
    expect(router.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
  })
})

describe("without rules", () => {
  test("turns empty when they are cleared under who reads", async () => {
    const { handlers } = stubApi({ [GET]: () => Response.json(rulesOf("Chegar cedo.")) })
    const queryClient = renderInGroup(<Page />, "player")
    await screen.findByText("Chegar cedo.")
    handlers[GET] = () => Response.json(NO_RULES)
    await act(() => queryClient.invalidateQueries({ queryKey: KEY }))

    expect(await screen.findByRole("heading", { name: "O grupo ainda não tem regras." })).toBeDefined()
    expect(screen.queryByText(/^Versão/)).toBeNull()
  })

  test.each(ROLES)("invites only who manages to write them: %s", async (role) => {
    const { writes } = stubApi({ [GET]: () => Response.json(NO_RULES) })
    renderInGroup(<Page />, role)

    expect(await screen.findByRole("heading", { name: "O grupo ainda não tem regras." })).toBeDefined()
    const link = screen.queryByRole("link", { name: "Escrever as regras" })
    expect(link?.getAttribute("href") ?? null).toBe(
      role === "owner" || role === "admin" ? `/g/${SLUG}/rules/edit` : null
    )
    expect(writes()).toEqual([])
  })
})

test("while it loads, says so", () => {
  stubApi({ [GET]: () => new Promise(() => {}) })
  renderInGroup(<Page />, "player")
  expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
})

test("when it fails, reads again on request", async () => {
  const answers = [refusal(400, "bad", "Não."), Response.json(rulesOf("Chegar cedo."))]
  stubApi({ [GET]: () => answers.shift() ?? Response.error() })
  renderInGroup(<Page />, "player")
  fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }))

  expect(await screen.findByText("Chegar cedo.")).toBeDefined()
})

describe("RN-017: the notice of a new version", () => {
  test("goes away once the version on the screen is marked, a single time", async () => {
    const { writes } = stubApi({ [GET]: () => Response.json(rulesOf("a", { isNew: true })), [SEEN]: noContent })
    const queryClient = renderInGroup(<Page />, "player")

    await waitFor(() => expect(queryClient.getQueryData(KEY)).toMatchObject({ hasUnseenVersion: false }))
    expect(writes()).toEqual([{ route: SEEN, body: { version: 3 } }])
  })

  test("marks the next version when it arrives on the open screen", async () => {
    const { writes, handlers } = stubApi({ [GET]: () => Response.json(rulesOf("a", { isNew: true })), [SEEN]: noContent })
    const queryClient = renderInGroup(<Page />, "player")
    await waitFor(() => expect(queryClient.getQueryData(KEY)).toMatchObject({ hasUnseenVersion: false }))

    handlers[GET] = () => Response.json(rulesOf("b", { version: 4, isNew: true }))
    await act(() => queryClient.invalidateQueries({ queryKey: KEY }))

    expect(await screen.findByText("b")).toBeDefined()
    await waitFor(() => expect(writes().map(({ body }) => body)).toEqual([{ version: 3 }, { version: 4 }]))
  })

  test("has nothing to mark in a version already seen", async () => {
    const { writes } = stubApi({ [GET]: () => Response.json(rulesOf("visto")) })
    renderInGroup(<Page />, "player")
    await screen.findByText("visto")
    expect(writes()).toEqual([])
  })

  test.each([
    ["is of somebody else", OTHER_SESSION],
    ["is over", { data: null, error: null }],
  ])("marks nothing, and says nothing, when the session %s", async (_, session) => {
    auth.getSession.mockResolvedValue(session)
    const { writes } = stubApi({ [GET]: () => Response.json(rulesOf("Chegar cedo.", { isNew: true })), [SEEN]: noContent })
    renderInGroup(<Page />, "player")
    await screen.findByText("Chegar cedo.")
    await waitFor(() => expect(auth.getSession).toHaveBeenCalled())
    await act(settle)

    expect(writes()).toEqual([])
    expect(screen.queryByText(/Outra conta|sessão acabou/)).toBeNull()
  })

  test("failing to mark does not disturb who reads", async () => {
    const { writes } = stubApi({
      [GET]: () => Response.json(rulesOf("Chegar cedo.", { isNew: true })),
      [SEEN]: () => refusal(500, "internal", "Deu ruim."),
    })
    const queryClient = renderInGroup(<Page />, "player")
    await waitFor(() => expect(writes()).toHaveLength(1))
    await act(async () => {})

    expect(screen.getByText("Chegar cedo.")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(writes()).toHaveLength(1)
    expect(queryClient.getQueryData(KEY)).toMatchObject({ hasUnseenVersion: true })
  })
})
