import type { GroupSummary } from "@meujogo/shared"
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { readLastGroup } from "../access/last-group"
import { GroupShell } from "./group-shell"
import { apiFailure, groupDetail, groupsAs, RACHA, renderSignedIn, SESSION, stubApi, type StubbedAnswer } from "./testing"
import { useCurrentGroup } from "./use-current-group"
import type { ReactNode } from "react"

const route = vi.hoisted(() => ({ slug: "", segments: [] as string[] }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: route.slug }),
  useSelectedLayoutSegments: () => route.segments,
  useRouter: () => router,
}))

const OLD = "pelada-antiga"
const OLDER = "pelada-de-antes"
const UNAVAILABLE = { name: "Este grupo está indisponível." }
const RENAMED = groupDetail(RACHA, "2026")

/** Every slug a screen was drawn with. */
const drawn: string[] = []

function Screen() {
  const { group, currentSlug } = useCurrentGroup()
  if (group) drawn.push(group.slug)
  return (
    <>
      <input aria-label="Nome" />
      <output aria-label="Novo endereço">{currentSlug}</output>
    </>
  )
}

const shell = () => (
  <GroupShell>
    <Screen />
  </GroupShell>
)

function open(address: string) {
  window.history.replaceState(null, "", address)
  const [, , slug = "", ...segments] = window.location.pathname.split("/")
  Object.assign(route, { slug, segments })
}

/** The access of who opened the app before the group left the old address. */
function listFrom(slug: string): GroupSummary[] {
  return groupsAs("owner").map((group) => (group.slug === RACHA ? { ...group, slug } : group))
}

beforeEach(() => {
  drawn.length = 0
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.history.replaceState(null, "", "/")
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.clearAllMocks()
})

/** The router of the tests does not move by itself. */
function followReplace(rerender: (content: ReactNode) => void) {
  open(String(router.replace.mock.lastCall?.[0]))
  rerender(shell())
}

test.each(["", "/game", "/manage", "/manage/courts/c1?aba=2#coletes", "/rules/edit"])(
  "CA3: opened at %j, trades the old address for the new one and keeps the rest",
  async (rest) => {
    let answer: (response: Response) => void = () => {}
    stubApi({
      [`/groups/${OLD}`]: () => new Promise((resolve) => (answer = resolve)),
      [`/groups/${RACHA}`]: () => Response.json(RENAMED),
    })
    open(`/g/${OLD}${rest}`)
    const { rerender } = renderSignedIn(shell())
    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.queryByRole("heading", UNAVAILABLE)).toBeNull()

    await act(async () => answer(Response.json(RENAMED)))

    await waitFor(() => expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}${rest}`]]))
    expect(screen.queryByRole("heading", UNAVAILABLE)).toBeNull()
    followReplace(rerender)
    expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()
    expect(drawn.every((slug) => slug === RACHA)).toBe(true)
    expect(router.replace).toHaveBeenCalledTimes(1)
    expect(readLastGroup()).toBe(RENAMED.id)
  }
)

test("somebody outside the group sees the same as at an address that does not exist, and goes nowhere", async () => {
  stubApi({})
  open(`/g/${OLD}/manage`)
  renderSignedIn(shell())

  expect(await screen.findByRole("heading", UNAVAILABLE)).toBeDefined()
  expect(router.replace).not.toHaveBeenCalled()
})

test("without a connection, offers to try again instead of saying that the group is gone", async () => {
  let answer: StubbedAnswer = () => apiFailure(400, "bad", "Não deu.")
  stubApi({ [`/groups/${OLD}`]: () => answer() })
  open(`/g/${OLD}`)
  renderSignedIn(shell())
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  expect(screen.queryByRole("heading", UNAVAILABLE)).toBeNull()

  answer = () => Response.json(RENAMED)
  fireEvent.click(retry)

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/g/${RACHA}`))
})

async function openBeforeTheChange(path: string) {
  let answer: StubbedAnswer = () => Response.json({ ...RENAMED, slug: OLD })
  let list = listFrom(OLD)
  const fetch = stubApi({
    "/api/auth/get-session": () => Response.json(SESSION),
    "/groups": () => Response.json({ groups: list }),
    [`/groups/${OLD}`]: () => answer(),
    [`/groups/${RACHA}`]: () => Response.json(RENAMED),
  })
  open(`/g/${OLD}${path}`)
  const view = renderSignedIn(<p>antes</p>)
  view.queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: list }))
  view.rerender(shell())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()

  async function change() {
    answer = () => Response.json(RENAMED)
    list = listFrom(RACHA)
    await act(() => view.queryClient.invalidateQueries({ queryKey: ["groups", OLD] }))
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  }
  /** Only the list is read again: the detail goes on saying what it said half a minute ago. */
  async function changeOnTheList(groups = listFrom(RACHA)) {
    const detail = { ...RENAMED, slug: OLD }
    view.queryClient.setQueryData(["groups", OLD], detail, { updatedAt: Date.now() - 30_000 })
    answer = () => new Promise(() => {})
    list = groups
    await act(() => view.queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY }))
  }
  /** Another admin changes it and nothing here asks the API again until the person moves. */
  function changeUnnoticed(next: StubbedAnswer = () => Response.json(RENAMED)) {
    answer = next
    list = listFrom(RACHA)
    fetch.mockClear()
  }
  function goTo(rest: string) {
    open(`/g/${OLD}${rest}`)
    view.rerender(shell())
  }
  const groupReads = () => fetch.mock.calls.filter(([url]) => String(url).endsWith(`/groups/${OLD}`)).length
  return { ...view, change, changeOnTheList, changeUnnoticed, goTo, groupReads }
}

test("CA3: with a tab open when another admin changes the address, moves without a flash", async () => {
  const { change, rerender } = await openBeforeTheChange("/ranking")

  await change()

  expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}/ranking`]])
  expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()
  followReplace(rerender)
  expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()
  expect(router.replace).toHaveBeenCalledTimes(1)
})

test("CA3: a screen with something typed goes on at the old address, and the next one opens at the new", async () => {
  const { change, rerender } = await openBeforeTheChange("/manage/settings")
  fireEvent.change(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Arena" } })

  await change()

  expect(router.replace).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Nome" }).value).toBe("Arena")
  expect(drawn.at(-1)).toBe(OLD)

  open(`/g/${OLD}/manage`)
  rerender(shell())
  await waitFor(() => expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}/manage`]]))
})

/** The clock alone, with the screen still mounted. */
const pass = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000)

test("CA3: going to another tab after a while reads the group again, and moves with the tab on the screen", async () => {
  const { changeUnnoticed, goTo, groupReads } = await openBeforeTheChange("")
  let answer: (response: Response) => void = () => {}
  changeUnnoticed(() => new Promise((resolve) => (answer = resolve)))
  pass(62)

  goTo("/ranking")
  goTo("/me")

  await waitFor(() => expect(groupReads()).toBe(1))
  expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()
  expect(screen.queryByRole("status", { name: "Carregando" })).toBeNull()

  await act(async () => answer(Response.json(RENAMED)))
  await waitFor(() => expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}/me`]]))
  expect(groupReads()).toBe(1)
})

test("going to another tab right away asks nothing", async () => {
  const { changeUnnoticed, goTo, groupReads, queryClient } = await openBeforeTheChange("")
  changeUnnoticed()
  pass(50)

  goTo("/ranking")
  goTo("/manage/settings")

  await act(() => Promise.resolve())
  expect(queryClient.isFetching()).toBe(0)
  expect(groupReads()).toBe(0)
})

test("a tab stays on the screen when reading the group again fails, and the next one tries again", async () => {
  const { changeUnnoticed, goTo, groupReads, queryClient } = await openBeforeTheChange("")
  changeUnnoticed(() => apiFailure(400, "bad", "Não deu."))
  pass(62)

  goTo("/ranking")
  await waitFor(() => expect(groupReads()).toBe(1))
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))

  expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()
  expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()

  changeUnnoticed()
  goTo("/me")
  await waitFor(() => expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}/me`]]))
})

test("CA3: when the list tells the new address before the group does, a tab moves without a flash", async () => {
  const { changeOnTheList, rerender } = await openBeforeTheChange("/manage?aba=1")

  await changeOnTheList()

  await waitFor(() => expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}/manage?aba=1`]]))
  expect(screen.queryByRole("heading", UNAVAILABLE)).toBeNull()
  followReplace(rerender)
  await screen.findByRole("textbox", { name: "Nome" })
  expect(router.replace).toHaveBeenCalledTimes(1)
})

test("CA3: when the list tells it first, a screen with something typed keeps it, and the next one moves", async () => {
  const { changeOnTheList, rerender } = await openBeforeTheChange("/manage/settings")
  fireEvent.change(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Arena" } })

  await changeOnTheList()

  await waitFor(() => expect(screen.getByRole("status", { name: "Novo endereço" }).textContent).toBe(RACHA))
  expect(screen.queryByRole("heading", UNAVAILABLE)).toBeNull()
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Nome" }).value).toBe("Arena")
  expect(drawn.at(-1)).toBe(OLD)
  expect(router.replace).not.toHaveBeenCalled()

  open(`/g/${OLD}/manage`)
  rerender(shell())
  await waitFor(() => expect(router.replace.mock.calls).toEqual([[`/g/${RACHA}/manage`]]))
})

test("a group the person left is unavailable, even when the detail still has it", async () => {
  const { changeOnTheList } = await openBeforeTheChange("/manage/settings")

  await changeOnTheList(groupsAs("owner").slice(1))

  expect(await screen.findByRole("heading", UNAVAILABLE)).toBeDefined()
  expect(router.replace).not.toHaveBeenCalled()
})

test.each([
  ["list", { listAge: 20_000, detailAge: 10_000, listed: OLD, detailed: RACHA }],
  ["detail", { listAge: 10_000, detailAge: 20_000, listed: RACHA, detailed: OLD }],
])("at the new address, an old %s does not send the person back", async (_name, { listAge, detailAge, listed, detailed }) => {
  stubApi({ [`/groups/${RACHA}`]: () => new Promise(() => {}) })
  open(`/g/${RACHA}/manage`)
  const { queryClient, rerender } = renderSignedIn(<p>antes</p>)
  const now = Date.now()
  const access = queryClient.getQueryData<object>(ACCESS_QUERY_KEY)
  queryClient.setQueryData(ACCESS_QUERY_KEY, { ...access, groups: listFrom(listed) }, { updatedAt: now - listAge })
  queryClient.setQueryData(["groups", RACHA], { ...RENAMED, slug: detailed }, { updatedAt: now - detailAge })

  rerender(shell())

  expect(await screen.findByRole("textbox", { name: "Nome" })).toBeDefined()
  expect(router.replace).not.toHaveBeenCalled()
})

test("a group that goes back to an address it had does not send the person in circles", async () => {
  const fetch = stubApi({
    [`/groups/${OLDER}`]: () => Response.json(RENAMED),
    [`/groups/${RACHA}`]: () => Response.json(RENAMED),
  })
  open(`/g/${OLDER}`)
  const { rerender, queryClient } = renderSignedIn(<p>antes</p>)
  // From when the group had left this address for the other one.
  queryClient.setQueryData(["groups", RACHA], { ...RENAMED, slug: OLDER })
  rerender(shell())
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/g/${RACHA}`))

  followReplace(rerender)

  expect(screen.getByRole("textbox", { name: "Nome" })).toBeDefined()
  expect(router.replace).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls.length).toBeLessThanOrEqual(2)
})

test("a group the list does not have yet waits for the list", async () => {
  let answerList: (response: Response) => void = () => {}
  const joined = { ...RENAMED, id: "7a2c9a34-1f7b-4e58-8a46-7f0e2b9c6d33", slug: "acabei-de-entrar" }
  stubApi({
    "/api/auth/get-session": () => Response.json(SESSION),
    "/groups": () => new Promise((resolve) => (answerList = resolve)),
    [`/groups/${joined.slug}`]: () => Response.json(joined),
  })
  open(`/g/${joined.slug}`)
  const { queryClient } = renderSignedIn(shell())
  await waitFor(() => expect(queryClient.getQueryData(["groups", joined.slug])).toBeDefined())
  expect(screen.queryByRole("heading", UNAVAILABLE)).toBeNull()

  await waitFor(() => expect(queryClient.isFetching({ queryKey: ACCESS_QUERY_KEY })).toBe(1))
  await act(async () => answerList(Response.json({ groups: [...groupsAs("owner"), joined] })))

  expect(await screen.findByRole("textbox", { name: "Nome" })).toBeDefined()
})
