import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { SimulationBanner } from "./simulation-banner.tsx"

afterEach(cleanup)

it("says that nothing is saved, stuck to the top and above the veil of a sheet", () => {
  render(<SimulationBanner />)

  const banner = screen.getByRole("note")
  expect(banner.textContent).toBe("SIMULAÇÃO · nada é gravado")
  expect(["sticky", "top-0", "z-60"].filter((name) => !banner.classList.contains(name))).toEqual([])
})
