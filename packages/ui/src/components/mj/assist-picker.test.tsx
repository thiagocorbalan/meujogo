import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { AssistPicker } from "./assist-picker.tsx"

afterEach(cleanup)

const PLAYERS = [
  { id: "g", name: "Guga", initials: "GU" },
  { id: "t", name: "Teteu", initials: "TE" },
]

it("asks who gave the assist among the teammates, or that there was none", () => {
  const onChoose = vi.fn()
  const onSkip = vi.fn()
  render(<AssistPicker hex="#D93636" players={PLAYERS} onChoose={onChoose} onSkip={onSkip} durationMs={5000} />)
  const panel = within(screen.getByRole("region", { name: "Assistência de?" }))
  const buttons = panel.getAllByRole("button")
  expect(buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
    "Assistência de Guga",
    "Assistência de Teteu",
    "Sem assistência",
  ])
  expect(buttons.every((button) => button.classList.contains("min-h-12"))).toBe(true)

  fireEvent.click(panel.getByRole("button", { name: "Assistência de Teteu" }))
  fireEvent.click(panel.getByRole("button", { name: "Sem assistência" }))
  expect(onChoose).toHaveBeenCalledExactlyOnceWith("t")
  expect(onSkip).toHaveBeenCalledOnce()
})

it("empties the rail in the time of the step, and hides it from who asked for less motion", () => {
  const { container } = render(
    <AssistPicker color="red" players={PLAYERS} onChoose={vi.fn()} onSkip={vi.fn()} durationMs={5000} />
  )

  const rail = container.querySelector<HTMLElement>(".mj-drain")
  expect(rail?.style.animationDuration).toBe("5000ms")
  expect(rail?.classList.contains("motion-reduce:hidden")).toBe(true)
})

it("waiting, ignores the tap", () => {
  const onTap = vi.fn()
  render(<AssistPicker hex="#D93636" players={PLAYERS} onChoose={onTap} onSkip={onTap} durationMs={5000} waiting />)
  const buttons = screen.getAllByRole("button")
  buttons.forEach((button) => fireEvent.click(button))

  expect(onTap).not.toHaveBeenCalled()
  expect(buttons.every((button) => button.getAttribute("aria-disabled") === "true")).toBe(true)
})
