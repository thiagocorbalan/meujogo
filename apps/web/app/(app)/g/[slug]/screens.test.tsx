import { cleanup, fireEvent, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"
import { RACHA, renderSignedIn, ROLES, stubApi } from "../../../../features/group-shell/testing"
import GamePage from "./game/page"
import SectionPage, { generateMetadata } from "./manage/[section]/page"
import ProfilePage from "./me/page"
import HomePage from "./page"
import RankingPage from "./ranking/page"
import RulesPage from "./rules/page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404")
  },
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const params = <T extends object>(value: T) => ({
  params: Promise.resolve({ slug: RACHA, ...value }),
  searchParams: Promise.resolve({}),
})

test.each([
  ["Início", HomePage, "Nenhuma sessão ainda"],
  ["Jogo", GamePage, "Nenhum jogo marcado"],
  ["Ranking", RankingPage, "Nenhum jogo nesta temporada ainda."],
  ["Perfil", ProfilePage, "Ainda não jogou."],
])("the tab %s opens empty", (_, Page, title) => {
  renderSignedIn(<Page />)

  expect(screen.getByRole("heading", { level: 2, name: title })).toBeDefined()
})

const SECTIONS: [string, string, () => Promise<ReactNode>][] = [
  ...(
    [
      ["members", "Membros"],
      ["settings", "Configuração"],
      ["identity", "Identidade"],
      ["courts", "Quadras"],
    ] as const
  ).map(([section, title]): [string, string, () => Promise<ReactNode>] => [
    `manage/${section}`,
    title,
    () => SectionPage(params({ section })),
  ]),
  ["rules", "Regras", () => RulesPage(params({}))],
]

describe.each(SECTIONS)("%s", (_, title, Page) => {
  test.each(ROLES)("opens for the role %s", async (role) => {
    renderSignedIn(await Page(), { role })

    expect(screen.getByRole("heading", { level: 1, name: title })).toBeDefined()
    expect(screen.getByRole("heading", { level: 2, name: "Esta tela chega em breve." })).toBeDefined()
  })

  test("goes back to the Grupo tab when it was opened by its address", async () => {
    renderSignedIn(await Page())
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

    expect(router.replace).toHaveBeenCalledWith(`/g/${RACHA}/manage`)
    expect(router.back).not.toHaveBeenCalled()
  })

  test("goes back to the screen before it when there is one", async () => {
    vi.stubGlobal("navigation", { canGoBack: true })
    renderSignedIn(await Page())
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

    expect(router.back).toHaveBeenCalledTimes(1)
    expect(router.replace).not.toHaveBeenCalled()
  })
})

test.each(["players", "payments", "constructor", ""])("the section %j does not exist", async (section) => {
  stubApi({})
  await expect(SectionPage(params({ section }))).rejects.toThrow("404")
})

test.each([
  ["members", { title: "Membros" }],
  ["courts", { title: "Quadras" }],
  ["payments", {}],
])("the section %j gives the document %j", async (section, metadata) => {
  expect(await generateMetadata(params({ section }))).toStrictEqual(metadata)
})
