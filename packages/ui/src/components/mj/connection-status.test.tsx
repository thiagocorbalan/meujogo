import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { ConnectionStatus } from "./connection-status.tsx"
import { TimelineRow } from "./timeline-row.tsx"

afterEach(cleanup)

const status = () => screen.getByRole("status", { name: "Conexão" })

it("writes the state in a region that was already there, so that it is read out", () => {
  const { rerender } = render(<ConnectionStatus />)
  const region = status()
  expect(region.textContent).toBe("")
  rerender(<ConnectionStatus kind="offline">Sem conexão</ConnectionStatus>)

  expect(status()).toBe(region)
  expect(region.textContent).toBe("Sem conexão")
})

it("a row that waits to be sent says it, and not only by the icon", () => {
  render(
    <ul>
      <TimelineRow hex="#FFFFFF" teamName="Branco" icon="M0 0" isPending>
        Gol de Guga
      </TimelineRow>
      <TimelineRow hex="#FFFFFF" teamName="Branco" icon="M0 0">
        Gol de Dudu
      </TimelineRow>
    </ul>
  )

  const [waiting, sent] = screen.getAllByRole("listitem")
  expect(waiting?.textContent).toContain("Ainda não enviado")
  expect(sent?.textContent).not.toContain("Ainda não enviado")
})
