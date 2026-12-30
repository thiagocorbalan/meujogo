import { act, cleanup, fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react"
import type { PlayerWithAttributes } from "@meujogo/shared"
import { QueryClientProvider, useQuery } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { playersQuery, usePlayersMutation } from "../players/player-queries"
import { GroupHome } from "./group-home"
import { apiFailure, groupDetail, PELADA, RACHA, renderSignedIn, ROLES, stubApi } from "./testing"

const route = vi.hoisted(() => ({ slug: "" }))

vi.mock("next/navigation", () => ({ useParams: () => ({ slug: route.slug }) }))

const playersOf = (slug: string) => `/groups/${slug}/players`

/** As the API answers an admin: with the playing attributes. */
function players(count: number, withAccount: number): PlayerWithAttributes[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `0b8f6a52-6a0e-4c0e-9d53-${String(index).padStart(12, "0")}`,
    name: `Jogador ${index}`,
    nickname: null,
    position: "outfield",
    type: "regular",
    status: "active",
    elo: 1200,
    avatarUrl: null,
    hasAccount: index < withAccount,
    isMe: index === 0,
    isRemoved: false,
    skill: "low",
    fieldPosition: "defense",
    pace: "slow",
    attributesRatedAt: null,
  }))
}

const rulesOf = (slug: string) => `/groups/${slug}/rules`
const rules = (hasUnseenVersion: boolean) => () =>
  Response.json({ rules: { contentMd: "Chegar cedo.", version: 3, updatedAt: "2026-10-28T15:00:00Z" }, hasUnseenVersion })

const SEASONS = Object.fromEntries(
  [RACHA, PELADA].flatMap((slug) => [
    [`/groups/${slug}`, () => Response.json(groupDetail(slug, "Temporada 2026"))],
    [rulesOf(slug), rules(false)],
  ])
)

const failure = () => apiFailure(400, "validation_failed", "Confira os campos.")

const answerWith = (list: PlayerWithAttributes[]) => () => Response.json({ players: list })

beforeEach(() => {
  route.slug = RACHA
  stubApi({
    ...SEASONS,
    [playersOf(RACHA)]: answerWith(players(19, 14)),
    [playersOf(PELADA)]: answerWith(players(8, 3)),
  })
})

vi.mock("../../lib/auth-client", async () => {
  const { SESSION } = await import("./testing")
  return { authClient: { getSession: () => Promise.resolve({ data: SESSION, error: null }) } }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const hero = () => document.querySelector('[data-slot="hero"]')
const shortcuts = () => within(screen.getByRole("list")).getAllByRole("link")

describe("the players of the group", () => {
  test("counts the active ones and how many have an account", async () => {
    renderSignedIn(<GroupHome />)

    await waitFor(() => expect(hero()?.textContent).toContain("19jogadores"))
    expect(hero()?.textContent).toContain("14 com conta")
    expect(screen.getByRole("link", { name: /Jogadores.*19/ })).toBeDefined()
  })

  test("agrees with a single player", async () => {
    stubApi({ ...SEASONS, [playersOf(RACHA)]: answerWith(players(1, 1)) })
    renderSignedIn(<GroupHome />)

    await waitFor(() => expect(hero()?.textContent).toMatch(/^1jogador1 com conta/))
  })

  test("leaves out who is injured or inactive", async () => {
    const [injured, inactive, ...active] = players(5, 5)
    const list = [{ ...injured, status: "injured" as const }, { ...inactive, status: "inactive" as const }, ...active]
    stubApi({ ...SEASONS, [playersOf(RACHA)]: answerWith(list) })
    renderSignedIn(<GroupHome />)

    await waitFor(() => expect(hero()?.textContent).toMatch(/^3jogadores3 com conta/))
    expect(screen.getByRole("link", { name: /Jogadores.*3/ })).toBeDefined()
  })

  test("shares the list with the players screen, so a write there changes the count here", async () => {
    const list = players(19, 14)
    const fetch = stubApi({ ...SEASONS, [playersOf(RACHA)]: () => Response.json({ players: list }) })
    const { queryClient } = renderSignedIn(<GroupHome />)
    await waitFor(() => expect(hero()?.textContent).toContain("19jogadores"))
    const { result } = renderHook(
      () => ({ list: useQuery(playersQuery(RACHA, true)), creation: usePlayersMutation(RACHA, { unsaved: "", write: async () => list.push(...players(1, 0)) }) }),
      { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }
    )
    expect(result.current.list.data?.players).toHaveLength(19)
    expect(fetch.mock.calls.filter(([url]) => String(url).includes("/players"))).toHaveLength(1)

    act(() => result.current.creation.mutate(undefined))

    await waitFor(() => expect(hero()?.textContent).toContain("20jogadores"))
  })

  test.each(["moderator", "player"] as const)("RN-216: keeps no playing attribute for the role %s", async (role) => {
    const { queryClient } = renderSignedIn(<GroupHome />, { role })
    await waitFor(() => expect(hero()?.textContent).toContain("19"))

    const cached = JSON.stringify(queryClient.getQueriesData({ queryKey: ["groups", RACHA] }))
    expect(cached).toContain("hasAccount")
    expect(cached).not.toMatch(/skill|fieldPosition|pace|attributesRatedAt/)
  })

  test("changes with the group, without showing those of the previous one", async () => {
    const { rerender } = renderSignedIn(<GroupHome />)
    await waitFor(() => expect(hero()?.textContent).toContain("19"))

    route.slug = PELADA
    rerender(<GroupHome />)

    expect(hero()?.textContent).not.toContain("19")
    await waitFor(() => expect(hero()?.textContent).toContain("8jogadores"))
    expect(shortcuts()[0].getAttribute("href")).toBe(`/g/${PELADA}/rules`)
  })
})

describe("while the players load", () => {
  test("shows the placeholders with the shortcuts already usable", () => {
    stubApi({ ...SEASONS, [playersOf(RACHA)]: () => new Promise(() => {}) })
    renderSignedIn(<GroupHome />)

    expect(screen.getByRole("status", { name: "Carregando os jogadores" })).toBeDefined()
    expect(shortcuts()).toHaveLength(7)
    expect(screen.getByRole("button", { name: "Convidar para o grupo" })).toBeDefined()
  })
})

describe("when the players cannot be read", () => {
  test("says so, keeps the shortcuts and the invite, and reads again on request", async () => {
    const answers = [failure(), Response.json({ players: players(19, 14) })]
    stubApi({ ...SEASONS, [playersOf(RACHA)]: () => answers.shift() ?? Response.error() })
    renderSignedIn(<GroupHome />)

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("Não deu para carregar os jogadores.")
    expect(hero()).toBeNull()
    expect(shortcuts()).toHaveLength(7)
    expect(screen.getByRole("button", { name: "Convidar para o grupo" })).toBeDefined()

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    await waitFor(() => expect(hero()?.textContent).toContain("19jogadores"))
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("shows that the new try is running, without losing the focus", async () => {
    const answers = [failure()]
    stubApi({ ...SEASONS, [playersOf(RACHA)]: () => answers.shift() ?? new Promise<Response>(() => {}) })
    renderSignedIn(<GroupHome />)
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })

    retry.focus()
    fireEvent.click(retry)

    expect(await screen.findByRole("status", { name: "Carregando" })).toBeDefined()
    expect(retry.getAttribute("aria-disabled")).toBe("true")
    expect(document.activeElement).toBe(retry)
  })
})

describe("when the season cannot be read", () => {
  test("says so next to the players, and reads only the season again", async () => {
    const seasons = [failure(), Response.json(groupDetail(RACHA, "Temporada 2026"))]
    const fetch = stubApi({
      [rulesOf(RACHA)]: rules(false),
      [`/groups/${RACHA}`]: () => seasons.shift() ?? Response.error(),
      [playersOf(RACHA)]: answerWith(players(19, 14)),
    })
    renderSignedIn(<GroupHome />)

    expect((await screen.findByRole("alert")).textContent).toContain("Não deu para carregar a temporada.")
    await waitFor(() => expect(hero()?.textContent).toContain("19jogadores"))
    fetch.mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([`http://localhost:5000/groups/${RACHA}`])
  })

  test("shares a single alert with the players, whose button reads both again", async () => {
    const seasons = [failure(), Response.json(groupDetail(RACHA, "Temporada 2026"))]
    const lists = [failure(), Response.json({ players: players(19, 14) })]
    stubApi({
      [rulesOf(RACHA)]: rules(false),
      [`/groups/${RACHA}`]: () => seasons.shift() ?? Response.error(),
      [playersOf(RACHA)]: () => lists.shift() ?? Response.error(),
    })
    renderSignedIn(<GroupHome />)

    expect(await screen.findByText("Não deu para carregar a temporada e os jogadores.")).toBeDefined()
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(hero()?.textContent).toContain("19jogadores")
  })
})

describe("by role", () => {
  test.each(ROLES)("RN-001: %s sees every shortcut", async (role) => {
    renderSignedIn(<GroupHome />, { role })
    await waitFor(() => expect(hero()?.textContent).toContain("19"))

    expect(shortcuts()).toHaveLength(7)
    expect(screen.queryAllByRole("button", { name: "Convidar para o grupo" })).toHaveLength(
      role === "owner" || role === "admin" ? 1 : 0
    )
  })

  test("opens the invite", async () => {
    renderSignedIn(<GroupHome />)
    fireEvent.click(screen.getByRole("button", { name: "Convidar para o grupo" }))

    expect(await screen.findByRole("dialog", { name: "Convidar para o grupo" })).toBeDefined()
  })

  describe("who waits to enter", () => {
    const requestsOf = (count: number) => () =>
      Response.json({
        requests: Array.from({ length: count }, (_, index) => ({
          id: `22222222-2222-4222-8222-00000000000${String(index)}`,
          accountName: "Igor",
          choice: { kind: "new", name: "Igor", position: "outfield" },
          requestedAt: "2026-12-20T15:00:00Z",
        })),
      })
    const REQUESTS = `/groups/${RACHA}/join-requests`
    const withRequests = (count: number) =>
      stubApi({ ...SEASONS, [playersOf(RACHA)]: answerWith(players(19, 14)), [REQUESTS]: requestsOf(count) })

    test.each([
      [1, "1 pendente"],
      [2, "2 pendentes"],
    ])("%i shows in the tab and in the shortcut of the admin", async (count, text) => {
      withRequests(count)
      renderSignedIn(<GroupHome />, { role: "admin" })

      await waitFor(() => expect(hero()?.textContent).toContain(`14 com conta · ${text}`))
      expect(screen.getByRole("link", { name: /Membros e papéis/ }).textContent).toContain(text)
    })

    test("nobody takes no space", async () => {
      withRequests(0)
      renderSignedIn(<GroupHome />)

      await waitFor(() => expect(hero()?.textContent).toContain("14 com conta"))
      expect(document.body.textContent).not.toContain("pendente")
    })

    test.each(["moderator", "player"] as const)("is not even asked for the %s", async (role) => {
      const fetch = withRequests(1)
      renderSignedIn(<GroupHome />, { role })

      await waitFor(() => expect(hero()?.textContent).toContain("14 com conta"))
      expect(document.body.textContent).not.toContain("pendente")
      expect(fetch.mock.calls.map(([url]) => String(url)).filter((url) => url.endsWith(REQUESTS))).toEqual([])
    })
  })
})

describe("RN-017: a new version of the rules", () => {
  const NOTICE = "As regras do grupo mudaram. Dá uma lida."

  test.each(ROLES)("warns %s, in the tab and in the shortcut", async (role) => {
    stubApi({ ...SEASONS, [playersOf(RACHA)]: answerWith([]), [rulesOf(RACHA)]: rules(true) })
    renderSignedIn(<GroupHome />, { role })

    expect(await screen.findByText(NOTICE)).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver regras" }).getAttribute("href")).toBe(`/g/${RACHA}/rules`)
    expect(screen.getByRole("link", { name: /^Regras\s*Atualizadas$/ })).toBeDefined()
    expect(screen.queryByRole("button", { name: /aceit/i })).toBeNull()
  })

  test.each([
    ["a version already seen", rules(false)],
    ["rules that were cleared", () => Response.json({ rules: null, hasUnseenVersion: false })],
  ])("stays quiet about %s", async (_, answer) => {
    stubApi({ ...SEASONS, [playersOf(RACHA)]: answerWith(players(19, 14)), [rulesOf(RACHA)]: answer })
    const { queryClient } = renderSignedIn(<GroupHome />)
    await waitFor(() => expect(queryClient.getQueryState(["groups", RACHA, "rules"])?.status).toBe("success"))
    await waitFor(() => expect(hero()?.textContent).toContain("19"))

    expect(screen.queryByText(NOTICE)).toBeNull()
    expect(screen.queryByText("Atualizadas")).toBeNull()
  })

  test.each([
    ["refused", failure],
    ["missing", () => apiFailure(404, "not_found", "Não encontramos.")],
  ])("does not take the tab down when the rules are %s", async (_, answer) => {
    stubApi({ ...SEASONS, [playersOf(RACHA)]: answerWith(players(19, 14)), [rulesOf(RACHA)]: answer })
    const { queryClient } = renderSignedIn(<GroupHome />)

    await waitFor(() => expect(queryClient.getQueryState(["groups", RACHA, "rules"])?.status).toBe("error"))
    await waitFor(() => expect(hero()?.textContent).toContain("19jogadores"))
    expect(shortcuts()).toHaveLength(7)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByText(NOTICE)).toBeNull()
  })
})
