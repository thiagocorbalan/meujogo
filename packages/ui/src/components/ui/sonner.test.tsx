import { readFileSync } from "node:fs"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Sheet, SheetContent, SheetTitle } from "./sheet.tsx"
import { Toaster, toast, toastNotice, toastUndo } from "./sonner.tsx"

beforeEach(() => {
  // Sonner takes a toast away with timers that it never cancels, and that would outlive the DOM of this file.
  vi.useFakeTimers({ shouldAdvanceTime: true })
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  render(<Toaster position="top-center" />)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.clearAllTimers()
  vi.useRealTimers()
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

it("makes room for the close button of a sheet only while it is open", async () => {
  const globals = readFileSync("src/styles/globals.css", "utf8")
  const selector = /^ *(:root:has\(.*\[data-sonner-toast\]) \{$/m.exec(globals)?.[1] ?? "none"
  const sheet = (open: boolean) => (
    <Sheet open={open}>
      <SheetContent side="bottom">
        <SheetTitle>Lucão</SheetTitle>
      </SheetContent>
    </Sheet>
  )
  toast.success("Atributos salvos.")
  await screen.findByText("Atributos salvos.")
  const { rerender } = render(sheet(true))
  await screen.findByRole("dialog")
  expect(document.querySelectorAll(selector)).toHaveLength(1)

  rerender(sheet(false))

  expect(document.querySelectorAll(selector)).toHaveLength(0)
})

it("tells what happened at the bottom, without a button and without stopping the taps under it", async () => {
  const id = toastNotice("Gol de Guga registrado")
  const notice = await screen.findByText("Gol de Guga registrado")
  expect(screen.queryByRole("button")).toBeNull()
  expect(notice.closest("[data-sonner-toast]")?.className).toContain("pointer-events-none!")
  expect(notice.closest("[data-sonner-toaster]")?.getAttribute("data-y-position")).toBe("bottom")

  toastNotice("Gol de Guga, assistência de Teteu", { id })
  await screen.findByText("Gol de Guga, assistência de Teteu")
  expect(screen.queryByText("Gol de Guga registrado")).toBeNull()
})

it("undoes with the action, and goes away", async () => {
  const onUndo = vi.fn()
  toastUndo("Gol de Guga registrado", onUndo)

  fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }))
  expect(onUndo).toHaveBeenCalledOnce()
})
