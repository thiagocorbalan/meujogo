import { toast } from "@meujogo/ui/components/ui/sonner"
import { focusManager } from "@tanstack/react-query"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal } from "../../../../../../../features/players/test-support"
import {
  ask,
  ASK,
  askButton,
  comeBackToTab,
  confirm,
  nameField,
  openClosing,
  question,
  RANKING,
  rename,
  type Opening,
} from "../../../../../../../features/seasons/closing-test-support"
import {
  nextSeason,
  offline,
  previewOf,
  SEASON_ROUTES as ROUTES,
} from "../../../../../../../features/seasons/test-support"
import { button, pass } from "../../../../../../../features/sessions/next-match-test-support"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["seasons", "close"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const AGAIN = "Tentar de novo"
const IN_DOUBT = "Não deu para confirmar. A temporada pode já ter sido encerrada. Tentar de novo não encerra duas vezes."

const page = (
  <RouterContext value={router as never}>
    <Page />
  </RouterContext>
)
const open = (opening?: Opening) => openClosing(page, opening)

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  focusManager.setFocused(undefined)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("without an answer", () => {
  test.each([
    ["the connection drops", offline],
    ["the API itself fails", () => refusal(500, "internal_error", "Algo deu errado.")],
  ])("when %s, tells that it may be done, and sends the same again", async (_, failure) => {
    const { handlers, writes, close } = await open()
    handlers[ROUTES.close] = ({ body }) => {
      close((body as { nextName: string }).nextName)
      return failure()
    }
    rename("Copa")
    await ask()
    await confirm()
    expect(within(question()!).getByText(IN_DOUBT)).toBeDefined()
    expect(screen.queryByText(/aberta\./)).toBeNull()

    // Reading the summary now would only find the season closed, and take the question away.
    await comeBackToTab()
    handlers[ROUTES.close] = ({ body }) => Response.json(close((body as { nextName: string }).nextName))
    await pass(600)
    await confirm(AGAIN)
    expect(writes()).toEqual([
      { route: ROUTES.close, body: { nextName: "Copa" } },
      { route: ROUTES.close, body: { nextName: "Copa" } },
    ])
    expect(screen.getByText("Temporada Copa aberta.")).toBeDefined()
    expect(router.replace).toHaveBeenCalledWith(RANKING)
  })

  test("the doubt stays when the next try does not even leave the device", async () => {
    await open({ handlers: { [ROUTES.close]: offline } })
    await ask()
    await confirm()
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    await pass(600)
    await confirm(AGAIN)

    expect(within(question()!).getByText(IN_DOUBT)).toBeDefined()
  })

  test("a try that did not leave the device says that nothing was closed", async () => {
    const { writes } = await open()
    await ask()
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    await confirm()

    expect(question()!.textContent).toContain("A temporada não foi encerrada. Sem conexão. Tenta de novo em instantes.")
    expect(writes()).toEqual([])
  })

  test("the first read says so, and can be tried again", async () => {
    const { handlers } = await open({ handlers: { [ROUTES.preview]: offline } })
    await pass(2_000)
    expect(screen.getByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(screen.queryByRole("button", { name: ASK })).toBeNull()

    handlers[ROUTES.preview] = () => Response.json(previewOf())
    fireEvent.click(button(AGAIN))
    await pass(50)
    expect(askButton()).toBeDefined()
  })

  test("the summary on the screen stays when reading it again fails, with the name typed", async () => {
    const { handlers } = await open()
    rename("Copa")
    handlers[ROUTES.preview] = offline
    await comeBackToTab()
    await pass(2_000)

    expect(screen.getByText("Não deu para atualizar.")).toBeDefined()
    expect(screen.getByText("Ana · 31 sessões")).toBeDefined()
    expect(nameField().value).toBe("Copa")
  })
})

describe("with the season busy", () => {
  const BUSY = "Muita coisa mudando na temporada agora. Tenta de novo."
  const busy = () => refusal(503, "seasons_busy", BUSY)

  test("says so in the words of the API, goes on reading the summary, and can be tried again", async () => {
    const { handlers } = await open({ handlers: { [ROUTES.close]: busy } })
    await ask()
    await confirm()
    expect(within(question()!).getByText(BUSY)).toBeDefined()
    expect(screen.queryByText(IN_DOUBT)).toBeNull()

    handlers[ROUTES.preview] = () => Response.json(previewOf({ movingSessions: 2 }))
    await comeBackToTab()
    expect(question()!.textContent).toContain("2 jogos marcados passam para a próxima temporada.")

    handlers[ROUTES.close] = () => Response.json(nextSeason("2027"))
    await pass(600)
    await confirm(AGAIN)
    expect(screen.getByText("Temporada 2027 aberta.")).toBeDefined()
  })

  test("does not settle the doubt that an earlier try left", async () => {
    const { handlers, reads } = await open({ handlers: { [ROUTES.close]: offline } })
    await ask()
    await confirm()
    handlers[ROUTES.close] = busy
    await pass(600)
    await confirm(AGAIN)
    expect(within(question()!).getByText(IN_DOUBT)).toBeDefined()

    await comeBackToTab()
    expect(reads().filter(({ route }) => route === ROUTES.preview)).toHaveLength(1)
  })
})
