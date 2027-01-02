import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { focusManager } from "@tanstack/react-query"
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { OTHER_SESSION } from "../../../../../../../features/access/test-support"
import { groupQuery } from "../../../../../../../features/group-shell/group-queries"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, SLUG } from "../../../../../../../features/players/test-support"
import { seasonRankingQuery, seasonsQuery } from "../../../../../../../features/seasons/season-queries"
import {
  ask,
  ASK,
  askButton,
  comeBackToTab,
  confirm,
  CONFIRM,
  inQuestion,
  nameField,
  openClosing,
  question,
  RANKING,
  rename,
  type Opening,
} from "../../../../../../../features/seasons/closing-test-support"
import {
  openSeason,
  previewOf,
  rankingOf,
  SEASON_ROUTES as ROUTES,
  standingOf,
} from "../../../../../../../features/seasons/test-support"
import { pass } from "../../../../../../../features/sessions/next-match-test-support"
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

const ONLY_ADMIN = "Só quem é admin encerra a temporada."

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

describe("the summary", () => {
  test("says who won, who scored the most and what the season had", async () => {
    await open()

    const champion = screen.getByRole("region", { name: "Campeão da temporada" })
    expect(within(champion).getByText("31")).toBeDefined()
    expect(within(champion).getByText("Ana · 31 sessões")).toBeDefined()
    expect(champion.querySelector("[data-slot=emblem]")?.textContent).toContain("1º")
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
    const ranking = seasonRankingQuery(SLUG, { asked: null, includeGuests: false }).queryKey
    queryClient.setQueryData(ranking, { seasons: [openSeason], season: openSeason, ranking: rankingOf([standingOf("Ana")]) })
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
