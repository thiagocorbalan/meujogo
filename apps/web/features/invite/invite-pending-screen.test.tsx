import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { authClient } from "../../lib/auth-client"
import { RACHA, SESSION } from "../group-shell/testing"
import {
  button,
  expired,
  GROUP,
  GROUP_OF_LINK,
  INVITE,
  INVITED,
  lostAnswer,
  openInvite,
  OPTIONS,
  pending,
  REQUESTS,
  row,
  unavailable,
  WAIT,
  waitForAddress,
} from "./testing"

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const answer = (status: "pending" | "declined") => () =>
  Response.json({ requests: [{ groupId: GROUP.id, status, group: INVITED }] })

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const waiting = () => screen.findByRole("heading", { name: "Falta o organizador aprovar" })

describe("a request that waits", () => {
  test("says so, even after the link was replaced", async () => {
    const { api } = openInvite({ address: WAIT, handlers: { [REQUESTS]: answer("pending"), [OPTIONS]: expired } })

    expect(await waiting()).toBeDefined()
    expect(screen.getByText(/^Seu pedido para entrar no Racha do Bolinha foi enviado\./)).toBeDefined()
    expect(screen.getByText("Pendente")).toBeDefined()
    expect(screen.queryByRole("button", { name: "Voltar" })).toBeNull()
    expect(button("Sair")).toBeDefined()
    expect(api.reads().map(({ route }) => route)).not.toContain(OPTIONS)
  })

  test("looks again on request, and opens the group once approved", async () => {
    const { api, server } = openInvite({ address: WAIT, handlers: { [REQUESTS]: answer("pending") } })
    await waiting()
    fireEvent.click(button("Ver se já aprovaram"))
    expect(await screen.findByText("Ainda falta o organizador aprovar.")).toBeDefined()

    server.groups = [GROUP]
    api.handlers[REQUESTS] = () => Response.json({ requests: [] })
    await waitFor(() => expect(button("Ver se já aprovaram").getAttribute("aria-busy")).toBeNull())
    fireEvent.click(button("Ver se já aprovaram"))

    await waitForAddress(`/g/${RACHA}`)
  })

  test("keeps the screen when looking again fails", async () => {
    const { api } = openInvite({ address: WAIT, handlers: { [REQUESTS]: answer("pending") } })
    await waiting()
    api.handlers[REQUESTS] = () => new Response(null, { status: 400 })
    fireEvent.click(button("Ver se já aprovaram"))

    expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(await waiting()).toBeDefined()
  })
})

describe("a request that was declined", () => {
  test("says so and lets the person ask again", async () => {
    openInvite({ address: WAIT, handlers: { [REQUESTS]: answer("declined") } })

    expect(await screen.findByRole("heading", { name: "O organizador não aprovou sua entrada." })).toBeDefined()
    expect(screen.getByText("Fala com quem organiza no grupo do WhatsApp.")).toBeDefined()
    expect((await screen.findByRole("link", { name: "Pedir de novo" })).getAttribute("href")).toBe(INVITE)
  })

  test.each([
    ["expired", expired],
    ["unavailable", unavailable],
  ])("does not offer a link that is %s", async (_, closed) => {
    const { api } = openInvite({ address: WAIT, handlers: { [REQUESTS]: answer("declined"), [GROUP_OF_LINK]: closed } })

    expect(await screen.findByText("Fala com quem organiza no grupo do WhatsApp.")).toBeDefined()
    await waitFor(() => expect(api.reads().map(({ route }) => route)).toContain(GROUP_OF_LINK))
    expect(screen.queryByRole("link", { name: "Pedir de novo" })).toBeNull()
  })

  test("does not go back to an old wait that is still in the cache", async () => {
    const { queryClient } = openInvite({ address: "/outra" })
    await screen.findByText("Outra tela")
    queryClient.setQueryData(["invite-options", INVITE.slice("/invite/".length)], pending)
    window.history.pushState(null, "", INVITE)
    window.dispatchEvent(new PopStateEvent("popstate"))

    expect(await row("Dudu")).toBeDefined()
  })
})

test("a request that is gone, with no group, says the group is unavailable", async () => {
  openInvite({ address: WAIT })

  expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
  expect(document.body.textContent).not.toContain(INVITED.name)
})

describe("what is in the cache from before", () => {
  async function openOver(handler: () => Response | Promise<Response>) {
    const { queryClient } = openInvite({ address: "/outra", handlers: { [REQUESTS]: handler } })
    await screen.findByText("Outra tela")
    queryClient.setQueryData(["my-join-requests", GROUP.id], { status: "declined", group: INVITED })
    window.history.pushState(null, "", WAIT)
    window.dispatchEvent(new PopStateEvent("popstate"))
  }

  test("is not shown while it is read again", async () => {
    await openOver(() => new Promise(() => {}))
    await waitFor(() => expect(screen.queryByText("Outra tela")).toBeNull())

    expect(screen.queryByText("O organizador não aprovou sua entrada.")).toBeNull()
  })

  test("is not shown when it cannot be read again", async () => {
    await openOver(() => new Response(null, { status: 400 }))

    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeDefined()
    expect(screen.queryByText("O organizador não aprovou sua entrada.")).toBeNull()
  })
})

test("a failure to read offers to try again", async () => {
  const { api } = openInvite({ address: WAIT, handlers: { [REQUESTS]: () => new Response(null, { status: 400 }) } })
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  api.handlers[REQUESTS] = answer("pending")
  fireEvent.click(retry)

  expect(await waiting()).toBeDefined()
})

test("without the group in the address, the invite finds it out again", async () => {
  openInvite({ address: `${INVITE}/pending`, options: pending, handlers: { [REQUESTS]: answer("pending") } })

  await waitForAddress(WAIT)
  expect(await waiting()).toBeDefined()
})

test("signed out, comes back to the wait and not to the link", async () => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: null, error: null })
  openInvite({ address: WAIT, handlers: { [REQUESTS]: lostAnswer } })

  await waitForAddress(`/sign-in?next=${encodeURIComponent(WAIT)}`)
})
