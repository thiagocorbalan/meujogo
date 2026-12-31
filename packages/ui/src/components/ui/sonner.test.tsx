import { readFileSync } from "node:fs"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Sheet, SheetContent, SheetTitle } from "./sheet.tsx"
import { Toaster, toast, toastFailure, toastNotice, toastRetry, toastUndo, withdrawActions } from "./sonner.tsx"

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
  const onRetry = vi.fn()
  toastRetry("Sem conexão.", onRetry)

  const action = await screen.findByRole("button", { name: "Tentar de novo" })
  expect(action.className).toContain("h-9!")
  expect(action.className).toContain("after:-inset-y-1")

  fireEvent.click(action)
  expect(onRetry).toHaveBeenCalledTimes(1)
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

it("offers to undo at the bottom, takes the taps only on the action, and changes the text of the same notice", async () => {
  const id = toastUndo("Gol de Guga registrado", vi.fn())
  const item = (await screen.findByText("Gol de Guga registrado")).closest("[data-sonner-toast]")
  expect(item?.getAttribute("data-y-position")).toBe("bottom")
  expect(item?.className).toContain("pointer-events-none!")
  expect(screen.getByRole("button", { name: "Desfazer" }).className).toContain("pointer-events-auto")

  toastUndo("Gol de Guga, assistência de Teteu", vi.fn(), { id })
  await screen.findByText("Gol de Guga, assistência de Teteu")
  expect(screen.getAllByRole("button", { name: "Desfazer" })).toHaveLength(1)
})

it("does not undo with the second tap of the double one that brought it up", async () => {
  const onUndo = vi.fn()
  toastUndo("Gol de Guga registrado", onUndo, { settleMs: 500 })
  const action = await screen.findByRole("button", { name: "Desfazer" })
  fireEvent.click(action)
  expect(onUndo).not.toHaveBeenCalled()

  await act(() => vi.advanceTimersByTimeAsync(500))
  fireEvent.click(action)
  expect(onUndo).toHaveBeenCalledOnce()
})

it("withdraws what can still be tapped, which does nothing on its way out, and leaves what only tells", async () => {
  const onAct = vi.fn()
  toastUndo("Gol de Guga registrado", onAct)
  toastRetry("Sem conexão.", onAct)
  toastUndo("Gol de Teteu registrado", onAct, { id: "changed" })
  toastNotice("Gol de Teteu desfeito", { id: "changed" })
  toastFailure("Gol de Rafa não foi registrado.")
  const undo = await screen.findByRole("button", { name: "Desfazer" })
  const retry = screen.getByRole("button", { name: "Tentar de novo" })

  withdrawActions()
  fireEvent.click(undo)
  fireEvent.click(retry)
  expect(onAct).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(300))
  await act(() => vi.advanceTimersByTimeAsync(300))
  expect(screen.queryByRole("button")).toBeNull()
  expect(screen.getByText("Gol de Teteu desfeito")).toBeDefined()
  expect(screen.getByRole("alert").textContent).toBe("Gol de Rafa não foi registrado.")
})

it("does nothing with one that was already on its way out when the actions were withdrawn", async () => {
  const onUndo = vi.fn()
  const id = toastUndo("Gol de Guga registrado", onUndo)
  const undo = await screen.findByRole("button", { name: "Desfazer" })
  toast.dismiss(id)
  withdrawActions()
  fireEvent.click(undo)

  expect(onUndo).not.toHaveBeenCalled()
})

it("takes the action of a notice that came after the others were withdrawn", async () => {
  const onUndo = vi.fn()
  withdrawActions()
  toastUndo("Gol de Guga registrado", onUndo)
  fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }))

  expect(onUndo).toHaveBeenCalledOnce()
})

it("keeps every failure readable, for longer than a notice, without stopping the taps under it", async () => {
  toastFailure("Gol de Guga não foi registrado.")
  toastFailure("Gol de Rafa não foi registrado.")
  const alerts = await screen.findAllByRole("alert")
  expect(alerts.map(({ textContent }) => textContent).sort()).toEqual([
    "Gol de Guga não foi registrado.",
    "Gol de Rafa não foi registrado.",
  ])
  for (const alert of alerts) {
    const item = alert.closest("[data-sonner-toast]")
    expect(item?.className).toContain("pointer-events-none!")
    expect(item?.getAttribute("data-expanded")).toBe("true")
    expect(alert.closest("[aria-live]")).not.toBeNull()
  }

  await act(() => vi.advanceTimersByTimeAsync(9_000))
  expect(screen.getAllByRole("alert")).toHaveLength(2)
  await act(() => vi.advanceTimersByTimeAsync(2_000))
  expect(screen.queryByRole("alert")).toBeNull()
})

it("does not cover the options of a sheet, and keeps the failures for when it closes", async () => {
  const globals = readFileSync("src/styles/globals.css", "utf8")
  const selector = /^(:root:has\([^{]*) \{\n\s+z-index/m.exec(globals)?.[1] ?? "none"
  const covered = () => [...document.querySelectorAll(selector)].map((toaster) => toaster.textContent)
  const sheet = (open: boolean) => (
    <Sheet open={open}>
      <SheetContent side="bottom">
        <SheetTitle>Deu o quê?</SheetTitle>
      </SheetContent>
    </Sheet>
  )
  toastFailure("Gol de Guga não foi registrado.")
  toastNotice("Gol de Rafa registrado")
  await screen.findByText("Gol de Rafa registrado")
  expect(covered()).toEqual([])
  const { rerender } = render(sheet(true))
  await screen.findByRole("dialog")
  expect(covered().sort()).toEqual(["Gol de Guga não foi registrado.", "Gol de Rafa registrado"])
  toastFailure("Gol de Dudu não foi registrado.")
  await act(() => vi.advanceTimersByTimeAsync(30_000))
  expect(screen.getAllByRole("alert")).toHaveLength(2)

  rerender(sheet(false))
  expect(covered()).toEqual([])
  await act(() => vi.advanceTimersByTimeAsync(9_000))
  expect(screen.getAllByRole("alert")).toHaveLength(2)
  await act(() => vi.advanceTimersByTimeAsync(2_000))
  expect(screen.queryByRole("alert")).toBeNull()
})
