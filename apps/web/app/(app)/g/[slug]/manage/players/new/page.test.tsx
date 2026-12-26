import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { PLAYERS_PATH, playerOf, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn() }))

vi.mock("next/navigation", () => ({ useParams: () => ({ slug: navigation.slug }), useRouter: () => navigation }))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const BATCH = `POST ${PLAYERS_PATH}/batch`

beforeEach(() => {
  navigation.slug = SLUG
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  navigation.push.mockReset()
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
  const api = stubApi({ [BATCH]: () => Response.json({ players: names.map((name) => playerOf({ name })) }, { status: 201 }) })
  renderInGroup(<Page />, "admin")

  write("Guga\n\n  Dudu  \n   \n\u200b\nZé Roberto\n")

  expect(preview().map((row) => row.textContent)).toEqual(["GGuga", "DDudu", "ZRZé Roberto"])
  expect(screen.getByRole("status").textContent).toBe("3 jogadores")
  add("Adicionar 3 jogadores")

  expect(await screen.findByText("3 jogadores no grupo. Agora é mandar o convite.")).toBeDefined()
  expect(api.writes()).toEqual([{ route: BATCH, body: { names } }])
  expect(navigation.push).toHaveBeenCalledExactlyOnceWith(`/g/${SLUG}/manage/players`)
})

test("speaks of a single player in the singular", async () => {
  stubApi({ [BATCH]: () => Response.json({ players: [playerOf({ name: "Guga" })] }, { status: 201 }) })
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

test("locks the action while saving and after it, so the list is not created twice", async () => {
  let finish: (response: Response) => void = () => {}
  const api = stubApi({ [BATCH]: () => new Promise((resolve) => void (finish = resolve)) })
  renderInGroup(<Page />, "admin")
  write("Guga")

  add("Adicionar 1 jogador")
  await waitFor(() => expect(screen.getByRole("button", { name: "Adicionar 1 jogador" }).getAttribute("aria-busy")).toBe("true"))
  add("Adicionar 1 jogador")
  finish(Response.json({ players: [playerOf({ name: "Guga" })] }, { status: 201 }))
  await waitFor(() => expect(navigation.push).toHaveBeenCalled())
  add("Adicionar 1 jogador")

  expect(api.writes()).toHaveLength(1)
})

test("keeps the names when saving fails, and tries again", async () => {
  const api = stubApi({ [BATCH]: () => Promise.reject(new TypeError("Failed to fetch")) })
  renderInGroup(<Page />, "admin")
  write("Guga")
  add("Adicionar 1 jogador")

  expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
  expect((field() as HTMLTextAreaElement).value).toBe("Guga")

  api.handlers[BATCH] = () => Response.json({ players: [playerOf({ name: "Guga" })] }, { status: 201 })
  add("Adicionar 1 jogador")
  await waitFor(() => expect(navigation.push).toHaveBeenCalled())
})

test.each(["moderator", "player"] as const)("refuses the %s, with the way back to the list", (role) => {
  stubApi({})
  renderInGroup(<Page />, role)

  expect(screen.getByText("Só quem é admin adiciona jogadores.")).toBeDefined()
  expect(screen.getByRole("link", { name: "Ver jogadores" }).getAttribute("href")).toBe(`/g/${SLUG}/manage/players`)
  expect(screen.queryByRole("textbox")).toBeNull()
})

test("says the group is unavailable when the person is not in it", () => {
  navigation.slug = "de-outra-pessoa"
  stubApi({})
  renderInGroup(<Page />, "owner")

  expect(screen.getByRole("heading", { level: 1, name: "Este grupo está indisponível." })).toBeDefined()
})

test("goes back to the group management", () => {
  stubApi({})
  renderInGroup(<Page />, "owner")

  add("Voltar")

  expect(navigation.push).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
})
