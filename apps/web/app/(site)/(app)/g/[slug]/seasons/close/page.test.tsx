import type { GroupRole, SeasonClosingPreview } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { focusManager } from "@tanstack/react-query"
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { OTHER_SESSION } from "../../../../../../../features/access/test-support"
import { groupQuery } from "../../../../../../../features/group-shell/group-queries"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG } from "../../../../../../../features/players/test-support"
import { seasonRankingQuery, seasonsQuery } from "../../../../../../../features/seasons/season-queries"
import {
  nextSeason,
  offline,
  OPEN_ID,
  openSeason,
  previewOf,
  rankingOf,
  SEASON_ROUTES as ROUTES,
  standingOf,
  stubSeasons,
} from "../../../../../../../features/seasons/test-support"
import { button, pass } from "../../../../../../../features/sessions/next-match-test-support"
import { identityOf } from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["seasons", "close"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const RANKING = `/g/${SLUG}/ranking`
const ASK = "Encerrar a temporada"
const CONFIRM = "Encerrar"
const AGAIN = "Tentar de novo"
const IN_DOUBT = "Não deu para confirmar. A temporada pode já ter sido encerrada. Tentar de novo não encerra duas vezes."
const ONLY_ADMIN = "Só quem é admin encerra a temporada."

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

type Opening = {
  role?: GroupRole
  preview?: Partial<SeasonClosingPreview>
  handlers?: Parameters<typeof stubSeasons>[0]
}

/** An API that closes the season once, and then answers with what it saved. */
async function open({ role = "admin", preview, handlers = {} }: Opening = {}) {
  let saved: ReturnType<typeof nextSeason> | undefined
  const close = (name: string) => {
    saved ??= nextSeason(name)
    api.state.season = { id: saved.id, name: saved.name, startsOn: saved.startsOn }
    return saved
  }
  const api = stubSeasons({
    [ROUTES.preview]: () =>
      saved ? refusal(409, "season_already_closed", "Esta temporada já foi encerrada.") : Response.json(previewOf(preview)),
    [ROUTES.close]: ({ body }) => Response.json(close((body as { nextName: string }).nextName)),
    "GET /groups": () => Response.json({ groups: groupsAs(role) }),
    ...handlers,
  })
  const page = (
    <RouterContext value={router as never}>
      <Page />
    </RouterContext>
  )
  const queryClient = renderInGroup(page, role)
  await pass(50)
  return { ...api, close, queryClient }
}

const question = () => screen.queryByRole("alertdialog", { name: "Encerrar a temporada 2026?" })
const inQuestion = (name: string) => within(question()!).getByRole<HTMLButtonElement>("button", { name })
const nameField = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Nome da próxima temporada" })
const askButton = () => screen.getByRole<HTMLButtonElement>("button", { name: ASK })
const rename = (name: string) => fireEvent.change(nameField(), { target: { value: name } })

/** With the question open, and past the time of a double tap. */
async function ask() {
  fireEvent.click(askButton())
  await pass(600)
}

async function confirm(name = CONFIRM) {
  fireEvent.click(inQuestion(name))
  await pass(50)
}

async function comeBackToTab() {
  await act(() => {
    focusManager.setFocused(false)
    focusManager.setFocused(true)
  })
  await pass(50)
}

describe("the summary", () => {
  test("says who won, who scored the most and what the season had", async () => {
    await open()

    const champion = screen.getByRole("region", { name: "Campeão da temporada" })
    expect(within(champion).getByText("31")).toBeDefined()
    expect(within(champion).getByText("Ana · 31 sessões")).toBeDefined()
    const scorers = screen.getByRole("region", { name: "Artilheiro" })
    expect(within(scorers).getByText("Caio")).toBeDefined()
    expect(within(scorers).getByText("20 gols")).toBeDefined()
    const totals = [...document.querySelectorAll("[data-slot=stat]")].map(({ textContent }) => textContent)
    expect(totals).toEqual(["31sessões", "124partidas", "410gols"])
  })

  test("names everybody who tied, in both titles", async () => {
    await open({
      preview: {
        champions: [standingOf("Ana"), standingOf("Bia")],
        topScorers: [
          { player: identityOf("Caio"), goals: 1 },
          { player: identityOf("Duda"), goals: 1 },
        ],
      },
    })

    const champions = screen.getByRole("region", { name: "Campeões da temporada" })
    expect(within(champions).getByText("Ana e Bia · 31 sessões")).toBeDefined()
    expect(within(screen.getByRole("region", { name: "Artilheiros" })).getAllByText("1 gol")).toHaveLength(2)
  })

  test("without a champion, says only that there is none", async () => {
    await open({ preview: { champions: [], topScorers: [] } })

    expect(screen.getByText("Sem campeão nesta temporada.")).toBeDefined()
    expect(screen.queryByRole("region", { name: /Artilheiro/ })).toBeNull()
  })

  test.each([
    [1, "1 jogo marcado passa para a próxima temporada."],
    [3, "3 jogos marcados passam para a próxima temporada."],
  ])("with %i games to come, warns here and in the question", async (movingSessions, text) => {
    await open({ preview: { movingSessions } })
    expect(screen.getByText(text)).toBeDefined()

    await ask()
    expect(question()!.textContent).toContain(text)
  })

  test("without games to come, warns of nothing", async () => {
    await open()
    await ask()

    expect(document.body.textContent).not.toMatch(/marcado/)
  })
})

describe("who can close", () => {
  test.each(["moderator", "player"] as const)("not the %s, who is led to the ranking", async (role) => {
    const { reads } = await open({ role })

    expect(screen.getByRole("heading", { name: ONLY_ADMIN })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver o ranking" }).getAttribute("href")).toBe(RANKING)
    expect(reads()).toEqual([])
  })

  test("not who lost the role meanwhile, as the API says", async () => {
    const { handlers } = await open()
    handlers[ROUTES.close] = () => refusal(403, "forbidden", "Você não pode fazer isso.")
    handlers["GET /groups"] = () => Response.json({ groups: groupsAs("player") })
    await ask()
    await confirm()

    expect(screen.getByText("Você não pode fazer isso.")).toBeDefined()
    expect(screen.getByRole("heading", { name: ONLY_ADMIN })).toBeDefined()
  })
})

describe("the name of the next season", () => {
  test("starts as the suggestion, and is sent without the spaces around it", async () => {
    const { writes } = await open()
    expect(nameField().value).toBe("2027")

    rename("  Copa de Verão ")
    await ask()
    expect(question()!.textContent).toContain("O ranking zera e a Copa de Verão começa. O ELO continua.")
    await confirm()
    expect(writes()).toEqual([{ route: ROUTES.close, body: { nextName: "Copa de Verão" } }])
  })

  test.each([
    ["   ", "Dá um nome para a temporada."],
    ["x".repeat(41), "O nome da temporada tem no máximo 40 caracteres."],
  ])("%j is refused before the question", async (name, message) => {
    await open()
    rename(name)
    await ask()

    expect(question()).toBeNull()
    expect(screen.getByText(message)).toBeDefined()
    expect(nameField().getAttribute("aria-invalid")).toBe("true")
    expect(document.activeElement).toBe(nameField())

    rename("2027")
    expect(screen.queryByText(message)).toBeNull()
  })

  test("shows in the field what the API refused", async () => {
    await open({
      handlers: {
        [ROUTES.close]: () =>
          Response.json(
            { code: "validation_failed", message: "Dados inválidos.", details: { fields: { nextName: ["Esse nome não dá."] } } },
            { status: 400 }
          ),
      },
    })
    await ask()
    await confirm()
    await pass(300)

    expect(question()).toBeNull()
    expect(screen.getByText("Esse nome não dá.")).toBeDefined()
    expect(nameField().getAttribute("aria-invalid")).toBe("true")
    expect(document.activeElement).toBe(nameField())
  })
})

describe("closing", () => {
  test("says that it cannot be undone, and can be given up", async () => {
    const { writes } = await open()
    await ask()
    expect(question()!.textContent).toContain("Não dá para voltar atrás.")

    fireEvent.click(inQuestion("Voltar"))
    await pass(300)
    expect(question()).toBeNull()
    expect(writes()).toEqual([])
  })

  test("names the new season, leads to the ranking and forgets what was read of the old one", async () => {
    const { queryClient } = await open()
    const ranking = seasonRankingQuery(SLUG, { seasonId: OPEN_ID, includeGuests: false }).queryKey
    queryClient.setQueryData(ranking, rankingOf([standingOf("Ana")]))
    queryClient.setQueryData(seasonsQuery(SLUG).queryKey, [openSeason])
    await ask()
    await confirm()

    expect(screen.getByText("Temporada 2027 aberta.")).toBeDefined()
    expect(router.replace).toHaveBeenCalledWith(RANKING)
    expect(queryClient.getQueryData(groupQuery(SLUG).queryKey)?.season.name).toBe("2027")
    expect(queryClient.getQueryData(ranking)).toBeUndefined()
    expect(queryClient.getQueryData(seasonsQuery(SLUG).queryKey)).toBeUndefined()
  })

  test("is sent once, however many taps it gets", async () => {
    let answer: (response: Response) => void = () => {}
    const { writes, close } = await open({
      handlers: { [ROUTES.close]: () => new Promise<Response>((resolve) => (answer = resolve)) },
    })
    await ask()
    const button = inQuestion(CONFIRM)
    fireEvent.click(button)
    fireEvent.click(button)
    await pass(50)
    fireEvent.click(button)
    await pass(50)
    expect(writes()).toHaveLength(1)
    expect(button.getAttribute("aria-busy")).toBe("true")

    answer(Response.json(close("2027")))
    await pass(50)
    fireEvent.click(button)
    await pass(50)
    expect(writes()).toHaveLength(1)
  })

  test("is not done in the name of another account that signed in meanwhile", async () => {
    const { writes } = await open()
    await ask()
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    await confirm()

    expect(screen.getByText("Outra conta entrou neste navegador. A temporada não foi encerrada.")).toBeDefined()
    expect(writes()).toEqual([])
  })

  test("does not take the second tap of a double one as the answer to the question", async () => {
    const { writes } = await open()
    fireEvent.click(askButton())
    await pass(100)
    fireEvent.click(inQuestion(CONFIRM))
    await pass(50)

    expect(writes()).toEqual([])
  })
})

describe("when it is blocked", () => {
  test.each([
    ["session_in_progress", "Tem jogo rolando. Encerre a sessão antes."],
    ["season_without_sessions", "Esta temporada ainda não tem jogo encerrado."],
  ] as const)("by %s, the action is off and is described by the reason", async (blockedBy, reason) => {
    await open({ preview: { blockedBy } })

    const description = document.getElementById(askButton().getAttribute("aria-describedby") ?? "")
    expect(description?.textContent).toBe(reason)
    expect(askButton().getAttribute("aria-disabled")).toBe("true")
    await ask()
    fireEvent.submit(nameField().form!)
    await pass(50)
    expect(question()).toBeNull()
  })

  test.each([
    ["session_in_progress", "Tem um jogo rolando agora.", "Tem jogo rolando. Encerre a sessão antes."],
    ["season_without_sessions", "Nenhum jogo encerrado aqui.", "Esta temporada ainda não tem jogo encerrado."],
  ] as const)("only on closing, by %s, says so and reads the summary again", async (code, message, reason) => {
    const { handlers, reads } = await open()
    handlers[ROUTES.close] = () => {
      handlers[ROUTES.preview] = () => Response.json(previewOf({ blockedBy: code }))
      return refusal(409, code, message)
    }
    await ask()
    await confirm()
    await pass(300)

    expect(screen.getByText(message)).toBeDefined()
    expect(question()).toBeNull()
    expect(screen.getByText(reason)).toBeDefined()
    expect(reads().filter(({ route }) => route === ROUTES.preview)).toHaveLength(2)
  })
})

describe("a season that is already closed", () => {
  test("is told, and leads to the ranking", async () => {
    const closed = () => refusal(409, "season_already_closed", "Esta temporada já foi encerrada.")
    await open({ handlers: { [ROUTES.preview]: closed } })

    expect(screen.getByRole("heading", { name: "Esta temporada já foi encerrada." })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver o ranking" }).getAttribute("href")).toBe(RANKING)
    expect(screen.queryByRole("button", { name: ASK })).toBeNull()
  })

  test("by somebody else, takes the place of the summary on the next read", async () => {
    const { close } = await open()
    close("Copa")
    await comeBackToTab()

    expect(screen.getByRole("heading", { name: "Esta temporada já foi encerrada." })).toBeDefined()
  })
})

describe("without an answer", () => {
  const busy = () => refusal(503, "seasons_busy", "Muita coisa mudando na temporada agora. Tenta de novo.")

  test.each([
    ["the connection drops", offline],
    ["the API is busy", busy],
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
