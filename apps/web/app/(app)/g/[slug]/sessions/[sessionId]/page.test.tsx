import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import { currentOf, sessionOf, SESSIONS_PATH } from "../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const session = sessionOf()
const GET = `GET ${SESSIONS_PATH}/${session.id}`
const CANCEL = `POST ${SESSIONS_PATH}/${session.id}/cancel`
const CURRENT_KEY = ["groups", SLUG, "sessions", "current"]

beforeEach(() => {
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function render(answer: () => Response | Promise<Response>, role: GroupRole = "admin") {
  const api = stubApi({ [GET]: answer })
  const queryClient = renderInGroup(<Page />, role)
  return { api, queryClient }
}

async function open(fields: Partial<Session> = {}, role?: GroupRole) {
  const rendered = render(() => Response.json({ ...session, ...fields }), role)
  await screen.findByText("Terça, 10/11")
  return rendered
}

const cancelButton = () => screen.queryByRole("button", { name: "Cancelar o jogo" })
const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent

async function askToCancel() {
  const button = screen.getByRole("button", { name: "Cancelar o jogo" })
  button.focus()
  fireEvent.click(button)
  return within(await screen.findByRole("alertdialog", { name: "Cancelar o jogo de terça?" }))
}

describe("what the game shows", () => {
  test("when and where, with the way there", async () => {
    await open()

    expect(screen.getByText("20h")).toBeDefined()
    expect(screen.getByText("Arena Vila Madalena")).toBeDefined()
    expect(screen.getByText("Rua Girassol, 584")).toBeDefined()
    const wayThere = screen.getByRole("link", { name: "Como chegar" })
    expect([wayThere.getAttribute("href"), wayThere.getAttribute("rel")]).toEqual([
      "https://maps.app.goo.gl/7kQ2",
      "noopener noreferrer",
    ])
  })

  test("a court without a name, an address nor a link", async () => {
    await open({ venue: { ...session.venue, name: null, address: null, mapsUrl: null } })

    expect(screen.getByText("Quadra sem nome")).toBeDefined()
    expect(screen.queryByRole("link", { name: "Como chegar" })).toBeNull()
  })

  test("the settings that the game copied", async () => {
    await open()

    const rows = screen.getAllByRole("term").map((term) => [term.textContent, term.nextElementSibling?.textContent])
    expect(rows).toEqual([
      ["Partidas planejadas", "6"],
      ["Duração do jogo", "75 min"],
      ["Duração da partida", "10 min"],
      ["Tempo de troca", "2 min"],
      ["Jogadores de linha por time", "5"],
      ["Máximo de times", "3"],
      ["Como funciona o gol", "Um por time"],
      ["Quem fica depois da 2ª partida", "Vencedor fica"],
      ["Quem sobra", "Só substituição"],
      ["Modo do sorteio", "Equilibrado"],
      ["Marcar assistência", "Desligado"],
      ["Fator K", "32"],
    ])
  })

  test("the time between matches when it is off", async () => {
    await open({ config: { ...session.config, changeoverEnabled: false } })

    expect(valueOf("Tempo de troca")).toBe("Desligado")
  })

  test("stays in the tab Jogo", async () => {
    await open()

    expect(screen.getByRole("heading", { level: 1, name: "Jogo" })).toBeDefined()
    expect(screen.getByRole("link", { name: "Jogo" }).getAttribute("aria-current")).toBe("page")
  })
})

describe("RN-142: who can cancel, and until when", () => {
  test.each([
    ["owner", "preparing", true],
    ["admin", "preparing", true],
    ["admin", "drawn", true],
    ["moderator", "preparing", false],
    ["player", "preparing", false],
    ["admin", "in_progress", false],
    ["admin", "closed", false],
    ["admin", "canceled", false],
  ] as const)("the %s of a game that is %s: %s", async (role, status, canCancel) => {
    await open({ status }, role)

    expect(cancelButton() !== null).toBe(canCancel)
  })
})

describe("canceling", () => {
  test("only after the confirmation", async () => {
    const { api, queryClient } = await open()
    queryClient.setQueryData(CURRENT_KEY, currentOf({ session }))
    api.handlers[CANCEL] = () => Response.json({ ...session, status: "canceled" })
    const dialog = await askToCancel()
    expect(dialog.getByText("O jogo sai da agenda. Ninguém perde nada.")).toBeDefined()
    expect(api.writes()).toEqual([])
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))

    expect(await screen.findByText("Este jogo foi cancelado.")).toBeDefined()
    expect(await screen.findByText("Jogo cancelado.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([CANCEL])
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(cancelButton()).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
    // Or the tab Jogo would lead back here.
    expect(queryClient.getQueryData(CURRENT_KEY)).toBeUndefined()
  })

  test("giving up changes nothing, and gives the focus back", async () => {
    const { api } = await open()
    const dialog = await askToCancel()
    fireEvent.click(dialog.getByRole("button", { name: "Voltar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(cancelButton()))
    expect(api.writes()).toEqual([])
  })

  test("a failure stays in the question, to try again", async () => {
    const { api } = await open()
    const busy = "Muita gente mexendo neste jogo agora. Tenta de novo."
    api.handlers[CANCEL] = () => refusal(503, "session_busy", busy)
    const dialog = await askToCancel()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))
    expect((await dialog.findByRole("alert")).textContent).toBe(busy)

    api.handlers[CANCEL] = () => Response.json({ ...session, status: "canceled" })
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))
    expect(await screen.findByText("Este jogo foi cancelado.")).toBeDefined()
  })

  test("a game that started on another device is refused, and the screen reads it again", async () => {
    const { api } = await open()
    api.handlers[CANCEL] = () => refusal(409, "session_already_started", "O jogo já começou.")
    const dialog = await askToCancel()
    api.handlers[GET] = () => Response.json({ ...session, status: "in_progress" })
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))

    expect(await screen.findByText("O jogo já começou.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(cancelButton()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
  })
})

describe("the other states", () => {
  test("a canceled game says so", async () => {
    await open({ status: "canceled" }, "player")

    expect(screen.getByRole("status").textContent).toContain("Este jogo foi cancelado.")
  })

  test("a game that is not of this group is not found", async () => {
    render(() => refusal(404, "not_found", "Não encontramos."))

    expect(await screen.findByRole("heading", { level: 2, name: "Não encontramos esse jogo." })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ir para a aba Jogo" }).getAttribute("href")).toBe(`/g/${SLUG}/game`)
  })

  test("says that it is loading", async () => {
    render(() => new Promise(() => {}))

    expect(await screen.findByRole("status", { name: "Carregando o jogo" })).toBeDefined()
  })

  test("offers a new try when it cannot be read", async () => {
    const { api } = render(() => refusal(403, "forbidden", "Você não pode fazer isso."))
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET] = () => Response.json(session)
    fireEvent.click(retry)

    expect(await screen.findByText("Terça, 10/11")).toBeDefined()
  })
})
