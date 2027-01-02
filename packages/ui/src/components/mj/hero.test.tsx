import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HeroAction } from "./hero.tsx"

afterEach(cleanup)

describe("HeroAction", () => {
  it("as an outline has the height of the white pill, without its fill", () => {
    const onClick = vi.fn()
    render(
      <HeroAction variant="outline" onClick={onClick}>
        Estou lesionado
      </HeroAction>
    )

    const action = screen.getByRole("button", { name: "Estou lesionado" })
    fireEvent.click(action)
    expect(onClick).toHaveBeenCalledOnce()
    expect([action.classList.contains("bg-white"), action.classList.contains("h-button")]).toEqual([false, true])
  })

  it("is a white pill by default", () => {
    render(<HeroAction>Vou jogar</HeroAction>)

    const { classList } = screen.getByRole("button", { name: "Vou jogar" })
    expect([classList.contains("bg-white"), classList.contains("h-button")]).toEqual([true, true])
  })
})
