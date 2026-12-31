import { cleanup, fireEvent, screen } from "@testing-library/react"
import type { GroupRole, Venue } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { COURTS_PATH, courtOf } from "../../../../../../../features/courts/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "courts"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const LIST = `GET ${COURTS_PATH}`
const PATH = `/g/${SLUG}/manage/courts`

const arena = courtOf({ name: "Arena Vila Madalena", address: "Rua Fradique Coutinho, 1187", isDefault: true })
const sesc = courtOf({ name: "Sesc Pompeia" })
const old = courtOf({ name: "Quadra do Zé", isArchived: true })

beforeEach(() => {
  navigation.slug = SLUG
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function open(role: GroupRole, venues: Venue[], handlers: Parameters<typeof stubApi>[0] = {}) {
  const api = stubApi({ [LIST]: () => Response.json({ venues }), ...handlers })
  renderInGroup(<Page />, role)
  return api
}

const titles = () => screen.getAllByRole("heading", { level: 2 }).map((title) => title.textContent)

describe("the list", () => {
  test("splits active from archived, with the default one first", async () => {
    open("admin", [old, sesc, courtOf({ name: "Bola na rede" }), arena])

    const rows = await screen.findAllByRole("link")
    expect(screen.getByRole("heading", { level: 1, name: "Quadras" })).toBeDefined()
    expect(titles()).toEqual(["Ativas", "Arquivadas"])
    expect(rows.map((row) => row.textContent)).toEqual([
      "Arena Vila MadalenaRua Fradique Coutinho, 1187PadrãoColetes: Amarelo, Vermelho, Preto",
      "Bola na redeColetes: Amarelo, Vermelho, Preto",
      "Sesc PompeiaColetes: Amarelo, Vermelho, Preto",
      "Quadra do ZéColetes: Amarelo, Vermelho, Preto",
    ])
    expect(rows[0]?.getAttribute("href")).toBe(`${PATH}/${arena.id}`)
  })

  test.each([
    [6, 6, ""],
    [8, 6, "+2"],
  ])("shows the vests of %s teams, and counts the ones over six", async (defaultCount, shownCount, rest) => {
    const vestSet = Array.from({ length: 30 }, (_, index) => ({
      name: `Cor ${String(index)}`,
      hex: `#0000${(index + 16).toString(16).toUpperCase()}`,
      isDefault: index < defaultCount,
    }))
    open("player", [{ ...arena, vestSet }])

    const row = await screen.findByRole("link")
    expect(row.querySelectorAll('[data-slot="vest"]')).toHaveLength(shownCount)
    const names = vestSet.slice(0, defaultCount).map(({ name }) => name)
    expect(row.textContent?.endsWith(`Coletes: ${names.join(", ")}${rest}`)).toBe(true)
  })

  test("has no section of archived ones when there is none", async () => {
    open("admin", [arena])
    await screen.findByRole("link")

    expect(titles()).toEqual(["Ativas"])
  })

  test("asks the admin to complete the court without a name", async () => {
    open("admin", [courtOf({ name: null, isDefault: true })])

    expect(await screen.findByText("Quadra sem nome")).toBeDefined()
    expect(screen.getByText("Completar")).toBeDefined()
  })
})

test("empty, offers the admin the first court", async () => {
  open("admin", [])

  expect(await screen.findByText("Nenhuma quadra ainda.")).toBeDefined()
  expect(screen.getByRole("link", { name: "Adicionar quadra" }).getAttribute("href")).toBe(`${PATH}/new`)
  fireEvent.click(screen.getByRole("button", { name: "Nova quadra" }))
  expect(navigation.push).toHaveBeenCalledWith(`${PATH}/new`)
})

test.each(["moderator", "player"] as const)("CA5: the %s reads the list, without actions", async (role) => {
  open(role, [arena, courtOf({ name: null })])

  expect((await screen.findByText("Arena Vila Madalena")).closest("a")?.getAttribute("href")).toBe(`${PATH}/${arena.id}`)
  expect(screen.queryByRole("button", { name: "Nova quadra" })).toBeNull()
  expect(screen.queryByText("Completar")).toBeNull()
  cleanup()

  open(role, [])
  expect(await screen.findByText("Nenhuma quadra ainda.")).toBeDefined()
  expect(screen.queryByRole("link", { name: "Adicionar quadra" })).toBeNull()
})

test("shows that it is loading", () => {
  open("owner", [], { [LIST]: () => new Promise(() => {}) })

  expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
})

test("shows the failure and loads again on request", async () => {
  const api = open("owner", [arena], { [LIST]: () => refusal(400, "bad_request", "O pedido veio com dados inválidos.") })

  expect((await screen.findByRole("alert")).textContent).toContain("Sem conexão.")
  api.handlers[LIST] = () => Response.json({ venues: [arena] })
  fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

  expect(await screen.findByText("Arena Vila Madalena")).toBeDefined()
})

test("says the group is unavailable when the API stops finding it", async () => {
  open("owner", [], { [LIST]: () => refusal(404, "not_found", "Não encontramos o que você procurou.") })

  expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
})

test("goes back to the group management", async () => {
  open("owner", [arena])

  fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

  expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
})
