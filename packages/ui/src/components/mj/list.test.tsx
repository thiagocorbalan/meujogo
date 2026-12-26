import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { StatusChip } from "./list.tsx"

afterEach(cleanup)

function dotOf(label: string) {
  return screen.getByText(label).querySelector('[aria-hidden="true"]')
}

describe("StatusChip", () => {
  it("marks an absent player with the neutral dot, never the error color", () => {
    render(<StatusChip dot="absent">Não vai</StatusChip>)

    const dot = dotOf("Não vai")
    expect(dot?.classList.contains("bg-muted-foreground")).toBe(true)
    expect(dot?.classList.contains("bg-error")).toBe(false)
  })

  it("marks a confirmed player with the success dot", () => {
    render(<StatusChip dot="confirmed">Confirmado</StatusChip>)

    expect(dotOf("Confirmado")?.classList.contains("bg-success")).toBe(true)
  })
})
