import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SettledArea } from "./settled-area"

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
  const onSave = vi.fn()
  render(
    <SettledArea>
      <a href="#elsewhere">Leave</a>
      <button onClick={onSave}>Save</button>
    </SettledArea>
  )
  return {
    onSave,
    /** Whether the browser goes on to the link. */
    follow: (how: { detail: number }) => fireEvent.click(screen.getByRole("link"), how),
    save: (how: { detail: number }) => fireEvent.click(screen.getByRole("button"), how),
  }
}

test("the second tap of a double one leads nowhere and saves nothing", () => {
  const { follow, save, onSave } = show()
  vi.advanceTimersByTime(499)
  save(byFinger)

  expect(follow(byFinger)).toBe(false)
  expect(onSave).not.toHaveBeenCalled()
})

test("a tap after that instant works at once", () => {
  const { follow, save, onSave } = show()
  vi.advanceTimersByTime(500)
  save(byFinger)

  expect(follow(byFinger)).toBe(true)
  expect(onSave).toHaveBeenCalledTimes(1)
})

test("the keyboard does not wait", () => {
  const { follow, save, onSave } = show()
  save(byKeyboard)

  expect(follow(byKeyboard)).toBe(true)
  expect(onSave).toHaveBeenCalledTimes(1)
})
