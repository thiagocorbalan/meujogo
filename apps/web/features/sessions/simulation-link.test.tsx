import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import { SimulationLink } from "./simulation-link"

afterEach(cleanup)

test.each([
  ["owner", "/g/bolinha/simulation"],
  ["admin", "/g/bolinha/simulation"],
  ["moderator", undefined],
  ["player", undefined],
] as const)("leads the %s to %s", (role, path) => {
  render(<SimulationLink group={{ slug: "bolinha", role }} />)

  expect(screen.queryByRole("link", { name: "Simular uma partida" })?.getAttribute("href")).toBe(path)
})
