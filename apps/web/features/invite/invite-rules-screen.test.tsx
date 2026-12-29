import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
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
  GROUP,
  INVITE,
  JOIN,
  joins,
  lostAnswer,
  MARCAO,
  memberWithoutPlayer,
  openInvite,
  OPTIONS,
  openRules,
  row,
  RULES,
  visitor,
  WAIT,
  waitForAddress,
} from "./testing"

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const RULES_ADDRESS = `${INVITE}/rules`
const CHANGED = "As regras do grupo mudaram. Lê de novo antes de entrar."
const accept = () => fireEvent.click(button("Li e concordo"))

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("CA3: the rules come before entering", () => {
  test("nothing is sent until the person agrees, with the version that was read", async () => {
    const { api } = openInvite({ options: visitor(RULES) })
    await openRules()
    expect(address()).toBe(RULES_ADDRESS)
    expect(screen.getByText("Chegar cedo.")).toBeDefined()
    expect(joins(api)).toEqual([])

    accept()

    await waitForAddress(`/g/${RACHA}`)
    expect(joins(api)).toEqual([{ choice: { kind: "existing", playerId: DUDU.id }, acceptedRulesVersion: 3 }])
  })

  test("goes to the wait when the organizer approves who enters", async () => {
    openInvite({
      options: visitor(RULES),
      handlers: { [JOIN]: () => Response.json({ status: "pending", groupId: GROUP.id }) },
    })
    await openRules()
    accept()

    await waitForAddress(WAIT)
  })

  test("two taps send it once", async () => {
    const { api } = openInvite({ options: visitor(RULES), handlers: { [JOIN]: () => new Promise(() => {}) } })
    await openRules()
    accept()
    accept()

    await waitFor(() => expect(joins(api)).toHaveLength(1))
  })

  test("shows a list inside another", async () => {
    openInvite({ options: visitor({ contentMd: "- Atraso\n  1. Vai para a fila", version: 1 }) })
    await openRules()
    expect(document.querySelector("ul > li > ol > li")?.textContent).toBe("Vai para a fila")
  })

  test("shows HTML of who wrote the rules as text", async () => {
    openInvite({ options: visitor({ contentMd: "<b id=x>Oi</b>", version: 1 }) })
    await openRules()

    expect(document.querySelector("#x")).toBeNull()
  })
})

describe("rules that changed", () => {
  test("show the new text and only take the agreement with it", async () => {
    const { api, server } = openInvite({
      options: visitor(RULES),
      handlers: { [JOIN]: () => refusal(409, "rules_changed", CHANGED) },
    })
    await openRules()
    server.options = visitor({ contentMd: "Pagar antes.", version: 4 })
    accept()

    expect(await screen.findByText("Pagar antes.")).toBeDefined()
    expect(screen.getAllByText(CHANGED)).toHaveLength(1)
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    api.handlers[JOIN] = () => Response.json({ status: "pending", groupId: GROUP.id })
    accept()

    await waitForAddress(WAIT)
    expect(joins(api).map(({ acceptedRulesVersion }) => acceptedRulesVersion)).toEqual([3, 4])
  })

  test("never change under who is still reading", async () => {
    const { api, server } = openInvite({ options: visitor(RULES) })
    const reads = () => api.reads().filter(({ route }) => route === OPTIONS).length
    await row("Dudu")
    server.options = visitor({ contentMd: "Pagar antes.", version: 4 })
    await openRules()
    await act(async () => {
      window.dispatchEvent(new Event("visibilitychange"))
      window.dispatchEvent(new Event("offline"))
      window.dispatchEvent(new Event("online"))
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(reads()).toBe(1)
    expect(screen.getByText("Chegar cedo.")).toBeDefined()
  })
})

describe("RN-017: rules cleared while the invite was open", () => {
  test("do not hold who was reading them", async () => {
    const { server, api } = openInvite({ options: visitor(RULES) })
    await openRules()
    server.options = visitor(null)
    accept()

    await waitForAddress(`/g/${RACHA}`)
    expect(joins(api)).toHaveLength(1)
  })

  test("after an answer that got lost, the choice comes back and enters without any acceptance", async () => {
    const { server, api } = openInvite({ options: visitor(RULES), handlers: { [JOIN]: lostAnswer } })
    await openRules()
    server.options = visitor(null)
    accept()
    await waitForAddress(INVITE)

    api.handlers[JOIN] = () => Response.json({ status: "pending", groupId: GROUP.id })
    await choosePlayer("Dudu")
    await waitForAddress(WAIT)
    expect(joins(api).at(-1)).toEqual({ choice: { kind: "existing", playerId: DUDU.id } })
  })
})

describe("when accepting fails", () => {
  test("stays on the rules to try again", async () => {
    const { api } = openInvite({ options: visitor(RULES), handlers: { [JOIN]: lostAnswer } })
    await openRules()
    accept()

    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para salvar. Tenta de novo.")
    api.handlers[JOIN] = () => Response.json({ status: "pending", groupId: GROUP.id })
    accept()

    await waitForAddress(WAIT)
  })

  test("a player taken in the meantime goes back to a new list", async () => {
    const { server } = openInvite({
      options: visitor(RULES),
      handlers: {
        [JOIN]: () => {
          server.options = visitor(RULES, [MARCAO])
          return refusal(409, "player_already_claimed", "Alguém acabou de escolher esse nome.")
        },
      },
    })
    await openRules()
    accept()

    await waitForAddress(INVITE)
    expect(await screen.findByText("Alguém acabou de escolher esse nome.")).toBeDefined()
    expect(await row("Marcão")).toBeDefined()
    expect(document.querySelector("[aria-current]")).toBeNull()
  })

  test("an account without a name goes back to the question", async () => {
    const { server } = openInvite({
      options: visitor(RULES),
      handlers: {
        [JOIN]: () => {
          server.name = null
          return refusal(409, "account_name_required", "Diga como te chamam.")
        },
      },
    })
    await openRules()
    accept()

    await waitForAddress(INVITE)
    expect(await screen.findByRole("textbox", { name: "Como te chamam?" })).toBeDefined()
  })
})

describe("moving around", () => {
  test("a reload without the choice starts over", async () => {
    const { reload } = openInvite({ options: visitor(RULES) })
    await openRules()

    reload()

    await waitForAddress(INVITE)
    expect(await row("Dudu")).toBeDefined()
  })

  test("the back of the browser keeps the choice marked, and forward opens the rules again", async () => {
    openInvite({ options: visitor(RULES) })
    await openRules()

    act(() => window.history.back())
    await waitForAddress(INVITE)
    expect((await row("Dudu")).getAttribute("aria-current")).toBe("true")

    act(() => window.history.forward())
    expect(await screen.findByRole("button", { name: "Li e concordo" })).toBeDefined()
  })

  test("the back of the screen goes to the choice", async () => {
    openInvite({ options: visitor(RULES) })
    await openRules()
    fireEvent.click(button("Voltar"))

    await waitForAddress(INVITE)
  })

  test("who became a member in the meantime has no rules to accept", async () => {
    const { server, queryClient } = openInvite({ options: visitor(RULES) })
    await openRules()
    server.options = memberWithoutPlayer
    await act(() => queryClient.invalidateQueries({ queryKey: ["invite-options"] }))

    await waitForAddress(INVITE)
  })
})
