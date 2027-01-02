import type { GroupRole } from "@meujogo/shared"
import { toast, Toaster } from "@meujogo/ui/components/ui/sonner"
import { useQuery } from "@tanstack/react-query"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { accessQuery } from "../access/access-query"
import { forgetSignedOutAccount } from "../access/sign-out"
import { groupsAs, renderSignedIn, SESSION } from "../group-shell/testing"
import { isAdminRole } from "../group-shell/roles"
import { refusal, SLUG, stubApi } from "../players/test-support"
import { hallOfFameQuery } from "../seasons/season-queries"
import { offline } from "../seasons/test-support"
import { closed, CLOSING_ROUTES } from "./closing-test-support"
import { dayRankingQuery } from "./day-ranking-queries"
import { rankingOf } from "./day-ranking-testing"
import { later, SESSIONS_PATH } from "./test-support"
import { useChampionPhoto } from "./use-champion-photo"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../lib/auth-client", () => ({ authClient: auth }))

const PATH = `${SESSIONS_PATH}/${closed.id}/champion-photo`
const SEND = `PUT ${PATH}`
const DELETE = `DELETE ${PATH}`
const FIRST = `https://api.test${PATH}?v=1`
const SECOND = `https://api.test${PATH}?v=2`
const ALT = "Foto do campeão: Time Preto, 10/11"
const ROW = "Enviar foto do campeão"

beforeEach(() => {
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  URL.createObjectURL = vi.fn(() => "blob:preview")
  URL.revokeObjectURL = vi.fn()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function Photo({ role }: { role: GroupRole }) {
  const { data, dataUpdatedAt } = useQuery(dayRankingQuery(SLUG, closed.id))
  const { shown, menu, forms } = useChampionPhoto({
    slug: SLUG,
    session: closed,
    accountId: SESSION.user.id,
    url: data?.championPhotoUrl ?? null,
    readAt: dataUpdatedAt,
    alt: ALT,
    canManage: data !== undefined && isAdminRole(role),
  })
  return (
    <>
      <h1 tabIndex={-1}>Sessão</h1>
      {data ? <p>lido</p> : null}
      {menu}
      {shown}
      {forms}
    </>
  )
}

type Opening = { role?: GroupRole; url?: string | null; handlers?: Parameters<typeof stubApi>[0] }

/** An API that keeps what is sent to it. */
async function open({ role = "admin", url = null, handlers = {} }: Opening = {}) {
  const has = { url }
  const api = stubApi({
    "GET /groups": () => Response.json({ groups: groupsAs(role) }),
    [CLOSING_ROUTES.ranking]: () => Response.json(rankingOf({ championPhotoUrl: has.url })),
    [SEND]: () => {
      has.url = SECOND
      return Response.json({ championPhotoUrl: SECOND })
    },
    [DELETE]: () => {
      has.url = null
      return new Response(null, { status: 204 })
    },
    ...handlers,
  })
  const { queryClient } = renderSignedIn(
    <>
      <Photo role={role} />
      <Toaster />
    </>,
    { role }
  )
  await screen.findByText("lido")
  return { ...api, queryClient }
}

const jpeg = (fields: { type?: string; size?: number } = {}) => {
  const file = new File(["foto"], "time.jpg", { type: fields.type ?? "image/jpeg" })
  if (fields.size) Object.defineProperty(file, "size", { value: fields.size })
  return file
}
const photo = () => screen.queryByRole("img", { name: ALT })
const row = () => screen.queryByRole("button", { name: ROW })
const sheet = () => screen.queryByRole("dialog", { name: "Foto do campeão" })
const field = () => within(sheet()!).getByLabelText<HTMLInputElement>(/^Foto/)
const choose = (file: File) => fireEvent.change(field(), { target: { files: [file] } })
const save = () => fireEvent.click(within(sheet()!).getByRole("button", { name: "Salvar" }))
const preview = () => sheet()!.querySelector("img")?.getAttribute("src")

async function chooseInMenu(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "Mais opções" }))
  fireEvent.click(await screen.findByRole("menuitem", { name }))
}

async function openSheet() {
  fireEvent.click(row()!)
  await waitFor(() => expect(sheet()).not.toBeNull())
}

describe("who sees what", () => {
  test.each(["player", "moderator"] as const)("the %s sees the photo, and nothing to change it", async (role) => {
    await open({ role, url: FIRST })

    expect(photo()?.getAttribute("src")).toBe(FIRST)
    expect(screen.queryByRole("button")).toBeNull()
  })

  test("without a photo, only who can send one reads that there is none", async () => {
    await open({ role: "player" })
    expect(row()).toBeNull()
    cleanup()

    await open({ role: "owner" })
    expect(row()).not.toBeNull()
  })

  test("a photo that does not open is the same as none for who cannot change it", async () => {
    await open({ role: "player", url: FIRST })
    fireEvent.error(photo()!)

    expect(photo()).toBeNull()
    expect(screen.queryByText("A foto não abriu.")).toBeNull()
  })

  test("who can change it reads that the photo did not open, and tries again", async () => {
    await open({ url: FIRST })
    fireEvent.error(photo()!)
    expect(screen.getByText("A foto não abriu.")).toBeDefined()
    expect(row()).toBeNull()

    const retry = screen.getByRole("button", { name: "Tentar de novo" })
    retry.focus()
    fireEvent.click(retry)
    fireEvent.load(screen.getByRole("img", { name: ALT, hidden: true }))
    expect(screen.queryByText("A foto não abriu.")).toBeNull()
    expect(document.activeElement?.contains(photo())).toBe(true)
  })

  test("a new read of the ranking tries again the photo that did not open", async () => {
    const { queryClient } = await open({ role: "player", url: FIRST })
    fireEvent.error(photo()!)
    await queryClient.invalidateQueries({ queryKey: dayRankingQuery(SLUG, closed.id).queryKey })

    fireEvent.load(await screen.findByRole("img", { name: ALT, hidden: true }))
    expect(photo()).not.toBeNull()
  })
})

describe("sending", () => {
  test("shows the whole file before it goes, and then the photo, with the gallery to be read again", async () => {
    const { writes, queryClient } = await open()
    const hall = hallOfFameQuery(SLUG, null).queryKey
    queryClient.setQueryData(hall, {} as never)
    const file = jpeg()
    await openSheet()
    choose(file)
    expect(preview()).toBe("blob:preview")
    save()

    await waitFor(() => expect(photo()?.getAttribute("src")).toBe(SECOND))
    expect(await screen.findByText("Foto do campeão salva.")).toBeDefined()
    await waitFor(() => expect(sheet()).toBeNull())
    expect(writes()).toHaveLength(1)
    expect((writes()[0]!.body as FormData).get("file")).toBe(file)
    expect(queryClient.getQueryState(hall)?.isInvalidated).toBe(true)
    await waitFor(() => expect(document.activeElement?.contains(photo())).toBe(true))
  })

  test("the focus goes to the photo also when a new read brings it before the answer", async () => {
    const { response, answer } = later()
    const has = { url: null as string | null }
    const { queryClient } = await open({
      handlers: {
        [CLOSING_ROUTES.ranking]: () => Response.json(rankingOf({ championPhotoUrl: has.url })),
        [SEND]: () => {
          has.url = SECOND
          return response
        },
      },
    })
    await openSheet()
    choose(jpeg())
    save()
    await waitFor(() => expect(has.url).toBe(SECOND))
    await act(() => queryClient.invalidateQueries({ queryKey: dayRankingQuery(SLUG, closed.id).queryKey }))
    await screen.findByRole("img", { name: ALT, hidden: true })
    answer(Response.json({ championPhotoUrl: SECOND }))

    await waitFor(() => expect(sheet()).toBeNull())
    await waitFor(() => expect(document.activeElement?.contains(photo())).toBe(true))
  })

  test("replaces the one there is, from the menu", async () => {
    await open({ url: FIRST })
    await chooseInMenu("Trocar foto do campeão")
    await waitFor(() => expect(preview()).toBe(FIRST))
    choose(jpeg())
    save()

    await waitFor(() => expect(photo()?.getAttribute("src")).toBe(SECOND))
  })

  test.each([
    ["is not an image", jpeg({ type: "application/pdf" })],
    ["is over 5 MB", jpeg({ size: 5 * 1024 * 1024 + 1 })],
  ])("a file that %s does not go", async (_, file) => {
    const { writes } = await open()
    await openSheet()
    choose(file)
    expect(within(sheet()!).getByText("Só imagem, até 5 MB.")).toBeDefined()
    save()

    expect(writes()).toEqual([])
  })

  test("the API can find out that the file is no image, and then another one is needed", async () => {
    await open({ handlers: { [SEND]: () => refusal(400, "invalid_image", "Imagem inválida.") } })
    await openSheet()
    choose(jpeg())
    save()

    expect(await within(sheet()!).findByText("Só imagem, até 5 MB.")).toBeDefined()
    expect(preview()).toBeUndefined()
  })

  test.each([
    ["no connection", offline, "Sem conexão. Tenta de novo em instantes."],
    ["a role that changed", () => refusal(403, "forbidden", "Você não pode fazer isso."), "Você não pode fazer isso."],
    ["a session that is gone", () => refusal(404, "not_found", "Sessão não encontrada."), "Sessão não encontrada."],
    ["a session that is not closed", () => refusal(409, "session_not_closed", "A sessão não foi encerrada."), "A sessão não foi encerrada."],
  ])("with %s, the file stays, and the same one can go again", async (_, fail, text) => {
    const { handlers } = await open()
    const works = handlers[SEND]!
    handlers[SEND] = fail
    await openSheet()
    choose(jpeg())
    save()

    expect(await within(sheet()!).findByText(text)).toBeDefined()
    expect(preview()).toBe("blob:preview")
    handlers[SEND] = works
    save()
    await waitFor(() => expect(photo()?.getAttribute("src")).toBe(SECOND))
  })

  test("once the session of the person is over, they can sign in on another tab without losing the file", async () => {
    await open({ handlers: { [SEND]: () => refusal(401, "unauthenticated", "") } })
    await openSheet()
    choose(jpeg())
    save()

    expect(await within(sheet()!).findByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(preview()).toBe("blob:preview")
  })

  test("goes once, and cannot be closed on its way", async () => {
    const { response, answer } = later()
    const { writes } = await open({ handlers: { [SEND]: () => response } })
    await openSheet()
    choose(jpeg())
    save()
    save()
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Fechar" }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(sheet()).not.toBeNull()
    answer(Response.json({ championPhotoUrl: SECOND }))
    await waitFor(() => expect(sheet()).toBeNull())
  })

  test("asks for a file before anything goes", async () => {
    const { writes } = await open()
    await openSheet()
    save()

    expect(within(sheet()!).getByText("Escolha uma imagem.")).toBeDefined()
    expect(document.activeElement).toBe(field())
    expect(writes()).toEqual([])
  })
})

describe("deleting", () => {
  const question = () => screen.queryByRole("alertdialog", { name: "Apagar a foto do campeão?" })
  const answer = (name: string) => fireEvent.click(within(question()!).getByRole("button", { name }))

  async function ask() {
    await chooseInMenu("Apagar foto do campeão")
    await waitFor(() => expect(question()).not.toBeNull())
  }

  test("is asked before, and giving up changes nothing", async () => {
    const { writes } = await open({ url: FIRST })
    await ask()
    answer("Cancelar")

    await waitFor(() => expect(question()).toBeNull())
    expect(writes()).toEqual([])
    expect(photo()).not.toBeNull()
  })

  test("can be tried again when it fails, and then the photo goes away", async () => {
    const { handlers } = await open({ url: FIRST })
    const works = handlers[DELETE]!
    handlers[DELETE] = offline
    await ask()
    answer("Apagar")
    expect(await within(question()!).findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(screen.queryByRole("img", { name: ALT, hidden: true })).not.toBeNull()

    handlers[DELETE] = works
    answer("Apagar")
    await waitFor(() => expect(question()).toBeNull())
    expect(photo()).toBeNull()
    expect(row()).not.toBeNull()
  })
})

test("nothing of the photo is left once the account signs out", async () => {
  const { queryClient } = await open({ url: FIRST })

  forgetSignedOutAccount(queryClient)

  const kept = queryClient.getQueryCache().getAll()
  expect(JSON.stringify(kept.map(({ queryKey, state }) => [queryKey, state.data]))).not.toContain("champion-photo")
  expect(queryClient.getQueryData(accessQuery.queryKey)).toEqual({ status: "signed_out" })
})
