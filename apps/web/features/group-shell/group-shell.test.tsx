import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { readLastGroup } from "../access/last-group"
import { playersQuery } from "../players/player-queries"
import { GroupShell } from "./group-shell"
import { TabMeta } from "./tab-meta"
import {
  apiFailure,
  groupDetail,
  groupsAs,
  PELADA,
  RACHA,
  renderSignedIn,
  SESSION,
  stubApi,
  type StubbedAnswer,
} from "./testing"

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
    [[], "Início", "Temporada 2026"],
    [["game"], "Jogo", "Temporada 2026"],
    [["ranking"], "Ranking", "o que a aba põe"],
    [["manage"], "Grupo", "Temporada 2026"],
    [["me"], "Perfil", "Temporada 2026"],
  ])("%j has the root header with the logo, the tab %s marked and %j under it", async (segments, title, meta) => {
    open(RACHA, ...segments)
    renderSignedIn(
      <GroupShell>
        conteúdo
        <TabMeta>o que a aba põe</TabMeta>
      </GroupShell>
    )

    const heading = screen.getByRole("heading", { level: 1, name: title })
    await waitFor(() => expect(heading.nextElementSibling?.textContent).toBe(meta))
    const switcher = screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })
    expect(switcher.querySelector('[data-slot="group-crest"]')?.textContent).toBe("RB")
    expect(screen.getByRole("img", { name: "Meu Jogo" }).closest("button")).toBeNull()
    expect(screen.queryByRole("button", { name: /Notificações/ })).toBeNull()
    expect(screen.getByText("conteúdo")).toBeDefined()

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
  })

  test("offers to create another group", async () => {
    renderSignedIn(SHELL)
    const dialog = await openSwitcher()

    const link = dialog.getByRole("link", { name: "Criar grupo" })
    expect(link.getAttribute("href")).toBe("/new-group")
    link.addEventListener("click", (event) => event.preventDefault())
    fireEvent.click(link)

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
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

    expect(readLastGroup()).toBe(groupsAs("owner")[1]?.id)
  })

  test("is never a group outside the list", async () => {
    open("de-outra-pessoa")
    renderSignedIn(SHELL)
    await screen.findByRole("heading", { name: "Este grupo está indisponível." })

    expect(readLastGroup()).toBeNull()
  })
})

describe("an unavailable group", () => {
  test.each([[[]], [["game"]], [["manage"]], [["manage", "players"]], [["rules"]]])(
    "takes the place of the screen at %j when the person is not in it",
    async (segments) => {
      open("de-outra-pessoa", ...segments)
      renderSignedIn(SHELL)

      expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
      expect(screen.queryByText("conteúdo")).toBeNull()
      expect(screen.queryByRole("navigation")).toBeNull()
      expect(router.replace).not.toHaveBeenCalled()
    }
  )

  test("RN-207: is also what a group in the list shows when the API stops serving it", async () => {
    stubApi({})
    renderSignedIn(SHELL)

    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
    expect(screen.queryByText("conteúdo")).toBeNull()
  })

  test("stays, with the list of groups open, until the API serves the group again", async () => {
    let answer: StubbedAnswer = () => apiFailure(404, "not_found", "Não encontramos.")
    stubApi({ [`/groups/${RACHA}`]: () => answer() })
    const { queryClient } = renderSignedIn(SHELL)
    const refresh = () => act(() => void queryClient.invalidateQueries({ queryKey: ["groups", RACHA] }))
    fireEvent.click(await screen.findByRole("button", { name: "Ver meus grupos" }))
    await screen.findByRole("dialog", { name: "Seus grupos" })

    answer = () => new Promise(() => {})
    await refresh()
    expect(screen.getByRole("dialog", { name: "Seus grupos" })).toBeDefined()
    expect(screen.queryByText("conteúdo")).toBeNull()

    answer = () => apiFailure(400, "validation_failed", "Confira os campos.")
    await refresh()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.getByRole("dialog", { name: "Seus grupos" })).toBeDefined()

    answer = () => Response.json(groupDetail(RACHA, "Temporada 2026"))
    await refresh()
    expect(await screen.findByText("conteúdo")).toBeDefined()
  })

  test("leaves the list of groups, even while it is open", async () => {
    let answerList: (response: Response) => void = () => {}
    stubApi({
      "/api/auth/get-session": () => Response.json(SESSION),
      "/groups": () => new Promise((resolve) => (answerList = resolve)),
    })
    renderSignedIn(SHELL)
    fireEvent.click(await screen.findByRole("button", { name: "Ver meus grupos" }))
    const dialog = within(await screen.findByRole("dialog", { name: "Seus grupos" }))
    expect(dialog.getByRole("button", { name: /Racha do Bolinha/ })).toBeDefined()

    await act(async () => answerList(Response.json({ groups: groupsAs("owner").slice(1) })))

    await waitFor(() => expect(dialog.queryByRole("button", { name: /Racha do Bolinha/ })).toBeNull())
    expect(dialog.getByRole("button", { name: /Pelada de quinta/ })).toBeDefined()
  })

  test("asks for the list only once when it still brings the group", async () => {
    const fetch = stubApi({
      "/api/auth/get-session": () => Response.json(SESSION),
      "/groups": () => Response.json({ groups: groupsAs("owner") }),
    })
    const { queryClient } = renderSignedIn(SHELL)
    await screen.findByRole("heading", { name: "Este grupo está indisponível." })
    const requestsTo = (path: string) => fetch.mock.calls.filter(([url]) => String(url).endsWith(`5000${path}`)).length
    await waitFor(() => expect(requestsTo("/groups")).toBe(1))

    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    expect(queryClient.isFetching()).toBe(0)
    expect(requestsTo("/groups")).toBe(1)
    expect(requestsTo(`/groups/${RACHA}`)).toBe(1)
  })

  test("also shows when only the players of a cached group are gone", async () => {
    open(RACHA, "manage")
    stubApi({ [`/groups/${RACHA}`]: () => Response.json(groupDetail(RACHA, "Temporada 2026")) })
    const { queryClient } = renderSignedIn(SHELL)
    await screen.findByText("Temporada 2026")

    await act(() => queryClient.fetchQuery({ ...playersQuery(RACHA, true), retry: false }).catch(() => null))

    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
    expect(screen.queryByText("conteúdo")).toBeNull()
  })

  test("has the logo of the empty screens", async () => {
    open("de-outra-pessoa")
    renderSignedIn(SHELL)
    await screen.findByRole("heading", { name: "Este grupo está indisponível." })

    expect(document.querySelector('[data-slot="brand-mark"]')).not.toBeNull()
  })

  test.each(["Ver meus grupos", "Voltar"])("%s opens the list to pick another one", async (label) => {
    open("de-outra-pessoa", "manage", "players")
    renderSignedIn(SHELL)
    fireEvent.click(await screen.findByRole("button", { name: label }))

    const dialog = within(await screen.findByRole("dialog", { name: "Seus grupos" }))
    expect(dialog.queryByRole("img", { name: "Grupo atual" })).toBeNull()
    fireEvent.click(dialog.getByRole("button", { name: /Pelada de quinta/ }))

    expect(router.push).toHaveBeenCalledWith(`/g/${PELADA}/manage`)
  })
})
