import type { ClosingPreview } from "@meujogo/shared"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { useSyncExternalStore } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { PLAYERS_PATH, playerOf, refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { ranking } from "../../../../../../../features/sessions/closing-test-support"
import { identityOf, SESSIONS_PATH } from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "players", "ratings"],
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(onAddressChange, () => window.location.search)),
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const PATH = `/g/${SLUG}/manage/players/ratings`
const ID = "33333333-3333-4333-8333-999999999999"
const PREVIEW = `GET ${SESSIONS_PATH}/${ID}/closing-preview`
const dudu = playerOf({ name: "Dudu" })
const lucao = playerOf({ name: "Lucão" })
const bia = playerOf({ name: "Bia", attributesRatedAt: "2026-12-01T12:00:00.000Z" })
/** Dudu played, Bia was rated since, and Zico is not in the group any more. */
const played: ClosingPreview = {
  ...ranking,
  unratedPlayers: [dudu, bia].map(({ id, name }) => identityOf(name, { id })).concat(identityOf("Zico")),
}

/** Next tells `useSearchParams` about `replaceState`; here it is the stub of the history that does. */
const addressListeners = new Set<() => void>()
function onAddressChange(listener: () => void) {
  addressListeners.add(listener)
  return () => addressListeners.delete(listener)
}

beforeEach(() => {
  navigation.slug = SLUG
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  window.history.replaceState(null, "", `${PATH}?filter=last-session&session=${ID}`)
  const replaceState = window.history.replaceState.bind(window.history)
  vi.spyOn(window.history, "replaceState").mockImplementation((...change) => {
    replaceState(...change)
    addressListeners.forEach((listener) => listener())
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(preview: () => Response) {
  const api = stubApi({
    [`GET ${PLAYERS_PATH}/attributes`]: () => Response.json({ players: [dudu, lucao, bia] }),
    [PREVIEW]: preview,
  })
  renderInGroup(<Page />, "admin")
  await screen.findByText("Dudu")
  return api
}

const names = () => screen.queryAllByRole("group", { name: /^Atributos de / }).map((group) => group.getAttribute("aria-label")?.slice(13))
const pills = () => within(screen.getByRole("group", { name: "Filtrar jogadores" })).getAllByRole("button")

test("shows who played in the session and is still to rate, and lets the reader go to the others and back", async () => {
  await open(() => Response.json(played))
  expect(names()).toEqual(["Dudu"])
  expect(pills().map(({ textContent }) => textContent)).toEqual(["Todos", "Sem avaliação 2", "Jogaram na última sessão 1"])

  fireEvent.click(pills()[0]!)
  expect(names()).toHaveLength(3)
  fireEvent.click(pills()[2]!)
  expect(names()).toEqual(["Dudu"])
  expect(window.location.search).toBe(`?filter=last-session&session=${ID}`)
})

test("a session that cannot be read shows everybody", async () => {
  await open(() => refusal(404, "not_found", "Não encontramos."))

  expect(names()).toHaveLength(3)
  expect(pills().map(({ textContent }) => textContent)).toEqual(["Todos", "Sem avaliação 2"])
})

test.each(["", "s1", "../../outro-grupo/sessions/s1"])("an address with the session %j asks for none, and shows everybody", async (id) => {
  window.history.replaceState(null, "", `${PATH}?${new URLSearchParams({ filter: "last-session", session: id }).toString()}`)
  const api = await open(() => Response.json(played))

  expect(names()).toHaveLength(3)
  expect(api.reads().map(({ route }) => route)).toEqual([`GET ${PLAYERS_PATH}/attributes`])
})
