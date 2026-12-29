import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { AddressField } from "./address-field.tsx"

afterEach(cleanup)

it("reports the address and the link of the map, each on its own", () => {
  const onChange = vi.fn()
  render(<AddressField address="Rua A" mapsUrl="" onChange={onChange} />)

  fireEvent.change(screen.getByRole("textbox", { name: "Endereço" }), { target: { value: "Rua B" } })
  fireEvent.change(screen.getByRole("textbox", { name: "Link do mapa (opcional)" }), { target: { value: "https://maps.app/x" } })

  expect(onChange.mock.calls).toEqual([[{ address: "Rua B" }], [{ mapsUrl: "https://maps.app/x" }]])
})

it("links each error to its field", () => {
  render(
    <AddressField address="" mapsUrl="maps" onChange={() => {}} errors={{ mapsUrl: "Cole um link que comece com http://." }} />
  )

  const link = screen.getByRole("textbox", { name: "Link do mapa (opcional)" })
  expect(link.getAttribute("aria-invalid")).toBe("true")
  expect(link.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
  expect(screen.getByRole("textbox", { name: "Endereço" }).getAttribute("aria-invalid")).toBeNull()
})
