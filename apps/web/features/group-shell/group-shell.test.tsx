import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { readLastGroup } from "../access/last-group"
import { GroupShell } from "./group-shell"
import { apiFailure, groupDetail, PELADA, RACHA, renderSignedIn, stubApi } from "./testing"

const route = vi.hoisted(() => ({ slug: "", segments: [] as string[] }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: route.slug }),
  useSelectedLayoutSegments: () => route.segments,
  useRouter: () => router,
}))

const SHELL = <GroupShell>conteúdo</GroupShell>

function open(slug: string, ...segments: string[]) {
  Object.assign(route, { slug, segments })
}

beforeEach(() => {
  open(RACHA)
  stubApi({
    [`/groups/${RACHA}`]: () => Response.json(groupDetail(RACHA, "Temporada 2026")),
    [`/groups/${PELADA}`]: () => Response.json(groupDetail(PELADA, "Temporada de inverno")),
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("the five tabs", () => {
  test.each([
    [[], "Início"],
    [["game"], "Jogo"],
    [["ranking"], "Ranking"],
    [["manage"], "Grupo"],
    [["me"], "Perfil"],
  ])("%j has the root header, the season and the tab %s marked", async (segments, title) => {
    open(RACHA, ...segments)
    renderSignedIn(SHELL)

    expect(screen.getByRole("heading", { level: 1, name: title })).toBeDefined()
    expect(screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })).toBeDefined()
    expect(screen.getByText("conteúdo")).toBeDefined()
    expect(await screen.findByText("Temporada 2026")).toBeDefined()

    const links = within(screen.getByRole("navigation")).getAllByRole("link")
    expect(links.filter((link) => link.getAttribute("aria-current")).map((link) => link.textContent)).toEqual([title])
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/g/${RACHA}`,
      `/g/${RACHA}/game`,
      `/g/${RACHA}/ranking`,
      `/g/${RACHA}/manage`,
      `/g/${RACHA}/me`,
    ])
  })

  test("shows the wordmark only on the home tab, and never a bell", () => {
    const { rerender } = renderSignedIn(SHELL)
    expect(screen.getByRole("img", { name: "Meu Jogo" })).toBeDefined()

    open(RACHA, "ranking")
    rerender(<GroupShell>conteúdo</GroupShell>)

    expect(screen.queryByRole("img", { name: "Meu Jogo" })).toBeNull()
    expect(screen.queryByRole("button", { name: /Notificações/ })).toBeNull()
  })

  test("keeps the tab usable when the season cannot be read", async () => {
    stubApi({ [`/groups/${RACHA}`]: () => apiFailure(400, "validation_failed", "Confira os campos.") })
    renderSignedIn(SHELL)

    await waitFor(() => expect(screen.queryByRole("status", { name: "Carregando a temporada" })).toBeNull())
    expect(screen.getByText("conteúdo")).toBeDefined()
  })

  test("opens the account from the avatar", () => {
    renderSignedIn(SHELL)

    const avatar = screen.getByRole("button", { name: "Minha conta" })
    expect(avatar.textContent).toBe("RF")
    fireEvent.click(avatar)

    expect(router.push).toHaveBeenCalledWith("/account")
  })
})

test("a pushed screen has neither the root header nor the bottom navigation", () => {
  open(RACHA, "manage", "players")
  renderSignedIn(SHELL)

  expect(screen.getByText("conteúdo")).toBeDefined()
  expect(screen.queryByRole("navigation")).toBeNull()
  expect(screen.queryByRole("button", { name: /Trocar de grupo/ })).toBeNull()
})

describe("switching groups", () => {
  async function openSwitcher() {
    fireEvent.click(screen.getByRole("button", { name: /Trocar de grupo/ }))
    return within(await screen.findByRole("dialog", { name: "Seus grupos" }))
  }

  test("lists the groups with the role in each and marks the current one", async () => {
    renderSignedIn(SHELL, { role: "moderator" })
    const dialog = await openSwitcher()

    expect(dialog.getByRole("button", { name: /Racha do Bolinha.*Moderador.*Grupo atual/ })).toBeDefined()
    expect(dialog.getByRole("button", { name: /Pelada de quinta.*Jogador$/ })).toBeDefined()
    expect(dialog.queryByRole("button", { name: "Criar grupo" })).toBeNull()
  })

  test.each([
    [["manage"], `/g/${PELADA}/manage`],
    [["ranking"], `/g/${PELADA}/ranking`],
    [[], `/g/${PELADA}`],
  ])("from %j opens the same tab of the other group", async (segments, destination) => {
    open(RACHA, ...segments)
    renderSignedIn(SHELL)
    const dialog = await openSwitcher()

    fireEvent.click(dialog.getByRole("button", { name: /Pelada de quinta/ }))

    expect(router.push).toHaveBeenCalledWith(destination)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test("only closes when the current group is chosen", async () => {
    renderSignedIn(SHELL)
    const dialog = await openSwitcher()

    fireEvent.click(dialog.getByRole("button", { name: /Racha do Bolinha/ }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(router.push).not.toHaveBeenCalled()
  })

  test("changes the header and the season, without showing those of the previous group", async () => {
    const { rerender } = renderSignedIn(SHELL)
    await screen.findByText("Temporada 2026")

    open(PELADA)
    rerender(<GroupShell>conteúdo</GroupShell>)

    expect(screen.getByRole("button", { name: "Trocar de grupo, Pelada de quinta" })).toBeDefined()
    expect(screen.queryByText("Temporada 2026")).toBeNull()
    expect(await screen.findByText("Temporada de inverno")).toBeDefined()
  })
})

describe("the last used group", () => {
  test("is the one that was opened", () => {
    open(PELADA, "ranking")
    renderSignedIn(SHELL)

    expect(readLastGroup()).toBe(PELADA)
  })

  test("is never a group outside the list", () => {
    open("de-outra-pessoa")
    renderSignedIn(SHELL)

    expect(readLastGroup()).toBeNull()
  })
})

describe("an unavailable group", () => {
  test.each([[[]], [["game"]], [["manage"]], [["manage", "players"]], [["rules"]]])(
    "takes the place of the screen at %j when the person is not in it",
    (segments) => {
      open("de-outra-pessoa", ...segments)
      renderSignedIn(SHELL)

      expect(screen.getByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
      expect(screen.queryByText("conteúdo")).toBeNull()
      expect(screen.queryByRole("navigation")).toBeNull()
    }
  )

  test("RN-207: is also what a group in the list shows when the API stops serving it", async () => {
    stubApi({})
    renderSignedIn(SHELL)

    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
    expect(screen.queryByText("conteúdo")).toBeNull()
  })

  test.each(["Ver meus grupos", "Voltar"])("%s opens the list to pick another one", async (label) => {
    open("de-outra-pessoa", "manage", "players")
    renderSignedIn(SHELL)
    fireEvent.click(screen.getByRole("button", { name: label }))

    const dialog = within(await screen.findByRole("dialog", { name: "Seus grupos" }))
    expect(dialog.queryByRole("img", { name: "Grupo atual" })).toBeNull()
    fireEvent.click(dialog.getByRole("button", { name: /Pelada de quinta/ }))

    expect(router.push).toHaveBeenCalledWith(`/g/${PELADA}/manage`)
  })
})
