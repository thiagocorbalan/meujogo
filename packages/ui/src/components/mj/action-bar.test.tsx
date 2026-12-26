import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { ActionBar } from "./action-bar.tsx"

afterEach(cleanup)

it("keeps the action at the foot of the screen", () => {
  render(
    <ActionBar data-testid="bar">
      <button type="submit">Adicionar 18 jogadores</button>
    </ActionBar>
  )

  const bar = screen.getByTestId("bar")
  expect(bar.contains(screen.getByRole("button", { name: "Adicionar 18 jogadores" }))).toBe(true)
  expect(bar.classList.contains("sticky")).toBe(true)
  expect(bar.classList.contains("bottom-0")).toBe(true)
})
