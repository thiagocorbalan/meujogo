import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { BehindModals } from "./behind-modals"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const byFinger = { detail: 1 }
const byKeyboard = { detail: 0 }

function show() {
  const [onGoal, onPress, onAnswer] = [vi.fn(), vi.fn(), vi.fn()]
  const screenWith = (isOpen: boolean) => (
    <BehindModals>
      <button onClick={onGoal} onMouseDown={onPress}>
        Goal
      </button>
      <Sheet open={isOpen}>
        <SheetContent>
          <button onClick={onAnswer}>Answer</button>
        </SheetContent>
      </Sheet>
    </BehindModals>
  )
  const { rerender } = render(screenWith(true))
  const press = (name: string, how: { detail: number }) => {
    const button = screen.getByRole("button", { name, hidden: true })
    if (how.detail > 0) fireEvent.mouseDown(button, how)
    fireEvent.click(button, how)
  }
  return { onGoal, onPress, onAnswer, press, setOpen: (isOpen: boolean) => rerender(screenWith(isOpen)) }
}

test("the second tap of the one that closed a modal does nothing behind it", () => {
  const { press, setOpen, onGoal, onPress } = show()
  vi.advanceTimersByTime(1000)
  setOpen(false)
  vi.advanceTimersByTime(499)
  press("Goal", byFinger)

  expect(onGoal).not.toHaveBeenCalled()
  expect(onPress).not.toHaveBeenCalled()
})

test("a tap after that instant works at once", () => {
  const { press, setOpen, onGoal } = show()
  setOpen(false)
  vi.advanceTimersByTime(500)
  press("Goal", byFinger)

  expect(onGoal).toHaveBeenCalledTimes(1)
})

test("the keyboard does not wait", () => {
  const { press, setOpen, onGoal } = show()
  setOpen(false)
  press("Goal", byKeyboard)

  expect(onGoal).toHaveBeenCalledTimes(1)
})

test("a modal that opens right after another takes its taps", () => {
  const { press, setOpen, onAnswer } = show()
  setOpen(false)
  setOpen(true)
  press("Answer", byFinger)

  expect(onAnswer).toHaveBeenCalledTimes(1)
})
