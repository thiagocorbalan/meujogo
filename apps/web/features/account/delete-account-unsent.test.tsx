import { cleanup, screen, waitFor } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { DOUBLE_TAP_MS } from "../../lib/double-tap"
import { DeviceAccountContext, type DeviceAccount, type Unsent } from "../access/device-account"
import { leaveApp } from "../access/leave-app"
import { SESSION } from "../group-shell/testing"
import { refusal } from "../players/test-support"
import { ACCOUNT, accountOf, answer, click, DELETE, lostAnswer, mustTransfer, openAccount, question, RACHA_GROUP } from "./test-support"

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/account" }))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn(), signOut: vi.fn() } }))
vi.mock("../access/leave-app", () => ({ leaveApp: vi.fn() }))

const ONE = "Você tem 1 lance sem enviar. Ao excluir a conta, ele se perde."
const TWO = "Você tem 2 lances sem enviar. Ao excluir a conta, eles se perdem."
const UNKNOWN = "Não deu para conferir se você tem lances sem enviar. Ao excluir a conta, os que existirem se perdem."
const ONE_OR_MORE = `${ONE} Não deu para conferir se há outros.`

const stay = vi.fn()
const sendBeforeLeaving = vi.fn<DeviceAccount["sendBeforeLeaving"]>()
const erase = vi.fn<DeviceAccount["erase"]>(() => Promise.resolve())
const forget = vi.fn<DeviceAccount["forget"]>(() => Promise.resolve())
const device: DeviceAccount = { holdNotices: vi.fn(() => stay), sendBeforeLeaving, forget, erase }

const left = (count: number, isKnown = true, refusals: Unsent["refusals"] = []) =>
  sendBeforeLeaving.mockResolvedValue({ count, isKnown, refusals })
const REFUSED = "1 lance não entrou: a partida já tinha acabado."

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] })
  vi.mocked(authClient.getSession as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ data: SESSION, error: null })
  left(0)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function open(account = accountOf()) {
  return openAccount(account, { [DELETE]: () => new Response(null, { status: 204 }) }, (page) => (
    <DeviceAccountContext value={device}>{page}</DeviceAccountContext>
  ))
}

async function ask() {
  await screen.findByRole("button", { name: "Excluir minha conta" })
  click("Excluir minha conta")
  await screen.findByRole("alertdialog")
  vi.advanceTimersByTime(DOUBLE_TAP_MS)
}

const deletes = (api: ReturnType<typeof open>["api"]) => api.writes().filter(({ route }) => route === DELETE)

describe("what was marked and did not go", () => {
  test.each([
    ["one", 1, true, ONE],
    ["two", 2, true, TWO],
    ["nobody knows", 0, false, UNKNOWN],
    ["one, and maybe others", 1, false, ONE_OR_MORE],
  ])("is in the question after a try to send it: %s", async (_, count, isKnown, text) => {
    left(count, isKnown)
    const { api } = open()
    await ask()

    expect(sendBeforeLeaving.mock.calls.map(([, accountId]) => accountId)).toEqual([SESSION.user.id])
    expect(question().getByText(text)).toBeDefined()
    answer("Excluir conta")
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(deletes(api)).toHaveLength(1)
  })

  test("is not mentioned when there is none", async () => {
    open()
    await ask()

    expect(question().queryByText(/sem enviar/)).toBeNull()
  })

  test("does not matter while the group has to be passed on first", async () => {
    open(accountOf({ deletion: mustTransfer(RACHA_GROUP) }))
    await ask()

    expect(sendBeforeLeaving).not.toHaveBeenCalled()
  })
})

describe("what changes after the question", () => {
  test.each([
    ["shows up", 0, 1, ONE],
    ["grows", 1, 2, TWO],
  ])("holds the deletion until the person sees it: %s", async (_, before, after, text) => {
    left(before)
    const { api } = open()
    await ask()
    left(after)
    answer("Excluir conta")

    expect((await question().findByRole("alert")).textContent).toBe(text)
    expect(deletes(api)).toEqual([])
    expect(stay).toHaveBeenCalledOnce()
    answer("Excluir conta")
    expect(sendBeforeLeaving).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(DOUBLE_TAP_MS)
    answer("Excluir conta")
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("holds it too when the device stops telling", async () => {
    const { api } = open()
    await ask()
    left(0, false)
    answer("Excluir conta")

    expect((await question().findByRole("alert")).textContent).toBe(UNKNOWN)
    expect(deletes(api)).toEqual([])
  })

  test("does not hold it when there is less to lose", async () => {
    left(2)
    open()
    await ask()
    left(1)
    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("what the person saw is still there after a refusal of the API", async () => {
    left(1)
    const { api, server } = open()
    await ask()
    server.account = accountOf({ deletion: { outcome: "closes_groups", groups: [RACHA_GROUP] } })
    api.handlers[DELETE] = () => refusal(409, "account_deletion_changed", "Sua conta mudou.")
    answer("Excluir conta")

    await question().findByText("Sua conta mudou.")
    expect(question().getByText(ONE)).toBeDefined()
  })
})

describe("what was refused on the way", () => {
  const refused = (...ids: string[]) => [{ ids, text: REFUSED }]

  test("is in the question", async () => {
    left(0, true, refused("m1 1"))
    const { api } = open()
    await ask()

    expect(question().getByText(REFUSED)).toBeDefined()
    left(0)
    answer("Excluir conta")
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(deletes(api)).toHaveLength(1)
  })

  test("holds the deletion until the person sees it, and only once", async () => {
    const { api } = open()
    await ask()
    left(0, true, refused("m1 1"))
    answer("Excluir conta")

    expect((await question().findByRole("alert")).textContent).toBe(REFUSED)
    expect(deletes(api)).toEqual([])
    expect(stay).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(DOUBLE_TAP_MS)
    // Still to be told by the notice.
    answer("Excluir conta")
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("holds it again for another one, and reads that one out too", async () => {
    left(0, true, refused("m1 1"))
    const { api } = open()
    await ask()
    left(0, true, refused("m2 2"))
    answer("Excluir conta")

    await waitFor(() => expect(question().getAllByText(REFUSED)).toHaveLength(2))
    expect(deletes(api)).toEqual([])
  })
})

describe("what the device has of the account", () => {
  const getSession = () => vi.mocked(authClient.getSession as unknown as ReturnType<typeof vi.fn>)
  const UNCONFIRMED = "Não deu para confirmar se a conta foi excluída. Tenta de novo em instantes."

  test("is erased before the app is left, once the account is deleted", async () => {
    let finish = () => {}
    erase.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    open()
    await ask()
    answer("Excluir conta")
    await waitFor(() => expect(erase.mock.calls.map(([, accountId]) => accountId)).toEqual([SESSION.user.id]))
    expect(leaveApp).not.toHaveBeenCalled()
    finish()

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("stays when the API refuses the deletion", async () => {
    const { api } = open()
    await ask()
    api.handlers[DELETE] = () => refusal(503, "account_busy", "Tenta de novo.")
    answer("Excluir conta")
    await question().findByText("Tenta de novo.")

    expect(erase).not.toHaveBeenCalled()
  })

  /** A try whose answer never came, with the session still going on. */
  async function loseAnswer() {
    const page = open()
    await ask()
    page.api.handlers[DELETE] = lostAnswer
    answer("Excluir conta")
    await question().findByText(UNCONFIRMED)
    return page
  }

  async function expectOnlyForgotten() {
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(forget.mock.calls).toEqual([[SESSION.user.id]])
    expect(erase).not.toHaveBeenCalled()
  }

  test("keeps what waits to be sent when the session is over after a lost answer", async () => {
    await loseAnswer()
    getSession().mockResolvedValue({ data: null, error: null })
    answer("Excluir conta")

    await expectOnlyForgotten()
  })

  test("keeps it too when the person had given up, and asks again with the session over", async () => {
    const { api } = await loseAnswer()
    answer("Cancelar")
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    api.handlers[ACCOUNT] = () => refusal(401, "unauthenticated", "Entre para continuar.")
    click("Excluir minha conta")

    await expectOnlyForgotten()
  })

  test("is erased when another try gets the answer that the lost one did not", async () => {
    const { api } = await loseAnswer()
    api.handlers[DELETE] = () => new Response(null, { status: 204 })
    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(erase).toHaveBeenCalledOnce()
  })

  test("stays when the session was over before anything was asked", async () => {
    open()
    await ask()
    getSession().mockResolvedValue({ data: null, error: null })
    answer("Excluir conta")

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(erase).not.toHaveBeenCalled()
  })

  test("is erased even if somebody else signed in meanwhile, who stays in the app", async () => {
    const { api, queryClient } = open()
    await ask()
    api.handlers[DELETE] = () => {
      const account = { ...SESSION.user, id: "u2" }
      queryClient.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account, groups: [] })
      return new Response(null, { status: 204 })
    }
    answer("Excluir conta")

    await waitFor(() => expect(erase.mock.calls.map(([, accountId]) => accountId)).toEqual([SESSION.user.id]))
    expect(leaveApp).not.toHaveBeenCalled()
  })
})

test("cancelling sends nothing away: nothing is deleted nor forgotten", async () => {
  left(1)
  const { api } = open()
  await ask()
  answer("Cancelar")

  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
  expect(api.writes()).toEqual([])
  expect(leaveApp).not.toHaveBeenCalled()
})
