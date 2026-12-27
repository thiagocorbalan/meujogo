import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import NotFound from "./not-found"

afterEach(cleanup)

test("says the page does not exist, under the faded symbol, and leads to the start", () => {
  render(<NotFound />)

  expect(screen.getByRole("heading", { level: 1, name: "Esta página não existe." })).toBeDefined()
  expect(document.querySelector('[data-slot="brand-mark"]')).not.toBeNull()
  expect(screen.getByRole("link", { name: "Ir para o início" }).getAttribute("href")).toBe("/")
})
