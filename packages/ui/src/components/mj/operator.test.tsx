import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { OperatorActions, PlayerRow, TeamPanel } from "./operator.tsx"

afterEach(cleanup)

describe("TeamPanel", () => {
  it("takes any color, and reads the goals with their word", () => {
    render(
      <TeamPanel hex="#0A1A3A" name="Marinho" goals={1}>
        <PlayerRow name="Guga" initials="GU" />
      </TeamPanel>
    )

    const panel = screen.getByRole("region", { name: "Marinho" })
    expect(panel.querySelector("[data-slot=vest]")?.getAttribute("data-color")).toBe("#0A1A3A")
    expect(panel.querySelector("header")?.textContent).toBe("Marinho1 gol")
  })
})

describe("PlayerRow", () => {
  it("scores with one tap", () => {
    const onScore = vi.fn()
    render(<PlayerRow name="Guga" initials="GU" goals={1} onScore={onScore} />)

    fireEvent.click(screen.getByRole("button", { name: "Marcar gol de Guga, 1 gol na partida" }))
    expect(onScore).toHaveBeenCalledOnce()
  })

  it("disabled, ignores the tap and keeps the focus", () => {
    const onScore = vi.fn()
    const row = (disabled: boolean) => <PlayerRow name="Guga" initials="GU" onScore={onScore} disabled={disabled} />
    const { rerender } = render(row(false))
    const button = screen.getByRole("button", { name: "Marcar gol de Guga" })
    button.focus()
    rerender(row(true))
    fireEvent.click(button)

    expect(onScore).not.toHaveBeenCalled()
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(document.activeElement).toBe(button)
  })

  it("waiting, ignores the tap without looking different", () => {
    const onScore = vi.fn()
    render(<PlayerRow name="Guga" initials="GU" onScore={onScore} waiting />)
    const button = screen.getByRole("button", { name: "Marcar gol de Guga" })
    fireEvent.click(button)

    expect(onScore).not.toHaveBeenCalled()
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(button.className).not.toContain("opacity")
  })
})

describe("OperatorActions", () => {
  it("offers to undo only when there is a way to", () => {
    const { rerender } = render(<OperatorActions onOwnGoal={vi.fn()} onPenalty={vi.fn()} />)
    const names = () => screen.getAllByRole("button").map((button) => button.textContent)
    expect(names()).toEqual(["Gol contra", "Pênalti"])

    rerender(<OperatorActions onOwnGoal={vi.fn()} onPenalty={vi.fn()} onUndo={vi.fn()} />)
    expect(names()).toEqual(["Gol contra", "Pênalti", "Desfazer último"])
  })

  it("with nothing left to undo, ignores the tap and keeps the focus", () => {
    const onUndo = vi.fn()
    const { rerender } = render(<OperatorActions onUndo={onUndo} />)
    const undo = screen.getByRole("button", { name: "Desfazer último" })
    undo.focus()
    rerender(<OperatorActions onUndo={onUndo} undoDisabled />)
    fireEvent.click(undo)

    expect(onUndo).not.toHaveBeenCalled()
    expect(undo.getAttribute("aria-disabled")).toBe("true")
    expect(document.activeElement).toBe(undo)
  })
})
