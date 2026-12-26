import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import Page from "./page"

vi.mock("../../../lib/auth-client", () => ({ authClient: {} }))

afterEach(cleanup)

test("welcomes a person without a group, with sign out as the only action", () => {
  render(<Page />)

  expect(screen.getByRole("heading", { level: 1, name: "Bora montar o seu racha?" })).toBeDefined()
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Sair"])
})
