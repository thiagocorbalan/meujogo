import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { PLAYERS_PATH, playerOf, refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { expectChangeNotice, signInOnAnotherTab } from "../../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "players", "new"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const LIST = `GET ${PLAYERS_PATH}`
const BATCH = `POST ${PLAYERS_PATH}/batch`

beforeEach(() => {
  navigation.slug = SLUG
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const field = () => screen.getByRole("textbox", { name: "Nomes" })
const write = (text: string) => fireEvent.change(field(), { target: { value: text } })
const add = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
const preview = () => within(screen.getByRole("list")).getAllByRole("listitem")

test("starts with only the field and the way to skip", () => {
  stubApi({})
  renderInGroup(<Page />, "owner")

  expect(screen.getByRole("heading", { level: 1, name: "Quem joga?" })).toBeDefined()
  expect(
    screen.getByText("Um nome por linha. Ninguém precisa ter conta agora: depois cada um se acha pelo convite.")
  ).toBeDefined()
  expect(screen.queryByRole("list")).toBeNull()
  expect(screen.getByRole("link", { name: "Pular" }).getAttribute("href")).toBe(`/g/${SLUG}`)
})

test("CA2: previews one player per line that is not empty, and creates exactly those", async () => {
  const names = ["Guga", "Dudu", "Zé Roberto"]
  const created = names.map((name) => playerOf({ name }))
  const api = stubApi({
    [BATCH]: () => Response.json({ players: created }, { status: 201 }),
    [LIST]: () => Response.json({ players: created }),
  })
  renderInGroup(<Page />, "admin")

  write("Guga\n\n  Dudu  \n   \n\u200b\nZé Roberto\n")

  expect(preview().map((row) => row.textContent)).toEqual(["GGuga", "DDudu", "ZRZé Roberto"])
  expect(screen.getByRole("status").textContent).toBe("3 jogadores")
  add("Adicionar 3 jogadores")

  expect(await screen.findByText("3 jogadores no grupo. Agora é mandar o convite.")).toBeDefined()
  expect(api.writes()).toEqual([{ route: BATCH, body: { names } }])
  expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(`/g/${SLUG}/manage/players`)
})

test("speaks of a single player in the singular", async () => {
  const players = [playerOf({ name: "Guga" })]
  stubApi({ [BATCH]: () => Response.json({ players }, { status: 201 }), [LIST]: () => Response.json({ players }) })
  renderInGroup(<Page />, "admin")

  write("Guga")
  expect(screen.getByRole("status").textContent).toBe("1 jogador")
  add("Adicionar 1 jogador")

  expect(await screen.findByText("1 jogador no grupo. Agora é mandar o convite.")).toBeDefined()
})

test("warns about a repeated name without blocking it", async () => {
  const api = stubApi({ [BATCH]: () => Response.json({ players: [] }, { status: 201 }) })
  renderInGroup(<Page />, "admin")

  write("Guga\nDudu\nguga\nTeteu\nTeteu\nTeteu")

  expect(screen.getByText("Guga aparece duas vezes.")).toBeDefined()
  expect(screen.getByText("Teteu aparece três vezes.")).toBeDefined()
  expect(preview().map((row) => row.textContent?.includes("Repetido"))).toEqual([true, false, true, true, true, true])
  add("Adicionar 6 jogadores")
  await waitFor(() => expect(api.writes()).toHaveLength(1))
})

test("asks for a name, linked to the field, when there is none", () => {
  const api = stubApi({})
  renderInGroup(<Page />, "admin")

  write("  \n\n")
  add("Adicionar jogadores")

  const alert = screen.getByRole("alert")
  expect(alert.textContent).toBe("Coloque pelo menos um nome.")
  expect(field().getAttribute("aria-invalid")).toBe("true")
  expect(field().getAttribute("aria-describedby")?.split(" ")).toContain(alert.id)
  expect(document.activeElement).toBe(field())
  expect(api.writes()).toEqual([])
})

test("says the limit as soon as the list goes over it", () => {
  stubApi({})
  renderInGroup(<Page />, "admin")

  write(Array.from({ length: 201 }, (_, index) => `Jogador ${String(index)}`).join("\n"))

  expect(screen.getByRole("alert").textContent).toBe("São no máximo 200 nomes por vez.")
})

describe("a name over the maximum", () => {
  const long = `Maximiliano Augusto de Albuquerque ${"e Silva ".repeat(5)}`.trim()

  test("is pointed out in the field, with nothing sent and the text kept", () => {
    const api = stubApi({})
    renderInGroup(<Page />, "admin")

    write(`Guga\n\n  ${long}\nDudu\n${"b".repeat(61)}`)
    add("Adicionar 4 jogadores")

    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("O nome “Maximiliano Augusto de A…” tem mais de 60 caracteres.")
    expect(field().getAttribute("aria-invalid")).toBe("true")
    expect(field().getAttribute("aria-describedby")?.split(" ")).toContain(alert.id)
    expect(document.activeElement).toBe(field())
    expect((field() as HTMLTextAreaElement).value).toBe(`Guga\n\n  ${long}\nDudu\n${"b".repeat(61)}`)
    expect(api.writes()).toEqual([])
  })

  test("keeps the preview of everyone, with the repeated ones", () => {
    stubApi({})
    renderInGroup(<Page />, "admin")

    write(`Guga\n${long}\nguga`)

    expect(preview()).toHaveLength(3)
    expect(preview()[1]?.textContent).toContain("Maximiliano Augusto")
    expect(screen.getByRole("status").textContent).toBe("3 jogadoresGuga aparece duas vezes.")
  })

  test("shows only the start of a huge one", () => {
    stubApi({})
    renderInGroup(<Page />, "admin")

    write("🔥".repeat(50_000))

    expect(screen.getByRole("alert").textContent).toBe(`O nome “${"🔥".repeat(24)}…” tem mais de 60 caracteres.`)
    expect(preview().map((row) => row.textContent)).toEqual(["🔥".repeat(60)])
  })

  test("does not hold back one with exactly the maximum", async () => {
    const api = stubApi({ [BATCH]: () => Response.json({ players: [] }, { status: 201 }) })
    renderInGroup(<Page />, "admin")

    write("🔥".repeat(60))
    expect(screen.queryByRole("alert")).toBeNull()
    add("Adicionar 1 jogador")

    await waitFor(() => expect(api.writes()).toEqual([{ route: BATCH, body: { names: ["🔥".repeat(60)] } }]))
  })
})

test("locks the action while saving and after it, so the list is not created twice", async () => {
  let finish: (response: Response) => void = () => {}
  const api = stubApi({ [BATCH]: () => new Promise((resolve) => void (finish = resolve)) })
  renderInGroup(<Page />, "admin")
  write("Guga")

  add("Adicionar 1 jogador")
  await waitFor(() => expect(screen.getByRole("button", { name: "Adicionar 1 jogador" }).getAttribute("aria-busy")).toBe("true"))
  add("Adicionar 1 jogador")
  finish(Response.json({ players: [playerOf({ name: "Guga" })] }, { status: 201 }))
  await waitFor(() => expect(navigation.replace).toHaveBeenCalled())
  add("Adicionar 1 jogador")

  expect(api.writes()).toHaveLength(1)
})

test("counts everyone active in the group, not only who has just come in", async () => {
  const before = Array.from({ length: 19 }, (_, index) => playerOf({ name: `Jogador ${String(index)}` }))
  const created = [playerOf({ name: "Guga" }), playerOf({ name: "Dudu" })]
  stubApi({
    [BATCH]: () => Response.json({ players: created }, { status: 201 }),
    [LIST]: () => Response.json({ players: [...before, ...created, playerOf({ name: "Caio", status: "inactive" })] }),
  })
  renderInGroup(<Page />, "admin")

  write("Guga\nDudu")
  add("Adicionar 2 jogadores")

  expect(await screen.findByText("21 jogadores no grupo. Agora é mandar o convite.")).toBeDefined()
})

test("still confirms the batch when the total cannot be read", async () => {
  stubApi({
    [BATCH]: () => Response.json({ players: [playerOf({ name: "Guga" })] }, { status: 201 }),
    [LIST]: () => refusal(400, "bad_request", "O pedido veio com dados inválidos."),
  })
  renderInGroup(<Page />, "admin")

  write("Guga")
  add("Adicionar 1 jogador")

  expect(await screen.findByText("1 jogador adicionado. Agora é mandar o convite.")).toBeDefined()
})

test("keeps the names when the API refuses, and tries again", async () => {
  const api = stubApi({ [BATCH]: () => refusal(500, "internal_error", "Algo deu errado do nosso lado.") })
  renderInGroup(<Page />, "admin")
  write("Guga")
  add("Adicionar 1 jogador")

  expect((await screen.findByRole("alert")).textContent).toBe("Algo deu errado do nosso lado.")
  expect(screen.queryByRole("link", { name: "Ver a lista" })).toBeNull()
  expect((field() as HTMLTextAreaElement).value).toBe("Guga")

  api.handlers[BATCH] = () => Response.json({ players: [playerOf({ name: "Guga" })] }, { status: 201 })
  add("Adicionar 1 jogador")
  await waitFor(() => expect(navigation.replace).toHaveBeenCalled())
})

test.each([
  ["the connection drops", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["something before the API gives up", () => new Response("<html>Gateway timeout</html>", { status: 504 })],
  ["the answer cannot be read", () => new Response("{", { status: 201 })],
])("asks to check the list before repeating when %s", async (_, answer) => {
  stubApi({ [BATCH]: answer })
  const queryClient = renderInGroup(<Page />, "admin")
  queryClient.setQueryData(["groups", SLUG, "players", "with-attributes"], { players: [] })
  write("Guga")
  add("Adicionar 1 jogador")

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Não deu para confirmar se os jogadores entraram. Confira a lista antes de tentar de novo."
  )
  expect(screen.getByRole("link", { name: "Ver a lista" }).getAttribute("href")).toBe(`/g/${SLUG}/manage/players`)
  expect(queryClient.getQueryState(["groups", SLUG, "players", "with-attributes"])?.isInvalidated).toBe(true)
})

test.each(["moderator", "player"] as const)("refuses the %s, with the way back to the list", (role) => {
  stubApi({})
  renderInGroup(<Page />, role)

  expect(screen.getByText("Só quem é admin adiciona jogadores.")).toBeDefined()
  expect(screen.getByRole("link", { name: "Ver jogadores" }).getAttribute("href")).toBe(`/g/${SLUG}/manage/players`)
  expect(screen.queryByRole("textbox")).toBeNull()
})

test("says the group is unavailable when the person is not in it", async () => {
  navigation.slug = "de-outra-pessoa"
  stubApi({ "GET /groups/de-outra-pessoa": () => refusal(404, "not_found", "Não encontramos o que você procurou.") })
  renderInGroup(<Page />, "owner")

  expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
})

test("keeps the action at the foot of the screen, with no bottom navigation over it", () => {
  stubApi({})
  renderInGroup(<Page />, "owner")

  const bar = screen.getByRole("button", { name: "Adicionar jogadores" }).closest('[data-slot="action-bar"]')
  expect(bar).not.toBeNull()
  expect(bar?.closest("main")).toBeNull()
  expect(screen.queryByRole("navigation")).toBeNull()
})

/** The history of the tab, with the batch as the last screen. */
function arriveFrom(previousPath: string) {
  const urlOf = (path: string) => ({ url: new URL(path, window.location.origin).href })
  const entries = [urlOf(previousPath), urlOf(`/g/${SLUG}/manage/players/new?batch`)]
  const history = { canGoBack: true, currentEntry: { index: 1 }, entries: () => entries }
  vi.stubGlobal("navigation", history)
  // The browser moves before React takes the screen away.
  navigation.back.mockImplementation(() => {
    history.currentEntry = { index: 0 }
    history.canGoBack = false
  })
}

describe("on the way out to the list", () => {
  const LIST_PATH = `/g/${SLUG}/manage/players`

  async function create() {
    const players = [playerOf({ name: "Guga" })]
    stubApi({ [BATCH]: () => Response.json({ players }, { status: 201 }), [LIST]: () => Response.json({ players }) })
    renderInGroup(<Page />, "admin")
    write("Guga")
    add("Adicionar 1 jogador")
    await screen.findByText("1 jogador no grupo. Agora é mandar o convite.")
  }

  async function loseTheAnswer() {
    stubApi({ [BATCH]: () => Promise.reject(new TypeError("Failed to fetch")) })
    // Outside a build of Next, its link only navigates with this router.
    const page = (
      <RouterContext.Provider value={navigation as never}>
        <Page />
      </RouterContext.Provider>
    )
    renderInGroup(page, "admin")
    write("Guga")
    add("Adicionar 1 jogador")
    fireEvent.click(await screen.findByRole("link", { name: "Ver a lista" }))
  }

  test.each([
    ["creating", create],
    ["losing the answer", loseTheAnswer],
  ])("goes back to the list it came from after %s, instead of opening a second one", async (_, leave) => {
    arriveFrom(LIST_PATH)
    await leave()

    expect(navigation.back).toHaveBeenCalledTimes(1)
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test.each([`/g/${SLUG}/manage`, "/g/outro/manage/players"])("takes the place of the form when it came from %s", async (path) => {
    arriveFrom(path)
    await create()

    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(LIST_PATH)
    expect(navigation.back).not.toHaveBeenCalled()
  })
})

describe("skipping", () => {
  const skip = () => screen.getByRole("link", { name: "Pular" })

  function openBatch(handlers: Parameters<typeof stubApi>[0] = {}) {
    stubApi(handlers)
    renderInGroup(
      <RouterContext.Provider value={navigation as never}>
        <Page />
      </RouterContext.Provider>,
      "admin"
    )
  }

  function sendSlowly() {
    let finish: (response: Response) => void = () => {}
    const players = [playerOf({ name: "Guga" })]
    openBatch({ [BATCH]: () => new Promise((resolve) => void (finish = resolve)), [LIST]: () => Response.json({ players }) })
    write("Guga")
    add("Adicionar 1 jogador")
    return async () => {
      await waitFor(() => expect(screen.getByRole("button", { name: "Adicionar 1 jogador" }).getAttribute("aria-busy")).toBe("true"))
      finish(Response.json({ players }, { status: 201 }))
      await screen.findByText("1 jogador no grupo. Agora é mandar o convite.")
    }
  }

  test("while sending, does not leave again when the answer arrives", async () => {
    arriveFrom(`/g/${SLUG}/manage/players`)
    const answer = sendSlowly()

    fireEvent.click(skip())
    await answer()

    expect(navigation.back).toHaveBeenCalledTimes(1)
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("while sending, stays on the way to the home of the group when the answer arrives", async () => {
    arriveFrom(`/g/${SLUG}/manage`)
    const answer = sendSlowly()

    fireEvent.click(skip())
    await answer()

    expect(navigation.push).toHaveBeenCalledTimes(1)
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("does nothing once the players are in and the list is on its way", async () => {
    arriveFrom(`/g/${SLUG}/manage/players`)
    const answer = sendSlowly()
    await answer()

    fireEvent.click(skip())

    expect(navigation.back).toHaveBeenCalledTimes(1)
    expect(navigation.push).not.toHaveBeenCalled()
  })

  test("goes back to the list it came from, once, even with a second tap", () => {
    arriveFrom(`/g/${SLUG}/manage/players`)
    openBatch()

    fireEvent.click(skip())
    fireEvent.click(skip())

    expect(navigation.back).toHaveBeenCalledTimes(1)
    expect(navigation.push).not.toHaveBeenCalled()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test.each([`/g/${SLUG}/manage`, "/g/outro/manage/players", "/groups/new"])("opens the home of the group when it came from %s", async (path) => {
    arriveFrom(path)
    openBatch()

    fireEvent.click(skip())

    await waitFor(() => expect(navigation.push).toHaveBeenCalledTimes(1))
    expect(navigation.push.mock.calls[0]?.[0]).toBe(`/g/${SLUG}`)
    expect(navigation.back).not.toHaveBeenCalled()
  })

  test("opens the home of the group in another tab, leaving this one alone", () => {
    arriveFrom(`/g/${SLUG}/manage/players`)
    openBatch()

    expect(skip().getAttribute("href")).toBe(`/g/${SLUG}`)
    fireEvent.click(skip(), { ctrlKey: true })

    expect(navigation.back).not.toHaveBeenCalled()
    expect(navigation.push).not.toHaveBeenCalled()
  })
})

test("goes back to the group management", () => {
  stubApi({})
  renderInGroup(<Page />, "owner")

  add("Voltar")

  expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
})

test("adds nobody when somebody else signed in on another tab", async () => {
  const api = stubApi({})
  const queryClient = renderInGroup(<Page />, "admin")
  await signInOnAnotherTab({ queryClient, ...api, ...auth })
  write("Guga")
  add("Adicionar 1 jogador")

  await expectChangeNotice("Os jogadores não foram adicionados.")
  expect(api.writes()).toEqual([])
  expect(navigation.replace).not.toHaveBeenCalled()
})

test("says that the session is over, and not that there is no connection, before it adds anybody", async () => {
  const api = stubApi({})
  renderInGroup(<Page />, "admin")
  // The next read, of the access, takes the screen away.
  auth.getSession.mockResolvedValueOnce({ data: null, error: null }).mockReturnValue(new Promise(() => {}))
  write("Guga")
  add("Adicionar 1 jogador")

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."
  )
  expect(field()).toHaveProperty("value", "Guga")
  expect(api.writes()).toEqual([])
})
