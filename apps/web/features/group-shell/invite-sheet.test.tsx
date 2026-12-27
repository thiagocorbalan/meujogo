import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { updateGroupSettingsRequestSchema, type GroupSettings } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { refusal, renderInGroup, SLUG, stubApi } from "../players/test-support"
import { InviteSheet } from "./invite-sheet"
import { groupsAs, SESSION } from "./testing"

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSelectedLayoutSegments: () => ["manage", "members"],
}))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const READ = `GET /groups/${SLUG}/invite`
const CREATE = `POST /groups/${SLUG}/invite`
const READ_SETTINGS = `GET /groups/${SLUG}/settings`
const SAVE_SETTINGS = `PUT /groups/${SLUG}/settings`
const OFFLINE = "Sem conexão. Tenta de novo em instantes."

const OLD = "k3VtQm8ZxR0aYpL6wNfJ2sHcTbE9uGdXoI1vKqWzM4A"
const NEW = "Z9VtQm8ZxR0aYpL6wNfJ2sHcTbE9uGdXoI1vKqWzM4A"
const urlOf = (token: string) => `${window.location.origin}/invite/${token}`
const inviteOf = (token: string) => ({ token, expiresAt: "2027-01-20T15:00:00Z" })

const settings: GroupSettings = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  initialElo: 1200,
  requiresApproval: false,
  defaultVenueId: null,
}

/** What the API holds, which another admin can change. */
let server: { token: string | null; settings: GroupSettings }

function open(token: string | null = OLD, handlers: Parameters<typeof stubApi>[0] = {}) {
  server = { token, settings }
  const api = stubApi({
    [READ]: () => Response.json({ invite: server.token && inviteOf(server.token) }),
    [CREATE]: () => {
      server.token = NEW
      return Response.json({ invite: inviteOf(NEW) })
    },
    [READ_SETTINGS]: () => Response.json(server.settings),
    [SAVE_SETTINGS]: ({ body }) => {
      server.settings = { ...server.settings, ...(body as Partial<GroupSettings>) }
      return Response.json(server.settings)
    },
    "GET /groups": () => Response.json({ groups: groupsAs("admin") }),
    ...handlers,
  })
  renderInGroup(<InviteSheet slug={SLUG} open onOpenChange={() => {}} />, "admin")
  return api
}

const link = () => screen.findByRole<HTMLInputElement>("textbox", { name: "Link do convite" })
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const lostAnswer = () => Promise.reject(new TypeError("Failed to fetch"))
const writes = (api: ReturnType<typeof stubApi>) => api.writes().map(({ route }) => route)

async function askReplacement() {
  await link()
  click("Gerar link novo")
  return within(await screen.findByRole("alertdialog", { name: "Gerar um link novo?" }))
}

function stubClipboard(writeText: () => Promise<void>) {
  const spy = vi.fn(writeText)
  vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator) as Navigator, { clipboard: { writeText: spy } }))
  return spy
}

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("CA7: the link", () => {
  test("is made on request, by the first admin", async () => {
    const api = open(null)
    fireEvent.click(await screen.findByRole("button", { name: "Gerar link" }))

    const field = await link()
    expect(field.value).toBe(urlOf(NEW))
    expect(document.activeElement).toBe(field)
    expect(writes(api)).toEqual([CREATE])
  })

  test("made by another admin in the meantime is kept", async () => {
    const api = open(null)
    const generate = await screen.findByRole("button", { name: "Gerar link" })
    server.token = OLD
    fireEvent.click(generate)

    expect((await link()).value).toBe(urlOf(OLD))
    expect(writes(api)).toEqual([])
  })

  test("is shared encoded, without telling the site where it came from", async () => {
    open()
    await link()

    const share = screen.getByRole("link", { name: "Compartilhar no WhatsApp" })
    expect(share.getAttribute("href")).toBe(`https://wa.me/?text=${encodeURIComponent(urlOf(OLD))}`)
    expect(share.getAttribute("rel")).toBe("noopener noreferrer")
  })

  test("is copied", async () => {
    const writeText = stubClipboard(() => Promise.resolve())
    open()
    await link()
    click("Copiar link")

    expect(await screen.findByText("Link copiado.")).toBeDefined()
    expect(writeText).toHaveBeenCalledWith(urlOf(OLD))
  })

  test("says when the browser does not let it be copied", async () => {
    stubClipboard(() => Promise.reject(new Error("denied")))
    open()
    await link()
    click("Copiar link")

    expect(await screen.findByText("Não deu para copiar. Toque no link e copie por lá.")).toBeDefined()
  })
})

describe("CA7: replacing the link", () => {
  test("asks first, and shows the new one", async () => {
    const api = open()
    const confirmation = await askReplacement()
    expect(confirmation.getByText("O link atual para de funcionar na hora.")).toBeDefined()
    expect(writes(api)).toEqual([])
    const confirm = confirmation.getByRole("button", { name: "Gerar link novo" })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect((await link()).value).toBe(urlOf(NEW))
    expect(writes(api)).toEqual([CREATE])
  })

  test("takes the new one when only the answer was lost", async () => {
    open(OLD, {
      [CREATE]: () => {
        server.token = NEW
        return lostAnswer()
      },
    })
    fireEvent.click((await askReplacement()).getByRole("button", { name: "Gerar link novo" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect((await link()).value).toBe(urlOf(NEW))
  })

  test("says why it failed, and keeps the old one", async () => {
    open(OLD, { [CREATE]: lostAnswer })
    const confirmation = await askReplacement()
    fireEvent.click(confirmation.getByRole("button", { name: "Gerar link novo" }))

    expect((await confirmation.findByRole("alert")).textContent).toBe(OFFLINE)
    fireEvent.click(confirmation.getByRole("button", { name: "Cancelar" }))
    expect((await link()).value).toBe(urlOf(OLD))
  })

  test("sends nothing with the account of another tab", async () => {
    const api = open()
    const confirmation = await askReplacement()
    const other = { ...SESSION, user: { ...SESSION.user, email: "bia@email.com" } }
    vi.mocked(authClient.getSession).mockResolvedValue({ data: other, error: null })
    fireEvent.click(confirmation.getByRole("button", { name: "Gerar link novo" }))

    await waitFor(() => expect(api.reads().map(({ route }) => route)).toContain("GET /groups"))
    expect(writes(api)).toEqual([])
  })
})

describe("CA7: approving who enters", () => {
  const approval = () => screen.findByRole("switch", { name: "Aprovar quem entra" })

  test("changes only that, over what another admin just saved", async () => {
    const api = open()
    const toggle = await approval()
    server.settings = { ...settings, maxTeams: 4 }
    fireEvent.click(toggle)

    await waitFor(() => expect(writes(api)).toEqual([SAVE_SETTINGS]))
    const expected = updateGroupSettingsRequestSchema.parse({ ...settings, maxTeams: 4, requiresApproval: true })
    expect(api.writes()[0]?.body).toEqual(expected)
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"))
  })

  test("goes back and says why when it is not saved", async () => {
    open(OLD, { [SAVE_SETTINGS]: () => refusal(403, "forbidden", "Só o dono e os admins fazem isso.") })
    const toggle = await approval()
    fireEvent.click(toggle)

    expect((await screen.findByRole("alert")).textContent).toBe("Só o dono e os admins fazem isso.")
    expect(toggle.getAttribute("aria-checked")).toBe("false")
  })

  test("stays on when only the answer was lost", async () => {
    open(OLD, {
      [SAVE_SETTINGS]: () => {
        server.settings = { ...settings, requiresApproval: true }
        return lostAnswer()
      },
    })
    const toggle = await approval()
    fireEvent.click(toggle)

    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"))
    expect(screen.queryByRole("alert")).toBeNull()
  })
})

test("a failure to read offers to try again", async () => {
  const api = open(OLD, { [READ]: () => new Response(null, { status: 400 }) })
  expect((await screen.findByRole("alert")).textContent).toBe("Não deu para carregar o convite.")
  api.handlers[READ] = () => Response.json({ invite: inviteOf(OLD) })
  click("Tentar de novo")

  expect((await link()).value).toBe(urlOf(OLD))
})
