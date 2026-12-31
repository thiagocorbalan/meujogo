import { expectChangeNotice } from "../access/test-support"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { authClient } from "../../lib/auth-client"
import { RACHA, SESSION } from "../group-shell/testing"
import { refusal } from "../players/test-support"
import {
  address,
  button,
  choosePlayer,
  DUDU,
  expired,
  GROUP,
  INVITE,
  INVITED,
  JOIN,
  joins,
  lostAnswer,
  MARCAO,
  member,
  memberWithoutPlayer,
  openInvite,
  OPTIONS,
  pending,
  REQUESTS,
  row,
  RULES,
  sheet,
  unavailable,
  visitor,
  WAIT,
  waitForAddress,
} from "./testing"

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const HOME = `/g/${RACHA}`
const CLAIMED = "Alguém acabou de escolher esse nome. Escolhe outro ou fala com o organizador."

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("CA1: a link that does not open", () => {
  test("expired, replaced or unknown, says so without naming the group", async () => {
    openInvite({ handlers: { [OPTIONS]: expired } })

    expect(await screen.findByRole("heading", { name: "Convite expirado, peça um novo ao organizador" })).toBeDefined()
    expect(document.body.textContent).not.toContain(INVITED.name)
  })

  test("of a suspended or closed group says only that it is unavailable", async () => {
    const { api } = openInvite({ handlers: { [OPTIONS]: unavailable } })

    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
    expect(api.reads().map(({ route }) => route)).not.toContain(REQUESTS)
  })

  test("still leads to the requests of the person", async () => {
    const requests = [{ groupId: GROUP.id, status: "pending", group: INVITED }]
    openInvite({ handlers: { [OPTIONS]: expired, [REQUESTS]: () => Response.json({ requests }) } })

    const link = await screen.findByRole("link", { name: /Racha do Bolinha.*Pendente/ })
    expect(link.getAttribute("href")).toBe(WAIT)
  })

  test("says that the requests are being read, and lets a failure be tried again", async () => {
    const requests = [{ groupId: GROUP.id, status: "declined", group: INVITED }]
    let fail: () => void = () => {}
    const { api } = openInvite({
      handlers: {
        [OPTIONS]: expired,
        [REQUESTS]: () => new Promise((resolve) => (fail = () => resolve(new Response(null, { status: 400 })))),
      },
    })
    expect(await screen.findByRole("status", { name: "Carregando seus pedidos" })).toBeDefined()

    act(() => fail())
    expect(await screen.findByText("Não deu para carregar seus pedidos.")).toBeDefined()
    api.handlers[REQUESTS] = () => Response.json({ requests })
    fireEvent.click(button("Tentar de novo"))

    expect(await screen.findByRole("link", { name: /Racha do Bolinha.*Recusado/ })).toBeDefined()
  })

  test("does not fall back on an old situation when it cannot be read", async () => {
    const { queryClient } = openInvite({ address: "/outra", handlers: { [OPTIONS]: () => new Response(null, { status: 400 }) } })
    await screen.findByText("Outra tela")
    queryClient.setQueryData(["invite-options", INVITE.slice("/invite/".length)], pending)
    window.history.pushState(null, "", INVITE)
    window.dispatchEvent(new PopStateEvent("popstate"))

    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeDefined()
    expect(address()).toBe(INVITE)
  })

  test("shows the failure of the network and reads again on request", async () => {
    const { api, server } = openInvite({ handlers: { [OPTIONS]: () => refusal(429, "too_many_requests", "Calma.") } })
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }))
    api.handlers[OPTIONS] = () => Response.json(server.options)
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }))

    expect(await row("Dudu")).toBeDefined()
  })
})

describe("CA4: who is already in", () => {
  test("a member with a player goes straight to the group, already in the list", async () => {
    const { server, queryClient } = openInvite({ options: member })
    server.groups = [GROUP]
    queryClient.setQueryData(["groups", RACHA], null)

    await waitForAddress(HOME)
    expect(queryClient.getQueryData<{ groups: unknown[] }>(["access"])?.groups).toHaveLength(1)
    expect(queryClient.getQueryData(["groups", RACHA])).toBeUndefined()
  })

  test("a member without a player chooses and enters, with nothing else to accept", async () => {
    const { api } = openInvite({ options: memberWithoutPlayer })

    await choosePlayer("Dudu")

    await waitForAddress(HOME)
    expect(joins(api)).toEqual([{ choice: { kind: "existing", playerId: DUDU.id } }])
  })

  test("who has a request waiting goes to the wait", async () => {
    openInvite({ options: pending })

    await waitForAddress(WAIT)
  })
})

describe("the choice", () => {
  test("lists only what the invite tells, and marks the row being confirmed", async () => {
    openInvite()

    expect((await row("Dudu")).textContent).toContain("Eduardo Lima · Linha")
    expect((await row("Marcão")).textContent).toContain("Goleiro")
    expect(screen.getByRole("banner").textContent).toBe("Racha do BolinhaConvite")
    fireEvent.click(await row("Dudu"))
    await sheet("Dudu")

    expect(screen.getByText("Eduardo Lima · Linha", { selector: "button *" }).closest("button")?.getAttribute("aria-current")).toBe("true")
  })

  test("offers only who is new when everybody has an account", async () => {
    openInvite({ options: visitor(null, []) })

    await row("Sou novo")
    expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(1)
    expect(screen.queryByText(/já cadastrou a turma/)).toBeNull()
  })

  test("asks the position of who is new", async () => {
    const { api } = openInvite()
    fireEvent.click(await row("Sou novo"))
    const question = await sheet("Sou novo")
    expect(question.getByRole<HTMLButtonElement>("button", { name: "Continuar" }).disabled).toBe(true)

    fireEvent.click(question.getByRole("button", { name: "Goleiro" }))
    fireEvent.click(question.getByRole("button", { name: "Continuar" }))

    await waitForAddress(HOME)
    expect(joins(api)).toEqual([{ choice: { kind: "new", position: "goalkeeper" } }])
  })

  test("never turns a name into HTML", async () => {
    openInvite({ options: visitor(null, [{ ...DUDU, nickname: null, name: "<img src=x>" }]) })

    expect(await screen.findByText("<img src=x>")).toBeDefined()
    expect(document.querySelector("img")).toBeNull()
  })

  test("two taps send it once", async () => {
    const { api } = openInvite({ handlers: { [JOIN]: () => new Promise(() => {}) } })
    fireEvent.click(await row("Dudu"))
    const confirm = (await sheet("Dudu")).getByRole("button", { name: "Sou eu, continuar" })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => expect(joins(api)).toHaveLength(1))
  })
})

describe("when sending fails", () => {
  test("CA2: a player taken in the meantime gives a notice and a new list", async () => {
    const { server } = openInvite({
      handlers: {
        [JOIN]: () => {
          server.options = visitor(null, [MARCAO])
          return refusal(409, "player_already_claimed", CLAIMED)
        },
      },
    })

    await choosePlayer("Dudu")

    expect(await screen.findByText(CLAIMED)).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(await row("Marcão")).toBeDefined()
    expect(screen.queryByRole("button", { name: /^Dudu/ })).toBeNull()
  })

  test("a lost answer that had been written goes on to where the person belongs", async () => {
    const { server, api } = openInvite({
      handlers: {
        [JOIN]: () => {
          server.options = pending
          return lostAnswer()
        },
      },
    })

    await choosePlayer("Dudu")

    await waitForAddress(WAIT)
    expect(joins(api)).toHaveLength(1)
  })

  test("a busy group keeps the sheet open to try again", async () => {
    const { api } = openInvite({ handlers: { [JOIN]: () => refusal(503, "invite_busy", "Muita gente entrando agora. Tenta de novo.") } })
    await choosePlayer("Dudu")
    const confirmation = await sheet("Dudu")

    expect((await confirmation.findByRole("alert")).textContent).toBe("Muita gente entrando agora. Tenta de novo.")
    api.handlers[JOIN] = () => Response.json({ status: "pending", groupId: GROUP.id })
    fireEvent.click(confirmation.getByRole("button", { name: "Sou eu, continuar" }))

    await waitForAddress(WAIT)
  })

  test("rules written in the meantime are read before entering", async () => {
    const { server } = openInvite({
      handlers: {
        [JOIN]: () => {
          server.options = visitor(RULES)
          return refusal(409, "rules_changed", "As regras do grupo mudaram.")
        },
      },
    })

    await choosePlayer("Dudu")

    expect(await screen.findByText("Chegar cedo.")).toBeDefined()
    expect(address()).toBe(`${INVITE}/rules`)
  })

  test("a link replaced in the meantime shows it expired", async () => {
    const { api } = openInvite({ handlers: { [JOIN]: expired } })
    await row("Dudu")
    api.handlers[OPTIONS] = expired
    await choosePlayer("Dudu")

    const notice = await screen.findByRole("alert")
    expect(within(notice).getByRole("heading", { name: /^Convite expirado/ })).toBeDefined()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
  })

  test("a session that ended goes to the sign-in, which comes back", async () => {
    openInvite({ handlers: { [JOIN]: () => refusal(401, "unauthenticated", "Entre na sua conta.") } })
    await row("Dudu")
    // The check before the write still finds the session.
    vi.mocked(authClient.getSession).mockResolvedValueOnce({ data: SESSION, error: null }).mockResolvedValue({ data: null, error: null })
    await choosePlayer("Dudu")

    await waitForAddress(`/sign-in?invite=${INVITE.slice("/invite/".length)}`)
  })

  test("an account changed in another tab sends nothing and starts over", async () => {
    const { api } = openInvite()
    await row("Dudu")
    const other = { ...SESSION, user: { ...SESSION.user, id: "u2", email: "bia@email.com" } }
    vi.mocked(authClient.getSession).mockResolvedValue({ data: other, error: null })
    await choosePlayer("Dudu")

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(await row("Dudu")).toBeDefined()
    await expectChangeNotice("A entrada no grupo não foi enviada.")
    expect(joins(api)).toEqual([])
    expect(address()).toBe(INVITE)
  })
})

describe("CA6: an account without a name", () => {
  const field = () => screen.findByRole<HTMLInputElement>("textbox", { name: "Como te chamam?" })

  test("answers it before seeing the list", async () => {
    const { api } = openInvite({ name: null })
    const input = await field()
    expect(screen.queryByText("Qual desses é você?")).toBeNull()

    fireEvent.change(input, { target: { value: "Digão" } })
    fireEvent.click(button("Continuar"))

    expect(await row("Dudu")).toBeDefined()
    expect(api.writes()).toEqual([{ route: "PATCH /me", body: { name: "Digão" } }])
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  test("is not written with the account of another tab", async () => {
    const { api } = openInvite({ name: null })
    const input = await field()
    const other = { ...SESSION, user: { ...SESSION.user, id: "u2", email: "bia@email.com" } }
    vi.mocked(authClient.getSession).mockResolvedValue({ data: other, error: null })
    fireEvent.change(input, { target: { value: "Digão" } })
    fireEvent.click(button("Continuar"))

    await expectChangeNotice("O nome não foi salvo.")
    expect(api.writes()).toEqual([])
    expect((await field()).value).toBe("")
  })

  test("is not asked again by a reading from before the answer", async () => {
    const { api, queryClient } = openInvite({ name: null })
    const input = await field()
    let answerOld: () => void = () => {}
    const old = api.handlers["GET /me"]?.({ route: "GET /me", body: undefined })
    api.handlers["GET /me"] = () => new Promise((resolve) => (answerOld = () => resolve(old as Response)))
    void queryClient.invalidateQueries({ queryKey: ["me"] })
    await waitFor(() => expect(api.reads().filter(({ route }) => route === "GET /me")).toHaveLength(2))
    fireEvent.change(input, { target: { value: "Digão" } })
    fireEvent.click(button("Continuar"))
    await row("Dudu")

    await act(async () => answerOld())

    expect(await row("Dudu")).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  test.each([
    ["   ", "Escreva como te chamam."],
    ["a".repeat(61), "O nome tem no máximo 60 caracteres."],
  ])("CA7: refuses %j in the field", async (typed, message) => {
    const { api } = openInvite({ name: null })
    const input = await field()
    fireEvent.change(input, { target: { value: typed } })
    fireEvent.click(button("Continuar"))

    const error = screen.getByRole("alert")
    expect(error.textContent).toBe(message)
    expect(input.getAttribute("aria-describedby")).toBe(error.id)
    expect(document.activeElement).toBe(input)
    expect(api.writes()).toEqual([])
  })

  test("accepts exactly 60 characters", async () => {
    openInvite({ name: null })
    fireEvent.change(await field(), { target: { value: "a".repeat(60) } })
    fireEvent.click(button("Continuar"))

    expect(await row("Dudu")).toBeDefined()
  })

  test("says that it could not save, and keeps what was typed", async () => {
    openInvite({ name: null, handlers: { "PATCH /me": lostAnswer } })
    const input = await field()
    fireEvent.change(input, { target: { value: "Digão" } })
    fireEvent.click(button("Continuar"))

    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para salvar. Tenta de novo.")
    expect(input.value).toBe("Digão")
  })

  test("a long name from Google is not asked about", async () => {
    openInvite({ name: "R".repeat(90) })

    expect(await row("Dudu")).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  test("is asked when the API misses the name on the way in", async () => {
    const { server } = openInvite({
      handlers: {
        [JOIN]: () => {
          server.name = null
          return refusal(409, "account_name_required", "Diga como te chamam.")
        },
      },
    })
    await choosePlayer("Dudu")

    expect(await field()).toBeDefined()
  })
})
