import { Toaster, toast } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { AccountChangedError } from "./account-errors"
import { dismissNoticesOfOthers, warnAccountChanged, warnAccountChangedMidWrite } from "./account-notice"
import { NetworkError } from "./api-client"
import { createQueryClient } from "./query-client"

const NOTICE = /Outra conta entrou neste navegador\./

beforeEach(() => {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  render(<Toaster />)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
})

/** A write that fails after the screen that asked for it is gone. */
function failWrite(error: Error) {
  const queryClient = createQueryClient()
  const write = queryClient.getMutationCache().build(queryClient, { mutationFn: () => Promise.reject(error) })
  return act(() => write.execute(undefined).catch(() => {}))
}

test("tells what was not saved, without a screen to ask for it", async () => {
  await failWrite(new AccountChangedError("O jogo não foi marcado."))

  expect(await screen.findByText("Outra conta entrou neste navegador. O jogo não foi marcado.")).toBeDefined()
})

test("leaves to whoever asked what they said they would tell", async () => {
  await failWrite(new AccountChangedError(null))
  await failWrite(new NetworkError())

  expect(toast.getToasts()).toEqual([])
})

test("two of them are a single notice", async () => {
  act(() => {
    warnAccountChanged("O jogo não foi marcado.")
    warnAccountChanged("O jogo não foi cancelado.")
  })

  await waitFor(() => expect(screen.getByText(NOTICE).textContent).toContain("O jogo não foi cancelado."))
  expect(screen.getAllByText(NOTICE)).toHaveLength(1)
})

test.each([
  ["before", [warnAccountChangedMidWrite, () => warnAccountChanged("O jogo não foi marcado.")]],
  ["after", [() => warnAccountChanged("O jogo não foi marcado."), warnAccountChangedMidWrite]],
])("a write on its way that is told %s does not hide what was not saved", async (_, notices) => {
  for (const warn of notices) {
    warn()
    // Sonner shows each one a moment later.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  }

  expect(screen.getByText(NOTICE).textContent).toContain("O jogo não foi marcado.")
  expect(screen.getAllByText(NOTICE)).toHaveLength(1)
})

test("takes away the notices of the previous account, and not the one of the change", async () => {
  act(() => {
    toast.error("Você já foi dispensado desse jogo.")
    warnAccountChanged("A presença não mudou.")
  })
  await screen.findByText(/dispensado/)
  act(() => dismissNoticesOfOthers())

  await waitFor(() => expect(screen.queryByText(/dispensado/)).toBeNull())
  expect(screen.getByText(NOTICE)).toBeDefined()
})
