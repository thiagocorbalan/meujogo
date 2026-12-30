import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PlayerCheckRow } from "./player-check-row.tsx"

afterEach(cleanup)

it("marks a player by the box or by the name", () => {
  const onChange = vi.fn()
  render(<PlayerCheckRow name="Dudu" initials="DU" isChecked={false} onChange={onChange} />)
  fireEvent.click(screen.getByRole("checkbox", { name: "Dudu" }))
  fireEvent.click(screen.getByText("Dudu"))

  expect(onChange.mock.calls).toEqual([[true], [true]])
})

it("keeps the focus, and the mark, while it cannot change", () => {
  const onChange = vi.fn()
  render(<PlayerCheckRow name="Dudu" initials="DU" isChecked isBusy onChange={onChange} />)
  const box = screen.getByRole("checkbox", { name: "Dudu" })
  box.focus()
  fireEvent.click(box)

  expect(onChange).not.toHaveBeenCalled()
  expect(box.getAttribute("aria-checked")).toBe("true")
  expect(document.activeElement).toBe(box)
})
