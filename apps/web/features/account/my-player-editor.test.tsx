import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { AccessGate } from "../access/access-gate"
import { comeBackToTab, settle } from "../access/test-support"
import { SESSION } from "../group-shell/testing"
import { playersQuery } from "../players/player-queries"
import { playerOf, refusal } from "../players/test-support"
import { accountOf, click, inPelada, inRacha, lostAnswer, openAccount } from "./test-support"

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn() }), usePathname: () => "/account" }))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn(), signOut: vi.fn() } }))

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>

const RACHA = inRacha.group.slug
const PATCH = `PATCH /groups/${RACHA}/players/me`
const PHOTO = `PUT /groups/${RACHA}/players/${inRacha.player.id}/photo`
const NEW_PHOTO = "https://api.meujogo.app/images/nova.webp"
const GONE = "Este jogador não está mais disponível."
const mine = playerOf({ ...inRacha.player, hasAccount: true, isMe: true })
const OTHER = { data: { ...SESSION, user: { ...SESSION.user, id: "u2", email: "bia@email.com" } }, error: null }

const saves = ({ body }: { body: unknown }) => Response.json({ ...mine, ...(body as object) })
const savesPhoto = () => Response.json({ avatarUrl: NEW_PHOTO })

beforeEach(() => {
  getSession.mockResolvedValue({ data: SESSION, error: null })
  URL.createObjectURL = vi.fn(() => "blob:preview")
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  vi.restoreAllMocks()
})

const row = () => screen.findByRole("button", { name: /^Digão/ })
const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name })
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const choose = (file: File) => fireEvent.change(screen.getByLabelText("Foto"), { target: { files: [file] } })
const photo = (size = 3) => new File([new Uint8Array(size)], "eu.png", { type: "image/png" })

async function openPlayer() {
  const opened = await row()
  opened.focus()
  fireEvent.click(opened)
  await screen.findByRole("dialog", { name: "Digão" })
  return opened
}

async function waitForClose() {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}

/** The error linked to the field. */
function errorOf(input: HTMLElement) {
  expect(input.getAttribute("aria-invalid")).toBe("true")
  return (input.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent)
    .join()
}

describe("saving", () => {
  test("CA1: sends only what changed of the person's own player, and shows it in the row and in the list of the group", async () => {
    const { api, queryClient } = openAccount(accountOf(), { [PATCH]: saves })
    const list = playersQuery(RACHA, false).queryKey
    const other = playerOf({ name: "Lucas Andrade" })
    queryClient.setQueryData(list, { players: [mine, other] })
    await openPlayer()
    expect(within(screen.getByRole("dialog")).getByText("Racha do Bolinha")).toBeDefined()

    type("Apelido", "Digo")
    click("Salvar")

    expect(await screen.findByText("Seus dados foram salvos.")).toBeDefined()
    await waitForClose()
    expect(screen.getByRole("button", { name: /^Digo/ })).toBeDefined()
    expect(screen.getByRole("button", { name: /^Rodrigo F\./ })).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { nickname: "Digo" } }])
    expect(queryClient.getQueryData(list)?.players).toEqual([{ ...mine, nickname: "Digo" }, other])
    expect(queryClient.getQueryState(list)?.isInvalidated).toBe(true)
  })

  test("an emptied nickname is removed, and the name takes its place", async () => {
    const { api } = openAccount(accountOf(), { [PATCH]: saves })
    await openPlayer()

    type("Apelido", " ")
    click("Salvar")

    expect(await screen.findByRole("button", { name: /^Rodrigo Ferraz/ })).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { nickname: null } }])
  })

  test("without a change, closes, asks nothing and gives the keyboard back to the row", async () => {
    const { api } = openAccount()
    const opened = await openPlayer()

    click("Salvar")

    await waitForClose()
    await waitFor(() => expect(document.activeElement).toBe(opened))
    expect(api.writes()).toEqual([])
  })

  test("sends the photo and shows it in the row", async () => {
    // jsdom loads no picture, and the avatar waits for it.
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(1)
    const { api, queryClient } = openAccount(accountOf(), { [PHOTO]: savesPhoto })
    const members = ["groups", RACHA, "members"]
    queryClient.setQueryData(members, [])
    await openPlayer()

    choose(photo())
    click("Salvar")

    await waitForClose()
    await waitFor(async () => expect((await row()).querySelector("img")?.getAttribute("src")).toBe(NEW_PHOTO))
    expect(queryClient.getQueryState(members)?.isInvalidated).toBe(true)
    expect(api.writes().map(({ route }) => route)).toEqual([PHOTO])
    expect(queryClient.getQueryData<ReturnType<typeof accountOf>>(["account", "rodrigo@email.com"])?.players).toEqual([
      { ...inRacha, player: { ...inRacha.player, avatarUrl: NEW_PHOTO } },
      inPelada,
    ])
  })
})

describe("what is refused", () => {
  test.each([
    ["Nome", "   ", "Dá um nome para o jogador."],
    ["Nome", "a".repeat(61), "O nome tem no máximo 60 caracteres."],
    ["Apelido", "a".repeat(31), "O apelido tem no máximo 30 caracteres."],
  ])("CA4: %s out of the limits shows the error in the field and saves nothing", async (name, value, text) => {
    const { api } = openAccount()
    await openPlayer()

    type(name, value)
    choose(photo())
    click("Salvar")

    expect(errorOf(field(name))).toBe(text)
    expect(document.activeElement).toBe(field(name))
    expect(screen.getByRole("alert").textContent).toBe(text)
    expect(api.writes()).toEqual([])
  })

  test.each([
    ["over 5 MB", photo(5 * 1024 * 1024 + 1)],
    ["that is not an image", new File(["oi"], "oi.pdf", { type: "application/pdf" })],
  ])("CA3: a file %s shows the error in the field and is not sent", async (_, file) => {
    const { api } = openAccount()
    await openPlayer()

    choose(file)

    expect(errorOf(screen.getByLabelText("Foto"))).toBe("Só imagem, até 5 MB.")
    click("Salvar")
    await waitForClose()
    expect(api.writes()).toEqual([])
  })

  test("CA3: a photo that only the API refuses shows the error in the field, and the name is not saved either", async () => {
    const { api } = openAccount(accountOf(), {
      [PHOTO]: () => refusal(422, "invalid_image", "Só imagem, até 5 MB."),
      [PATCH]: saves,
    })
    await openPlayer()
    type("Nome", "Rodrigo Ferraz Neto")
    choose(photo())

    click("Salvar")

    await waitFor(() => expect(errorOf(screen.getByLabelText("Foto"))).toBe("Só imagem, até 5 MB."))
    expect(field("Nome").value).toBe("Rodrigo Ferraz Neto")
    expect(api.writes().map(({ route }) => route)).toEqual([PHOTO])
  })
})

describe("what goes wrong", () => {
  test("says that only the photo was saved, and does not send it again", async () => {
    const { api } = openAccount(accountOf(), { [PHOTO]: savesPhoto, [PATCH]: lostAnswer })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    choose(photo())

    click("Salvar")
    expect((await screen.findByRole("alert")).textContent).toBe(
      "A foto foi salva, mas o resto não. Sem conexão. Tenta de novo em instantes."
    )
    api.handlers[PATCH] = saves
    click("Salvar")

    await waitForClose()
    expect(api.writes().map(({ route }) => route)).toEqual([PHOTO, PATCH, PATCH])
  })

  test("does not say that the photo was saved when the one that failed is another", async () => {
    const { api } = openAccount(accountOf(), { [PHOTO]: savesPhoto, [PATCH]: lostAnswer })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    choose(photo())
    click("Salvar")
    await screen.findByText(/^A foto foi salva/)
    api.handlers[PHOTO] = lostAnswer

    choose(photo(4))
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
  })

  test.each([
    ["only the name was left", false, "Outra conta entrou neste navegador. Só a foto foi salva."],
    ["there was a newer photo", true, "Outra conta entrou neste navegador. A última mudança não foi salva."],
  ])("remembers the photo of an earlier try when another account signs in: %s", async (_, choosesAnother, text) => {
    openAccount(accountOf(), { [PHOTO]: savesPhoto, [PATCH]: lostAnswer })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    choose(photo())
    click("Salvar")
    await screen.findByText(/^A foto foi salva/)
    getSession.mockResolvedValue(OTHER)

    if (choosesAnother) choose(photo(4))
    click("Salvar")

    expect(await screen.findByText(text)).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("does not close while it is saving", async () => {
    openAccount(accountOf(), { [PATCH]: () => new Promise(() => {}) })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    click("Salvar")
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-busy")).toBe("true"))

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })

    expect(screen.getByRole("dialog")).toBeDefined()
  })

  test.each([
    ["is out of the group", 404, "not_found"],
    ["cannot change it any more", 403, "forbidden"],
    ["was removed", 409, "player_removed"],
  ])("who %s hears it, and the screen goes on without the player", async (_, status, code) => {
    const { server } = openAccount(accountOf(), {
      [PATCH]: () => {
        server.account = accountOf({ players: [inPelada] })
        return refusal(status, code, "Não deu.")
      },
    })
    await openPlayer()
    type("Nome", "Rodrigo Neto")

    click("Salvar")

    expect(await screen.findByText(GONE)).toBeDefined()
    await waitForClose()
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Digão/ })).toBeNull())
    expect(screen.getByRole("button", { name: /^Rodrigo F\./ })).toBeDefined()
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Minha conta" }))
    )
  })

  test("saves nothing when another account signed in on another tab", async () => {
    const { api } = openAccount(accountOf(), { [PATCH]: saves })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    getSession.mockResolvedValue(OTHER)

    click("Salvar")

    expect(await screen.findByText("Outra conta entrou neste navegador. Nada foi salvo.")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(api.writes()).toEqual([])
  })

  test("a refusal that comes after another account signed in is not told to them", async () => {
    let release: (response: Response) => void = () => {}
    const saved = new Promise<Response>((resolve) => (release = resolve))
    const { api, queryClient } = openAccount(
      accountOf(),
      { [PATCH]: () => saved, "GET /groups": () => Response.json({ groups: [] }) },
      (page) => <AccessGate>{page}</AccessGate>
    )
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    click("Salvar")
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    getSession.mockResolvedValue(OTHER)
    await comeBackToTab(queryClient)
    release(refusal(404, "not_found", "Não encontramos o que você procurou."))
    await act(settle)

    expect(screen.queryByText(GONE)).toBeNull()
  })

  test("does not write the name when the account changed while the photo went up", async () => {
    const { api } = openAccount(accountOf(), {
      [PHOTO]: () => {
        getSession.mockResolvedValue(OTHER)
        return savesPhoto()
      },
      [PATCH]: saves,
    })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    choose(photo())

    click("Salvar")

    expect(await screen.findByText("Outra conta entrou neste navegador. Só a foto foi salva.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([PHOTO])
  })

  test.each([
    ["the photo", PHOTO, [PHOTO, PHOTO, PATCH]],
    ["the name", PATCH, [PHOTO, PATCH, PATCH]],
  ])("over the limit of requests on %s, says it and keeps everything to try again", async (_, limited, routes) => {
    const { api } = openAccount(accountOf(), {
      [PHOTO]: savesPhoto,
      [PATCH]: saves,
      [limited]: () => refusal(429, "rate_limited", "Muitas tentativas. Espera um pouco."),
    })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    choose(photo())
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toContain("Muitas tentativas. Espera um pouco.")
    expect(field("Nome").value).toBe("Rodrigo Neto")
    api.handlers[limited] = limited === PHOTO ? savesPhoto : saves
    click("Salvar")
    await waitForClose()
    expect(api.writes().map(({ route }) => route)).toEqual(routes)
  })

  test("keeps what was typed when the session is over", async () => {
    const { api } = openAccount(accountOf(), { [PATCH]: saves })
    await openPlayer()
    type("Nome", "Rodrigo Neto")
    getSession.mockResolvedValue({ data: null, error: null })

    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toContain("Sua sessão acabou.")
    expect(field("Nome").value).toBe("Rodrigo Neto")
    expect(api.writes()).toEqual([])
  })
})
