import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Toaster, toast } from "./sonner.tsx"

beforeEach(() => {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  render(<Toaster />)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
})

it("gives the action of a toast 36 px and a touch area of 44 px", async () => {
  const onClick = vi.fn()
  toast.error("Sem conexão.", { action: { label: "Tentar de novo", onClick } })

  const action = await screen.findByRole("button", { name: "Tentar de novo" })
  expect(action.className).toContain("h-9!")
  expect(action.className).toContain("after:-inset-y-1")

  fireEvent.click(action)
  expect(onClick).toHaveBeenCalledTimes(1)
})
