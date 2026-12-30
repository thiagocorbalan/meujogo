import { expectChangeNotice, OTHER_SESSION } from "../access/test-support"
import { stubImages } from "@meujogo/ui/lib/testing"
import { toast } from "@meujogo/ui/components/ui/sonner"
import type { QueryClient } from "@tanstack/react-query"
import { act, cleanup, screen, waitFor } from "@testing-library/react"
import { useSyncExternalStore } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { readLastGroup } from "../access/last-group"
import { groupsAs } from "../group-shell/testing"
import { refusal, SLUG } from "../players/test-support"
import {
  chooseEmblem,
  click,
  DELETE,
  EMBLEM_URL,
  field,
  openCrop,
  openIdentity,
  PATCH,
  PUT,
  save,
  saveButton,
  SAVED,
  signedInAs,
  type,
} from "./test-support"

/** An address that can change, and tells who is reading it. */
const route = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return {
    segments: ["manage", "identity"],
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    go: (address: string) => {
      window.history.replaceState(null, "", address)
      route.segments = window.location.pathname.split("/").slice(3)
      listeners.forEach((listener) => listener())
    },
  }
})
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({
    slug: useSyncExternalStore(route.subscribe, () => window.location.pathname.split("/")[2]),
  }),
  useSelectedLayoutSegments: () => route.segments,
  useRouter: () => router,
}))
vi.mock("../../lib/auth-client", () => ({ authClient: session }))

const NEW = "racha-do-ze"
const NEW_SCREEN = `/g/${NEW}/manage/identity`
const ADDRESS = "Endereço do grupo"
const NAME = "Nome do grupo"
const ID = groupsAs("owner")[0]!.id

let images: ReturnType<typeof stubImages>
let wasUnavailable = false
const watcher = new MutationObserver(() => {
  wasUnavailable ||= document.body.textContent.includes("Este grupo está indisponível.")
})

beforeEach(() => {
  images = stubImages({ width: 600, height: 600 })
  route.go(`/g/${SLUG}/manage/identity`)
  router.replace.mockImplementation(route.go)
  session.getSession.mockResolvedValue(signedInAs())
  wasUnavailable = false
  watcher.observe(document.body, { childList: true, subtree: true, characterData: true })
})

afterEach(() => {
  watcher.disconnect()
  toast.dismiss()
  cleanup()
  images.restore()
  localStorage.clear()
  window.history.replaceState(null, "", "/")
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const lost = () => Promise.reject(new TypeError("Failed to fetch"))

describe("CA3: trading the address", () => {
  test("goes to the same screen at the new one, with the list, the caches and the last group", async () => {
    const { queryClient, api } = await openIdentity()
    queryClient.setQueryData(["groups", SLUG, "players", "all"], { players: [] })

    type(ADDRESS, "Racha do Zé")
    save()

    await screen.findByText(SAVED)
    expect(api.writes()).toEqual([{ route: PATCH, body: { slug: NEW } }])
    expect(router.replace.mock.calls).toEqual([[NEW_SCREEN]])
    await waitFor(() => expect(field(ADDRESS).value).toBe(NEW))
    expect(saveButton()).toBeNull()
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(wasUnavailable).toBe(false)
    const access = queryClient.getQueryData<{ groups: { slug: string }[] }>(ACCESS_QUERY_KEY)
    expect(access?.groups.map(({ slug }) => slug)).toEqual([NEW, "pelada-de-quinta"])
    expect(queryClient.getQueryData(["groups", NEW, "players", "all"])).toEqual({ players: [] })
    expect(readLastGroup()).toBe(ID)
  })

  test("going back to a screen at the old address opens it at the new one, asking nothing", async () => {
    const { api } = await openIdentity()
    type(ADDRESS, NEW)
    save()
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(NEW_SCREEN))
    const reads = api.reads().length

    act(() => route.go(`/g/${SLUG}/manage`))

    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith(`/g/${NEW}/manage`))
    expect(window.location.pathname).toBe(`/g/${NEW}/manage`)
    expect(router.replace).toHaveBeenCalledTimes(2)
    expect(api.reads()).toHaveLength(reads)
    expect(wasUnavailable).toBe(false)
  })

  test("closing the tab right after it is not held", async () => {
    await openIdentity()
    router.replace.mockImplementation(() => {})
    type(ADDRESS, NEW)
    save()
    await waitFor(() => expect(router.replace).toHaveBeenCalled())

    const event = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(field(NAME).readOnly).toBe(true)
  })

  test("an answer that is lost after the change was written counts as saved", async () => {
    const { api, detail } = await openIdentity()
    const write = api.handlers[PATCH]!
    api.handlers[PATCH] = async (call) => {
      await write(call)
      return lost()
    }
    const { fetch } = globalThis
    // The support answers this one with the group as it was.
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      new URL(url).pathname === `/groups/${SLUG}` ? Promise.resolve(Response.json(detail())) : fetch(url, init)
    )

    type(ADDRESS, NEW)
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(router.replace).toHaveBeenCalledWith(NEW_SCREEN)
    expect(api.writes()).toHaveLength(1)
  })

  test("without an answer and without the change, says so and keeps the address typed", async () => {
    await openIdentity({ handlers: { [PATCH]: lost } })

    type(ADDRESS, NEW)
    save()

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(field(ADDRESS).value).toBe(NEW)
    expect(router.replace).not.toHaveBeenCalled()
  })

  test("another admin trades it while something is typed: nothing is lost, and saving goes to the new one", async () => {
    const { api, queryClient } = await openIdentity()
    const [group, other] = groupsAs("admin")
    api.handlers[PATCH] = ({ body }) => Response.json({ ...group, slug: NEW, ...(body as object) })
    type(NAME, "Racha do Zé")

    act(() => {
      queryClient.setQueryData(["groups", SLUG], (detail: object) => ({ ...detail, slug: NEW }))
      queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: [{ ...group, slug: NEW }, other] }))
    })
    await waitFor(() => expect(field(ADDRESS).value).toBe(NEW))
    expect(field(NAME).value).toBe("Racha do Zé")
    expect(router.replace).not.toHaveBeenCalled()
    save()

    await waitFor(() => expect(router.replace.mock.calls).toEqual([[NEW_SCREEN]]))
    expect(api.writes()).toEqual([{ route: PATCH, body: { name: "Racha do Zé" } }])
    expect(wasUnavailable).toBe(false)
  })
})

describe("the emblem", () => {
  test("goes after the rest, as the crop", async () => {
    const { api, queryClient } = await openIdentity()
    type(NAME, "Racha do Zé")
    await chooseEmblem()
    expect(api.writes()).toEqual([])

    save()

    await screen.findByText(SAVED)
    expect(api.writes().map(({ route }) => route)).toEqual([PATCH, PUT])
    const sent = (api.writes()[1]?.body as FormData).get("file") as File
    expect([sent.name, sent.type]).toEqual(["emblema.webp", "image/webp"])
    expect(queryClient.getQueryData<{ groups: { emblemUrl: string }[] }>(ACCESS_QUERY_KEY)?.groups[0]?.emblemUrl).toBe(EMBLEM_URL)
    expect(saveButton()).toBeNull()
  })

  test("alone, sends nothing else", async () => {
    const { api } = await openIdentity()
    await chooseEmblem()

    save()

    await screen.findByText(SAVED)
    expect(api.writes().map(({ route }) => route)).toEqual([PUT])
  })

  test("when only it fails, says so, keeps the crop and the address, and the next try sends just it", async () => {
    const { api } = await openIdentity()
    const works = api.handlers[PUT]!
    api.handlers[PUT] = () => refusal(503, "image_queue_full", "Muita imagem chegando agora. Tenta de novo.")
    type(ADDRESS, NEW)
    await chooseEmblem()
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(
      "O resto foi salvo, mas o emblema não subiu. Muita imagem chegando agora. Tenta de novo."
    )
    expect(router.replace).not.toHaveBeenCalled()
    expect(field(ADDRESS).value).toBe(NEW)
    expect(screen.queryByText(SAVED)).toBeNull()

    api.handlers[PUT] = works
    save()

    await screen.findByText(SAVED)
    expect(api.writes().map(({ route }) => route)).toEqual([PATCH, PUT, PUT])
    expect(router.replace.mock.calls).toEqual([[NEW_SCREEN]])
    expect(wasUnavailable).toBe(false)
  })

  test("the session ends between the two steps", async () => {
    await openIdentity({ handlers: { [PUT]: () => refusal(401, "unauthorized", "Entre de novo.") } })
    type(NAME, "Racha do Zé")
    await chooseEmblem()
    save()

    expect((await screen.findByRole("alert")).textContent).toMatch(/^O resto foi salvo, mas o emblema não subiu\. Sua sessão acabou\./)
    expect(screen.getByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(saveButton()).not.toBeNull()
  })

  test("the role is lost between the two steps", async () => {
    const { api } = await openIdentity({ handlers: { [PUT]: () => refusal(403, "forbidden", "Só um admin pode fazer isso.") } })
    api.handlers["GET /groups"] = () => Response.json({ groups: groupsAs("player") })
    type(NAME, "Racha do Zé")
    await chooseEmblem()
    save()

    expect(await screen.findByText(/^Você não é mais admin/)).toBeDefined()
    expect(screen.getByText(/^O resto foi salvo, mas o emblema não subiu\./)).toBeDefined()
    expect(saveButton()?.hasAttribute("disabled")).toBe(true)
  })

  test("canceling the crop leaves nothing to save", async () => {
    await openIdentity({ initial: { emblemUrl: "https://api.test/uploads/atual.webp" } })
    const crests = () => [...document.querySelectorAll("img")].map((image) => image.getAttribute("src"))
    const before = crests()

    await openCrop()
    click("Cancelar")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

    expect(images.drawn).toEqual([])
    expect(saveButton()).toBeNull()
    expect(crests()).toEqual(before)
  })
})

describe("taking away the emblem", () => {
  const OLD = "https://api.test/uploads/atual.webp"
  const withEmblem = { emblemUrl: OLD }
  const TAKE = "Tirar emblema"
  const takeButton = () => screen.queryByRole("button", { name: TAKE })
  /** Not all of the images: the preview also has the logo of the app. */
  const pictures = () => [...document.querySelectorAll('[data-slot="group-crest"] img')].map((image) => image.getAttribute("src"))
  const listed = (queryClient: QueryClient) =>
    queryClient.getQueryData<{ groups: { emblemUrl: string | null }[] }>(ACCESS_QUERY_KEY)?.groups[0]?.emblemUrl
  const routes = (api: Awaited<ReturnType<typeof openIdentity>>["api"]) => api.writes().map(({ route }) => route)

  test("CA3, CA5: shows the initials before saving, and saving takes it away everywhere", async () => {
    const { api, queryClient } = await openIdentity({ initial: withEmblem })
    queryClient.setQueryData(["invited-group", "um-convite"], { name: "Racha do Bolinha", ...withEmblem })
    queryClient.setQueryData(["invite-options", "um-convite"], { group: withEmblem })
    expect(pictures()).toContain(OLD)

    click(TAKE)
    expect(pictures()).toEqual([])
    expect(takeButton()).toBeNull()
    expect(api.writes()).toEqual([])
    save()

    await screen.findByText(SAVED)
    expect(api.writes()).toEqual([{ route: DELETE, body: undefined }])
    expect(listed(queryClient)).toBeNull()
    expect(queryClient.getQueryData<{ emblemUrl: string | null }>(["groups", SLUG])?.emblemUrl).toBeNull()
    expect(queryClient.getQueryData(["invited-group", "um-convite"])).toBeUndefined()
    expect(queryClient.getQueryData(["invite-options", "um-convite"])).toBeUndefined()
    expect(pictures()).toEqual([])
    expect(saveButton()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  test("there is nothing to take away from a group without one", async () => {
    await openIdentity()

    expect(takeButton()).toBeNull()
  })

  test("one that was just chosen, over none, leaves nothing to save", async () => {
    const { api } = await openIdentity()
    await chooseEmblem()
    expect(saveButton()).not.toBeNull()

    click(TAKE)

    expect(saveButton()).toBeNull()
    expect(api.writes()).toEqual([])
  })

  test("one that was just chosen, over another, takes the saved one away too", async () => {
    const { api } = await openIdentity({ initial: withEmblem })
    await chooseEmblem()

    click(TAKE)
    save()

    await screen.findByText(SAVED)
    expect(routes(api)).toEqual([DELETE])
  })

  test("choosing another afterwards is a trade", async () => {
    const { api, queryClient } = await openIdentity({ initial: withEmblem })
    click(TAKE)
    await chooseEmblem()
    save()

    await screen.findByText(SAVED)
    expect(routes(api)).toEqual([PUT])
    expect(listed(queryClient)).toBe(EMBLEM_URL)
  })

  test("CA5: leaving without saving asks, and giving up keeps it", async () => {
    const { api, queryClient } = await openIdentity({ initial: withEmblem })
    click(TAKE)

    click("Voltar")
    await screen.findByRole("alertdialog", { name: "Sair sem salvar?" })
    click("Sair")

    expect(router.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
    expect(api.writes()).toEqual([])
    expect(listed(queryClient)).toBe(OLD)
  })

  test("when only it fails, says what was not saved, and the next try sends just it", async () => {
    const { api } = await openIdentity({ initial: withEmblem })
    const works = api.handlers[DELETE]!
    api.handlers[DELETE] = () => refusal(503, "identity_busy", "Muita coisa mudando na identidade agora. Tenta de novo.")
    type(NAME, "Racha do Zé")
    click(TAKE)
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(
      "O resto foi salvo, mas o emblema não saiu. Muita coisa mudando na identidade agora. Tenta de novo."
    )
    expect(screen.queryByText(SAVED)).toBeNull()
    expect(pictures()).toEqual([])

    api.handlers[DELETE] = works
    save()

    await screen.findByText(SAVED)
    expect(routes(api)).toEqual([PATCH, DELETE, DELETE])
  })

  test("when the rest is refused, it is not sent", async () => {
    const { api } = await openIdentity({
      initial: withEmblem,
      handlers: { [PATCH]: () => refusal(503, "identity_busy", "Muita coisa mudando na identidade agora. Tenta de novo.") },
    })
    type(NAME, "Racha do Zé")
    click(TAKE)
    save()

    await screen.findByRole("alert")
    expect(routes(api)).toEqual([PATCH])
    expect(saveButton()).not.toBeNull()
  })

  test("an answer that is lost after it was taken away counts as saved", async () => {
    const { api, detail } = await openIdentity({ initial: withEmblem })
    const write = api.handlers[DELETE]!
    api.handlers[DELETE] = async (call) => {
      await write(call)
      return lost()
    }
    const { fetch } = globalThis
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      new URL(url).pathname === `/groups/${SLUG}` ? Promise.resolve(Response.json(detail())) : fetch(url, init)
    )
    click(TAKE)
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(routes(api)).toEqual([DELETE])
  })

  test("a reading of the group from before it does not bring the old one back", async () => {
    const { queryClient, detail } = await openIdentity({ initial: withEmblem })
    const { fetch } = globalThis
    let answerOld: () => void = () => {}
    let reads = 0
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (new URL(url).pathname !== `/groups/${SLUG}`) return fetch(url, init)
      const now = detail()
      reads += 1
      if (reads > 1) return Promise.resolve(Response.json(now))
      return new Promise((resolve) => (answerOld = () => resolve(Response.json(now))))
    })
    void queryClient.invalidateQueries({ queryKey: ["groups", SLUG], exact: true })
    await waitFor(() => expect(reads).toBe(1))

    click(TAKE)
    save()
    await screen.findByText(SAVED)
    await act(async () => answerOld())

    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(queryClient.getQueryData<{ emblemUrl: string | null }>(["groups", SLUG])?.emblemUrl).toBeNull()
    expect(reads).toBe(2)
  })

  test("without an answer and with the emblem still there, says so and keeps the choice", async () => {
    const { detail } = await openIdentity({ initial: withEmblem, handlers: { [DELETE]: lost } })
    const { fetch } = globalThis
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      new URL(url).pathname === `/groups/${SLUG}` ? Promise.resolve(Response.json(detail())) : fetch(url, init)
    )
    click(TAKE)
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(
      "O emblema não saiu. Sem conexão. Tenta de novo em instantes."
    )
    expect(takeButton()).toBeNull()
    expect(saveButton()).not.toBeNull()
  })

  test("CA6: the role is lost before it: says so and cannot be saved", async () => {
    const { api } = await openIdentity({
      initial: withEmblem,
      handlers: { [DELETE]: () => refusal(403, "forbidden", "Só um admin pode fazer isso.") },
    })
    api.handlers["GET /groups"] = () => Response.json({ groups: [{ ...groupsAs("player")[0], ...withEmblem }] })
    click(TAKE)
    save()

    expect(await screen.findByText(/^Você não é mais admin/)).toBeDefined()
    expect(saveButton()?.hasAttribute("disabled")).toBe(true)
  })
})

describe("taking away the color", () => {
  const BLUE = "#2F6FD6"
  const COLOR = "Cor personalizada"
  const TAKE = "Tirar cor"
  const takeButton = () => screen.queryByRole("button", { name: TAKE })
  const crestColors = () =>
    [...document.querySelectorAll<HTMLElement>('[data-slot="group-crest"]')].map((crest) => crest.style.backgroundColor)

  test("CA4, CA5: shows the color of the app before saving, and sends `null`", async () => {
    const { api, queryClient } = await openIdentity({ initial: { accentColor: BLUE } })

    click(TAKE)
    expect(crestColors()).toEqual(["", "", ""])
    expect(takeButton()).toBeNull()
    save()

    await screen.findByText(SAVED)
    expect(api.writes()).toEqual([{ route: PATCH, body: { accentColor: null } }])
    const access = queryClient.getQueryData<{ groups: { accentColor: string | null }[] }>(ACCESS_QUERY_KEY)
    expect(access?.groups[0]?.accentColor).toBeNull()
    expect(field(COLOR).value).toBe("")
    expect(saveButton()).toBeNull()
  })

  test("erasing the code is the same as taking it away", async () => {
    const { api } = await openIdentity({ initial: { accentColor: BLUE } })

    type(COLOR, "")
    save()

    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ accentColor: null })
  })

  test("choosing the same one again leaves nothing to save, and another one is a trade", async () => {
    const { api } = await openIdentity({ initial: { accentColor: BLUE } })
    click(TAKE)
    click("Azul")
    expect(saveButton()).toBeNull()

    click(TAKE)
    click("Roxo")
    save()

    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ accentColor: "#8B4FD9" })
  })

  test("there is nothing to take away from a group without one, and one just chosen goes without a trace", async () => {
    await openIdentity()
    expect(takeButton()).toBeNull()

    click("Roxo")
    click(TAKE)

    expect(saveButton()).toBeNull()
  })

  test("CA5: leaving without saving asks", async () => {
    const { api } = await openIdentity({ initial: { accentColor: BLUE } })
    click(TAKE)

    click("Voltar")

    expect(await screen.findByRole("alertdialog", { name: "Sair sem salvar?" })).toBeDefined()
    expect(api.writes()).toEqual([])
  })
})

test("another account that took the browser saves nothing", async () => {
  const { api } = await openIdentity()
  type(NAME, "Racha do Zé")
  session.getSession.mockResolvedValue(signedInAs("outra@email.com"))
  save()

  await expectChangeNotice("A identidade não foi salva.")
  expect(api.writes()).toEqual([])
})

test("another account that took the browser does not trade the emblem, and is told only of it", async () => {
  const { api } = await openIdentity()
  await chooseEmblem()
  session.getSession.mockResolvedValue(signedInAs("outra@email.com"))
  save()

  await expectChangeNotice("O emblema não foi salvo.")
  expect(api.writes()).toEqual([])
})

describe("between the rest and the emblem", () => {
  async function saveThen(next: unknown) {
    const { api } = await openIdentity()
    const works = api.handlers[PATCH]!
    api.handlers[PATCH] = (call) => {
      session.getSession.mockResolvedValue(next)
      return works(call)
    }
    type(NAME, "Racha do Zé")
    await chooseEmblem()
    save()
    return api
  }

  test("another account that signs in sends no emblem, and is told only of it", async () => {
    const api = await saveThen(OTHER_SESSION)

    await expectChangeNotice("O emblema não foi salvo.")
    expect(api.writes().map(({ route }) => route)).toEqual([PATCH])
    expect(screen.queryByText(/O resto foi salvo/)).toBeNull()
  })

  test("a session that is over is not another account", async () => {
    const api = await saveThen({ data: null, error: null })

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /^O resto foi salvo, mas o emblema não subiu\. Sua sessão acabou\./
    )
    expect(screen.getByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(screen.queryByText(/Outra conta/)).toBeNull()
    expect(api.writes().map(({ route }) => route)).toEqual([PATCH])
  })
})
