import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { QuestionSheet } from "./question-sheet"
import { leaveSlowly } from "./testing"

afterEach(cleanup)

const onHold = vi.fn<(isHeld: boolean) => void>()
const sheet = (isOpen: boolean) => (
  <QuestionSheet isOpen={isOpen} onClose={() => {}} onHold={onHold}>
    Quem marcou?
  </QuestionSheet>
)

function openToLeaveSlowly() {
  const finish = leaveSlowly()
  onHold.mockClear()
  const shown = render(sheet(true))
  expect(onHold).toHaveBeenLastCalledWith(true)
  shown.rerender(sheet(false))
  return { ...shown, finish }
}

test("holds the screen until it is out of it", async () => {
  const { finish } = openToLeaveSlowly()
  expect(screen.getByText("Quem marcou?")).toBeDefined()
  expect(onHold).toHaveBeenLastCalledWith(true)

  finish()
  await waitFor(() => expect(onHold).toHaveBeenLastCalledWith(false))
  expect(screen.queryByText("Quem marcou?")).toBeNull()
})

test("lets go of the screen when it is taken away on the way out", () => {
  const { unmount } = openToLeaveSlowly()
  unmount()

  expect(onHold).toHaveBeenLastCalledWith(false)
})
