import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"
import { RACHA, renderSignedIn } from "../../../../features/group-shell/testing"
import { UpcomingScreen } from "../../../../features/group-shell/upcoming-screen"
import GamePage from "./game/page"
import ProfilePage from "./me/page"
import HomePage from "./page"
import RankingPage from "./ranking/page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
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

describe("the back button of a pushed screen", () => {
  const open = () => {
    renderSignedIn(<UpcomingScreen title="Avisos" parentPath={`/g/${RACHA}/manage`} />)
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }))
  }

  test("goes back to the Grupo tab when it was opened by its address", () => {
    open()

    expect(router.replace).toHaveBeenCalledWith(`/g/${RACHA}/manage`)
    expect(router.back).not.toHaveBeenCalled()
  })

  test("goes back to the screen before it when there is one", () => {
    vi.stubGlobal("navigation", { canGoBack: true })
    open()

    expect(router.back).toHaveBeenCalledTimes(1)
    expect(router.replace).not.toHaveBeenCalled()
  })
})
