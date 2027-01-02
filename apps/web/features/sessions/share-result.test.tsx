import { toast, Toaster } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { closed, result } from "./closing-test-support"
import { rankingOf } from "./day-ranking-testing"
import { ShareResult } from "./share-result"

const share = vi.fn<(data: ShareData) => Promise<void>>()
const writeText = vi.fn<(text: string) => Promise<void>>()
const COPIED = "Resultado copiado."

beforeEach(() => {
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  share.mockResolvedValue()
  writeText.mockResolvedValue()
  vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator) as object, { share, clipboard: { writeText } }))
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const without = (...features: ("share" | "clipboard")[]) =>
  features.forEach((feature) => Object.defineProperty(navigator, feature, { value: undefined }))
const button = () => screen.getByRole("button", { name: "Compartilhar", hidden: true })
const shownText = () => screen.queryByRole<HTMLTextAreaElement>("textbox", { name: "Resultado da sessão" })

function open() {
  render(
    <>
      <ShareResult slug="racha" session={closed} result={result} ranking={rankingOf()} />
      <Toaster />
    </>
  )
}

/** What the promises of the browser lead to. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve)))

test("hands the text to the phone in the tap itself, once", async () => {
  open()
  fireEvent.click(button())
  expect(share).toHaveBeenCalledOnce()
  fireEvent.click(button())
  await settle()

  expect(share).toHaveBeenCalledOnce()
  const [{ text }] = share.mock.calls[0]!
  expect(text).toContain("Campeão: Time Preto")
  expect(text?.endsWith(`\n${window.location.origin}/g/racha/sessions/${closed.id}`)).toBe(true)
  expect(writeText).not.toHaveBeenCalled()

  fireEvent.click(button())
  expect(share).toHaveBeenCalledTimes(2)
  await settle()
})

test("giving up is not a failure, and copies nothing", async () => {
  share.mockRejectedValue(new DOMException("Canceled", "AbortError"))
  open()
  fireEvent.click(button())
  await settle()

  expect(writeText).not.toHaveBeenCalled()
  expect(screen.queryByText(COPIED)).toBeNull()
  expect(shownText()).toBeNull()
})

test.each([
  ["cannot share", () => without("share")],
  ["fails to share", () => void share.mockRejectedValue(new DOMException("Not allowed", "NotAllowedError"))],
])("a phone that %s copies the text, and says so", async (_, prepare) => {
  prepare()
  open()
  fireEvent.click(button())

  expect(await screen.findByText(COPIED)).toBeDefined()
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Campeão: Time Preto"))
  expect(shownText()).toBeNull()
})

test.each([
  ["has no copy", () => without("share", "clipboard")],
  [
    "refuses to copy",
    () => {
      without("share")
      writeText.mockRejectedValue(new DOMException("Not allowed", "NotAllowedError"))
    },
  ],
])("a browser that %s shows the text selected, and gives the focus back", async (_, prepare) => {
  prepare()
  open()
  fireEvent.click(button())
  await waitFor(() => expect(document.activeElement).toBe(shownText()))
  const text = shownText()!

  expect(text.value).toContain("Campeão: Time Preto")
  expect(text.value.slice(text.selectionStart, text.selectionEnd)).toBe(text.value)
  expect(screen.queryByText(COPIED)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }))
  await waitFor(() => expect(document.activeElement).toBe(button()))
})
