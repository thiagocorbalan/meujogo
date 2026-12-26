import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { PlayerWithAttributes } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { GroupHome } from "./group-home"
import { apiFailure, groupDetail, PELADA, RACHA, renderSignedIn, ROLES, stubApi } from "./testing"

const route = vi.hoisted(() => ({ slug: "" }))

vi.mock("next/navigation", () => ({ useParams: () => ({ slug: route.slug }) }))

const activePlayersOf = (slug: string) => `/groups/${slug}/players?status=active`

/** As the API answers an admin: with the attributes that this screen must not keep. */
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
    skill: "low",
    fieldPosition: "defense",
    pace: "slow",
    attributesRatedAt: null,
  }))
}

const SEASONS = Object.fromEntries(
  [RACHA, PELADA].map((slug) => [`/groups/${slug}`, () => Response.json(groupDetail(slug, "Temporada 2026"))])
)

const failure = () => apiFailure(400, "validation_failed", "Confira os campos.")

const answerWith = (list: PlayerWithAttributes[]) => () => Response.json({ players: list })

beforeEach(() => {
  route.slug = RACHA
  stubApi({
    ...SEASONS,
    [activePlayersOf(RACHA)]: answerWith(players(19, 14)),
    [activePlayersOf(PELADA)]: answerWith(players(8, 3)),
  })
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
    stubApi({ ...SEASONS, [activePlayersOf(RACHA)]: answerWith(players(1, 1)) })
    renderSignedIn(<GroupHome />)

    await waitFor(() => expect(hero()?.textContent).toMatch(/^1jogador1 com conta/))
  })

  test("RN-216: keeps no playing attribute that the API sends to an admin", async () => {
    const { queryClient } = renderSignedIn(<GroupHome />)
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
    stubApi({ ...SEASONS, [activePlayersOf(RACHA)]: () => new Promise(() => {}) })
    renderSignedIn(<GroupHome />)

    expect(screen.getByRole("status", { name: "Carregando os jogadores" })).toBeDefined()
    expect(shortcuts()).toHaveLength(7)
    expect(screen.getByRole("button", { name: "Convidar para o grupo" })).toBeDefined()
  })
})

describe("when the players cannot be read", () => {
  test("says so, keeps the shortcuts and the invite, and reads again on request", async () => {
    const answers = [failure(), Response.json({ players: players(19, 14) })]
    stubApi({ ...SEASONS, [activePlayersOf(RACHA)]: () => answers.shift() ?? Response.error() })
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
    stubApi({ ...SEASONS, [activePlayersOf(RACHA)]: () => answers.shift() ?? new Promise<Response>(() => {}) })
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
      [`/groups/${RACHA}`]: () => seasons.shift() ?? Response.error(),
      [activePlayersOf(RACHA)]: answerWith(players(19, 14)),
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
      [`/groups/${RACHA}`]: () => seasons.shift() ?? Response.error(),
      [activePlayersOf(RACHA)]: () => lists.shift() ?? Response.error(),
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

  test("the invite opens the notice that the link is coming", async () => {
    renderSignedIn(<GroupHome />)
    fireEvent.click(screen.getByRole("button", { name: "Convidar para o grupo" }))

    const dialog = within(await screen.findByRole("dialog", { name: "Convidar para o grupo" }))
    expect(dialog.getByText("O link de convite chega em breve.")).toBeDefined()
  })
})
