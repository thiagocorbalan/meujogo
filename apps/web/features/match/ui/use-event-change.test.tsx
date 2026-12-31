import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { CorrectableEvent } from "../application/event-draft"
import type { EventChange } from "../application/event-change"
import { errorText } from "../../../lib/api-client"
import { received } from "../../../lib/device-clock"
import { renderSignedIn, SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal, stubApi } from "../../players/test-support"
import { button, ENDED, goalOf, matchWith, PLACE, PLAYERS, ROUTES } from "./testing"
import { useEventChange } from "./use-event-change"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const event = goalOf(1, PLAYERS.ANA) as CorrectableEvent
const goal = { playerId: PLAYERS.CAIO.id, isPenalty: false, isOwnGoal: false, assistPlayerId: null }

function Asking({ change, onDone }: { change: EventChange; onDone: () => void }) {
  const confirmed = received(matchWith([event], ENDED))
  const { submit, error } = useEventChange({ place: PLACE, accountId: ACCOUNT.user.id, confirmed, onDone })
  return (
    <>
      <button onClick={() => submit(change)}>{error ? "De novo" : "Enviar"}</button>
      {error ? <p role="alert">{errorText(error)}</p> : null}
    </>
  )
}

const CHANGES: [string, string, EventChange][] = [
  ["a forgotten goal", ROUTES.late, { type: "late", goal }],
  ["a correction", ROUTES.correct(event.id), { type: "correct", event, correction: { type: "own_goal", playerId: PLAYERS.ANA.id } }],
  ["a deletion", ROUTES.delete(event.id), { type: "delete", event }],
]

test.each(CHANGES)("%s that the API refused for being of another account can be tried again once the same one is back", async (_, route, change) => {
  stubApi({
    [ROUTES.match]: () => Response.json(matchWith([event], ENDED)),
    [route]: () => refusal(409, "sender_changed", "Isso foi marcado com outra conta. Entre com ela para enviar."),
  })
  renderSignedIn(<Asking change={change} onDone={vi.fn()} />)
  fireEvent.click(button("Enviar"))

  expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
})

test.each(CHANGES)("%s can be sent again after a failure, and not after it worked", async (_, route, change) => {
  const match = matchWith([event], ENDED)
  const api = stubApi({
    [ROUTES.match]: () => Response.json(match),
    [route]: () => Promise.reject(new TypeError("Failed to fetch")),
  })
  const onDone = vi.fn()
  const { queryClient } = renderSignedIn(<Asking change={change} onDone={onDone} />)
  const idle = () => waitFor(() => expect(queryClient.isFetching() + queryClient.isMutating()).toBe(0))
  fireEvent.click(button("Enviar"))
  await screen.findByRole("button", { name: "De novo" })
  await idle()

  api.handlers[route] = () => Response.json(match)
  fireEvent.click(button("De novo"))
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce())
  await idle()
  expect(api.writes().map(({ sender }) => sender)).toEqual([ACCOUNT.user.id, ACCOUNT.user.id])

  fireEvent.click(button("Enviar"))
  await idle()
  expect(api.writes()).toHaveLength(2)
  expect(onDone).toHaveBeenCalledOnce()
})
