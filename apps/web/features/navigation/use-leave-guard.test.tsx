import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest"
import { announceTraversals } from "./traversal"
import { useLeaveGuard } from "./use-leave-guard"

const router = vi.fn(() => window.location.pathname)
const onRouterEvent = () => void router()
const leave = vi.fn()

function Screen({ isChanged }: { isChanged: boolean }) {
  const guard = useLeaveGuard(isChanged)
  return (
    <>
      <button onClick={() => guard.onLeave(leave)}>Voltar</button>
      <button onClick={guard.release}>Salvar</button>
      {guard.isAsking ? (
        <>
          <button onClick={guard.leave}>Sair</button>
          <button onClick={guard.stay}>Continuar editando</button>
        </>
      ) : null}
    </>
  )
}

beforeAll(announceTraversals)

beforeEach(() => {
  window.history.pushState(null, "", "/regras")
  window.history.pushState(null, "", "/editar")
  // The router listens before the screen exists.
  window.addEventListener("popstate", onRouterEvent)
})

afterEach(() => {
  cleanup()
  window.removeEventListener("popstate", onRouterEvent)
  vi.clearAllMocks()
})

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const isAsking = () => screen.queryByRole("button", { name: "Sair" }) !== null
const closeTab = () => {
  const event = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

test("nothing changed: leaves without asking", async () => {
  render(<Screen isChanged={false} />)
  click("Voltar")
  expect(leave).toHaveBeenCalledTimes(1)
  expect(closeTab()).toBe(false)

  window.history.back()
  await waitFor(() => expect(router).toHaveReturnedWith("/regras"))
  expect(isAsking()).toBe(false)
})

test("the back button of the screen asks first", () => {
  render(<Screen isChanged />)
  click("Voltar")
  expect(leave).not.toHaveBeenCalled()
  click("Continuar editando")
  expect(isAsking()).toBe(false)

  click("Voltar")
  click("Sair")
  expect(leave).toHaveBeenCalledTimes(1)
})

test("the back of the browser stays on the address, without the router knowing, every time", async () => {
  render(<Screen isChanged />)
  for (let time = 0; time < 2; time++) {
    window.history.back()
    await waitFor(() => expect(isAsking()).toBe(true))
    await waitFor(() => expect(window.location.pathname).toBe("/editar"))
    click("Continuar editando")
  }
  expect(router).not.toHaveBeenCalled()
})

test("the back of the browser goes on when the person agrees", async () => {
  render(<Screen isChanged />)
  window.history.back()
  await waitFor(() => expect(isAsking()).toBe(true))
  await waitFor(() => expect(window.location.pathname).toBe("/editar"))
  click("Sair")

  await waitFor(() => expect(router).toHaveReturnedWith("/regras"))
  expect(closeTab()).toBe(false)
})

test("closing the tab asks, until what was written is safe", () => {
  render(<Screen isChanged />)
  expect(closeTab()).toBe(true)

  click("Salvar")
  expect(closeTab()).toBe(false)
  click("Voltar")
  expect(leave).toHaveBeenCalledTimes(1)
})

test("the question goes away when what was changed gets saved, and does not come back by itself", () => {
  const { rerender } = render(<Screen isChanged />)
  click("Voltar")

  rerender(<Screen isChanged={false} />)
  expect(isAsking()).toBe(false)
  rerender(<Screen isChanged />)
  expect(isAsking()).toBe(false)
  expect(leave).not.toHaveBeenCalled()

  click("Voltar")
  expect(isAsking()).toBe(true)
})
