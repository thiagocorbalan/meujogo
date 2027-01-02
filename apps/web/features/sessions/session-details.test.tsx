import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import { SessionDetails } from "./session-details"
import { sessionOf } from "./test-support"

afterEach(cleanup)

test("a single match lasts the whole game", () => {
  render(<SessionDetails session={sessionOf({ matchFormat: "single", plannedMatches: 1 })} />)
  const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent

  expect(valueOf("Partidas planejadas")).toBe("1")
  expect(valueOf("Duração da partida")).toBe("75 min")
})
