import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HeroAction } from "./hero.tsx"

afterEach(cleanup)

describe("HeroAction", () => {
  it("as text is a 44 px button without a pill, for what comes after the main answer", () => {
    const onClick = vi.fn()
    render(
      <HeroAction variant="text" onClick={onClick}>
        Estou lesionado
      </HeroAction>
    )

    const action = screen.getByRole("button", { name: "Estou lesionado" })
    fireEvent.click(action)
    expect(onClick).toHaveBeenCalledOnce()
    expect(action.classList.contains("min-h-11")).toBe(true)
    expect(action.classList.contains("h-button")).toBe(false)
  })

  it("is a white pill by default", () => {
    render(<HeroAction>Vou jogar</HeroAction>)

    const { classList } = screen.getByRole("button", { name: "Vou jogar" })
    expect([classList.contains("bg-white"), classList.contains("h-button")]).toEqual([true, true])
  })
})
