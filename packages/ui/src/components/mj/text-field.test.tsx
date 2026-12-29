import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { TextField } from "./text-field.tsx"

afterEach(cleanup)

it("ties the fixed text and the error to the field, and keeps the label as its name", () => {
  render(<TextField label="Endereço" leading="meujogo.app/g/" value="racha" onChange={() => {}} error="Tenta outro." />)

  const field = screen.getByRole("textbox", { name: "Endereço" })
  const described = (field.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent)
  expect(described).toEqual(["meujogo.app/g/", "Tenta outro."])
})
