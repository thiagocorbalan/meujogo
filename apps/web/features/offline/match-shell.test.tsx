import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { MatchShell } from "./match-shell"

afterEach(cleanup)

it("says there is no connection, and trying again reloads the page", () => {
  const reload = vi.fn()
  render(<MatchShell reload={reload} />)

  expect(screen.getByRole("alert").textContent).toContain("Sem conexão. Tenta de novo em instantes.")
  fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))
  expect(reload).toHaveBeenCalledOnce()
})
