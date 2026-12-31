import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  ana,
  black,
  button,
  caio,
  enzo,
  gil,
  hear,
  leaving,
  pass,
  queueTeamMissing,
  red,
  rotated,
  ROUTES,
  session,
  SETTLED_MS,
  tap,
  teams,
  twoTeams,
  withNewTeam,
  yellow,
} from "../../../../../../../../features/sessions/next-match-test-support"
import { nextMatchOf } from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const START = "Começar a partida 2"
const CONFIRM = "Confirmar quem sai"
const FORM = "Formar Time Azul com a fila"

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(next: NextMatch = nextMatchOf(), fields: Partial<Session> = {}, role: GroupRole = "admin") {
  const api = stubApi({
    [ROUTES.session]: () => Response.json({ ...session, ...fields }),
    [ROUTES.next]: () => Response.json(next),
  })
  const queryClient = renderInGroup(<Page />, role)
  await pass(SETTLED_MS + 50)
  return { ...api, queryClient }
}

const start = () => button(START)
const isOff = (element: HTMLElement) => element.getAttribute("aria-disabled") === "true"
const reasonOf = (element: HTMLElement) =>
  document.getElementById(element.getAttribute("aria-describedby") ?? "")?.textContent
const box = (name: string) => screen.getByRole("checkbox", { name })

describe("who leaves the team that receives the queue", () => {
  test("the admin chooses exactly as many as leave, and then the match can start", async () => {
    const api = await open(leaving(), twoTeams)
    expect(screen.getByRole("heading", { name: "Entra no Time Amarelo: 1 da fila" })).toBeDefined()
    expect(screen.getByRole("heading", { name: "Quem sai? Escolha 1" })).toBeDefined()
    expect([isOff(start()), reasonOf(start())]).toEqual([true, "Escolha quem sai"])
    expect(isOff(button(CONFIRM))).toBe(true)

    fireEvent.click(box("Ana"))
    fireEvent.click(box("Bia"))
    expect(isOff(button(CONFIRM))).toBe(true)
    fireEvent.click(box("Bia"))
    api.handlers[ROUTES.rotate] = () => {
      const entered = { ...twoTeams, teams: [{ ...yellow, players: [enzo] }, red], queue: [ana] }
      api.handlers[ROUTES.session] = () => Response.json({ ...session, ...entered })
      return Response.json(rotated)
    }
    button(CONFIRM).focus()
    fireEvent.click(button(CONFIRM))
    fireEvent.click(button(CONFIRM))
    await pass(50)

    expect(api.writes()).toEqual([{ route: ROUTES.rotate, body: { leavingPlayerIds: [ana.id], enteringPlayerIds: [enzo.id] } }])
    expect(screen.getByText("Rodízio feito.")).toBeDefined()
    expect(screen.queryByRole("alert")?.textContent).toBeUndefined()
    expect(isOff(start())).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  test("the moderator sees who enters, and that only the admin chooses", async () => {
    await open(leaving(), twoTeams, "moderator")

    expect(screen.getByText("Enzo")).toBeDefined()
    expect(screen.getAllByText("Só o admin escolhe quem sai").length).toBeGreaterThan(0)
    expect(screen.queryByRole("checkbox")).toBeNull()
    expect(screen.queryByRole("button", { name: CONFIRM })).toBeNull()
    expect(isOff(start())).toBe(true)
  })

  test("a count that changed is told next to the list, which keeps what was marked", async () => {
    const api = await open(leaving(), twoTeams)
    api.handlers[ROUTES.rotate] = () => refusal(409, "wrong_leaving_count", "Escolha 2 para sair.")
    fireEvent.click(box("Ana"))
    await tap(CONFIRM)

    expect(screen.getByText("Escolha 2 para sair.")).toBeDefined()
    expect(box("Ana").getAttribute("aria-checked")).toBe("true")
  })

  test("a choice that another admin already made is told, after the list is gone", async () => {
    const api = await open(leaving(), twoTeams)
    api.handlers[ROUTES.rotate] = () => {
      api.handlers[ROUTES.next] = () => Response.json(rotated)
      return refusal(409, "rotation_already_applied", "O rodízio dessa partida já foi feito.")
    }
    fireEvent.click(box("Ana"))
    await tap(CONFIRM)

    expect(screen.getByText("O rodízio dessa partida já foi feito.")).toBeDefined()
    expect(screen.queryByRole("checkbox")).toBeNull()
    expect(isOff(start())).toBe(false)
  })

  test("a correction that changed the team meanwhile is told, and nobody stays marked", async () => {
    const api = await open(leaving(), twoTeams)
    api.handlers[ROUTES.rotate] = () => {
      api.handlers[ROUTES.next] = () => Response.json(leaving({ team: red, canLeave: [caio] }))
      const reason = "Escolha só quem está no time que recebe a fila."
      const details = { fields: { leavingPlayerIds: [reason] } }
      return Response.json({ code: "invalid_match_request", message: reason, details }, { status: 400 })
    }
    fireEvent.click(box("Ana"))
    await tap(CONFIRM)
    await pass(50)

    expect(screen.getByText(/O time que recebe a fila mudou\./)).toBeDefined()
    expect(screen.queryByText(/Escolha só quem está/)).toBeNull()
    expect(screen.getByRole("heading", { name: "Entra no Time Vermelho: 1 da fila" })).toBeDefined()
    api.handlers[ROUTES.next] = () => Response.json(leaving())
    await hear()
    expect(box("Ana").getAttribute("aria-checked")).toBe("false")
  })
})

describe("in a draw, the team that receives the queue", () => {
  const pressed = (name: string) =>
    within(screen.getByRole("group", { name: "Em qual time a fila entra?" }))
      .getByRole("button", { name })
      .getAttribute("aria-pressed")

  test.each(["admin", "moderator"] as const)("is chosen by the %s, who can change it", async (role) => {
    const api = await open(queueTeamMissing, twoTeams, role)
    expect([isOff(start()), reasonOf(start())]).toEqual([true, "Escolha em qual time a fila entra"])
    const chosen = leaving({ team: red, canChangeTeam: true })
    api.handlers[ROUTES.queueTeam] = () => {
      api.handlers[ROUTES.next] = () => Response.json(chosen)
      return Response.json(chosen)
    }
    await tap("Time Vermelho")
    expect(pressed("Time Vermelho")).toBe("true")
    expect(screen.queryByRole("alert")).toBeNull()

    await tap("Time Vermelho")
    await tap("Time Amarelo")
    expect(api.writes()).toEqual([
      { route: ROUTES.queueTeam, body: { teamId: red.id, currentTeamId: null } },
      { route: ROUTES.queueTeam, body: { teamId: yellow.id, currentTeamId: red.id } },
    ])
  })
})

describe("the queue", () => {
  test("with three teams, is only read, with how it gets in", async () => {
    await open(nextMatchOf({ queue: [enzo, gil] }))

    const section = within(screen.getByRole("heading", { name: "Na fila" }).closest("section")!)
    expect(section.getByText("A fila entra por substituição ou formando um time novo.")).toBeDefined()
    expect(section.getAllByRole("listitem")).toHaveLength(2)
    expect(section.queryByRole("button")).toBeNull()
  })

  test("comes before the changes in who plays, as do the teams that wait", async () => {
    await open(nextMatchOf({ queue: [enzo, gil] }))
    const isBefore = (one: HTMLElement, other: HTMLElement) =>
      Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)
    const change = button("Substituir jogador")

    expect(isBefore(screen.getByRole("heading", { name: "Na fila" }), change)).toBe(true)
    expect(isBefore(screen.getByText("Aguardando"), change)).toBe(true)
  })

  test("what opened a sheet does not take the second tap of the one that closed it", async () => {
    await open(nextMatchOf({ queue: [enzo, gil] }))
    await tap("Substituir jogador")
    await pass(SETTLED_MS)
    fireEvent.click(button("Fechar"), { detail: 1 })
    await pass(300)
    fireEvent.click(button("Substituir jogador"), { detail: 1 })
    await pass(SETTLED_MS)

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  test.each(["admin", "moderator"] as const)("the %s makes a team of it, in another color", async (role) => {
    const api = await open(withNewTeam(), {}, role)
    await tap(FORM)
    const sheet = within(screen.getByRole("dialog", { name: FORM }))
    expect(sheet.getByText("Os 2 primeiros da fila viram um time. Os times de agora não mudam.")).toBeDefined()
    await tap("Branco")
    await pass(SETTLED_MS)

    const white = { id: "44444444-4444-4444-8444-000000000004", name: "Time Branco", colorName: "Branco", colorHex: "#FFFFFF" }
    const formed = nextMatchOf({ waitingTeams: [yellow, white] })
    api.handlers[ROUTES.formTeam] = () => {
      api.handlers[ROUTES.next] = () => Response.json(formed)
      api.handlers[ROUTES.session] = () =>
        Response.json({ ...session, teams: [...teams, { ...white, position: 4, players: [enzo, gil] }] })
      return Response.json(formed)
    }
    fireEvent.click(button("Formar Time Branco"))
    fireEvent.click(button("Formar Time Branco"))
    await pass(300)

    expect(api.writes()).toEqual([
      { route: ROUTES.formTeam, body: { vest: { name: "Branco", hex: "#FFFFFF" }, position: 4, enteringPlayerIds: [enzo.id, gil.id] } },
    ])
    expect(screen.getByText("Time Branco formado. Joga depois do Time Amarelo.")).toBeDefined()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByText(/Outra pessoa/)).toBeNull()
  })

  describe("that makes the third team", () => {
    const pair: Partial<Session> = { teams: [yellow, red], queue: [enzo, gil] }
    const offer = { ...withNewTeam().newTeam!, position: 3, vest: { name: "Preto", hex: "#1C1426" } }
    const upcoming = nextMatchOf({
      suggestion: { teamA: yellow, teamB: red, reason: "same_teams" },
      waitingTeams: [],
      queue: [enzo, gil],
      newTeam: offer,
    })
    const formed = nextMatchOf()
    const formWith = async (answer: () => Response | Promise<Response>, crew = red.players) => {
      const api = await open(upcoming, pair)
      api.handlers[ROUTES.formTeam] = () => {
        api.handlers[ROUTES.next] = () => Response.json(formed)
        const now = [yellow, { ...red, players: crew }, { ...black, players: [enzo, gil] }]
        api.handlers[ROUTES.session] = () => Response.json({ ...session, teams: now })
        return answer()
      }
      await tap("Formar Time Preto com a fila")
      await pass(SETTLED_MS)
      await tap("Formar Time Preto")
      await pass(300)
    }
    const notice = () => screen.queryByRole("alert")?.textContent

    test("tells nothing else to who made it, whose team plays next", async () => {
      await formWith(() => Response.json(formed))

      expect(screen.getByText("Time Preto formado.")).toBeDefined()
      expect(notice()).toBeUndefined()
    })

    test("tells what somebody else changed meanwhile", async () => {
      await formWith(() => Response.json(formed), [caio, ana])

      expect(notice()).toBe("O Time Vermelho mudou. Confira antes de continuar.")
    })

    test("tells what changed when the try got no answer", async () => {
      await formWith(() => Promise.reject(new TypeError("Failed to fetch")))

      expect(notice()).toContain("A sugestão mudou.")
    })
  })

  test.each([
    ["a color that is taken keeps the sheet", "vest_already_taken", "Essa cor já é do Time Preto.", true],
    ["a queue that got short closes it", "queue_too_short", "A fila ainda não completa um time.", false],
  ])("%s, and the reason is told", async (_, code, message, isOpen) => {
    const api = await open(withNewTeam())
    api.handlers[ROUTES.formTeam] = () => refusal(409, code, message)
    await tap(FORM)
    await pass(SETTLED_MS)
    await tap("Formar Time Azul")
    await pass(300)

    expect(screen.getByText(message)).toBeDefined()
    expect(screen.queryByRole("dialog") !== null).toBe(isOpen)
  })
})
