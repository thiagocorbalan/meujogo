import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { MatchTimer } from "@meujogo/ui/components/mj/match-timer"

afterEach(cleanup)

test("the button says what it does to the clock", () => {
  const onToggle = vi.fn()
  const { rerender } = render(<MatchTimer remaining={438} duration={600} onToggle={onToggle} />)
  fireEvent.click(screen.getByRole("button", { name: "Pausar o cronômetro" }))
  expect(onToggle).toHaveBeenCalledOnce()

  rerender(<MatchTimer remaining={438} duration={600} paused onToggle={onToggle} />)
  expect(screen.getByRole("button", { name: "Retomar o cronômetro" })).toBeDefined()
  expect(screen.getByRole("timer", { name: "07:18 pausado" })).toBeDefined()
})

test("who only watches has no button", () => {
  render(<MatchTimer remaining={0} duration={600} label="Acabou o tempo" />)

  expect(screen.getByRole("timer", { name: "00:00 Acabou o tempo" })).toBeDefined()
  expect(screen.queryByRole("button")).toBeNull()
})

test("a match of 300 minutes counts them all, without turning into hours", () => {
  render(<MatchTimer remaining={300 * 60} duration={300 * 60} />)

  expect(screen.getByRole("timer", { name: "300:00 restantes" }).textContent).toBe("300:00")
})
