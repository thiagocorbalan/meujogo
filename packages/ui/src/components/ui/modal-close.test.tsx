import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { msSinceModalClose } from "../../lib/modal-close.ts"
import { AlertDialog } from "./alert-dialog.tsx"
import { Dialog } from "./dialog.tsx"
import { Sheet } from "./sheet.tsx"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it.each([
  ["sheet", Sheet],
  ["dialog", Dialog],
  ["alert dialog", AlertDialog],
])("counts from when a %s closes, or goes away open", (_, Modal) => {
  const { rerender, unmount } = render(<Modal open />)
  vi.advanceTimersByTime(1000)
  rerender(<Modal open={false} />)
  vi.advanceTimersByTime(300)
  expect(msSinceModalClose()).toBe(300)

  rerender(<Modal open />)
  vi.advanceTimersByTime(1000)
  unmount()
  expect(msSinceModalClose()).toBe(0)
})
