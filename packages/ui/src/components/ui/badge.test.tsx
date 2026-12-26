import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { Badge } from "./badge.tsx"

afterEach(cleanup)

describe("Badge", () => {
  it("marks absence with the neutral dot, never the error color", () => {
    render(<Badge variant="absent">Não vai</Badge>)

    const badge = screen.getByText("Não vai")
    expect(badge.classList.contains("before:bg-muted-foreground")).toBe(true)
    expect(badge.classList.contains("before:bg-error")).toBe(false)
  })

  it("marks an error with the error dot", () => {
    render(<Badge variant="destructive">Falhou</Badge>)

    const badge = screen.getByText("Falhou")
    expect(badge.classList.contains("before:bg-error")).toBe(true)
    expect(badge.classList.contains("before:bg-muted-foreground")).toBe(false)
  })
})
