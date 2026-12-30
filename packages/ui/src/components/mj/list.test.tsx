import type * as React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ListGroup, ListRow, StatusChip } from "./list.tsx"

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

describe("ListRow", () => {
  it("uses the given link component, so the app can change the screen without a reload", () => {
    const RouterLink = (props: React.ComponentProps<"a">) => <a data-router-link {...props} />
    render(<ListRow title="Regras" href="/g/racha/rules" linkComponent={RouterLink} />)

    const link = screen.getByRole("link", { name: "Regras" })
    expect(link.getAttribute("href")).toBe("/g/racha/rules")
    expect(link.hasAttribute("data-router-link")).toBe(true)
  })

  it("writes that the row is the chosen one, besides the color", () => {
    render(<ListRow title="Dudu" selected onClick={() => {}} />)

    const row = screen.getByRole("button", { name: /^Dudu/ })
    expect(row.getAttribute("aria-current")).toBe("true")
    expect(screen.getByRole("img", { name: "Sua escolha" })).toBeDefined()
  })

  it("cuts a long text, unless the row can grow", () => {
    render(
      <>
        <ListRow title="Curta" meta="Uma explicação" />
        <ListRow title="Alta" meta="Outra explicação" height="auto" />
      </>
    )

    expect(screen.getByText("Uma explicação").classList.contains("truncate")).toBe(true)
    expect(screen.getByText("Outra explicação").classList.contains("truncate")).toBe(false)
  })

  it("does nothing while disabled, but keeps the focus so that the reason can be read", () => {
    const onClick = vi.fn()
    render(<ListRow title="Dudu" meta="Lesionado" disabled onClick={onClick} />)

    const row = screen.getByRole("button", { name: /^Dudu/ })
    row.focus()
    fireEvent.click(row)

    expect(row.getAttribute("aria-disabled")).toBe("true")
    expect(document.activeElement).toBe(row)
    expect(onClick).not.toHaveBeenCalled()
  })
})

it("ties an error to the row that has it", () => {
  render(
    <ListGroup>
      <ListRow title="Time Azul" error="Essa cor não vale." onClick={() => {}} />
      <ListRow title="Time Preto" onClick={() => {}} />
    </ListGroup>
  )

  const [invalid, valid] = screen.getAllByRole("button")
  expect(document.getElementById(invalid.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Essa cor não vale.")
  expect(invalid.closest("[data-invalid]")).not.toBeNull()
  expect(invalid.textContent).toBe("Time Azul")
  expect(valid.hasAttribute("aria-describedby")).toBe(false)
  expect(valid.closest("[data-invalid]")).toBeNull()
})
