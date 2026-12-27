import * as React from "react"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { AttributeRating, type AttributeRatingProps, type AttributeValues } from "./attribute-rating.tsx"

afterEach(cleanup)

function pressedIn(group: string) {
  return within(screen.getByRole("group", { name: group }))
    .getAllByRole("button", { pressed: true })
    .map((option) => option.textContent)
}

it("shows the three attributes with the three levels of each", () => {
  render(<AttributeRating label="Atributos de Dudu" value={{}} onChange={() => {}} />)

  const rating = within(screen.getByRole("group", { name: "Atributos de Dudu" }))
  const levels = (name: string) =>
    within(rating.getByRole("group", { name }))
      .getAllByRole("button")
      .map((option) => option.textContent)
  expect(levels("Habilidade")).toEqual(["Básica", "Média", "Alta"])
  expect(levels("Posição em campo")).toEqual(["Recuado", "Meio", "Avançado"])
  expect(levels("Velocidade")).toEqual(["Lento", "Normal", "Rápido"])
  expect(rating.queryAllByRole("button", { pressed: true })).toEqual([])
})

it("marks the current level of each attribute", () => {
  render(
    <AttributeRating label="Atributos" value={{ skill: "high", fieldPosition: "midfield", pace: "slow" }} onChange={() => {}} />
  )

  expect(pressedIn("Habilidade")).toEqual(["Alta"])
  expect(pressedIn("Posição em campo")).toEqual(["Meio"])
  expect(pressedIn("Velocidade")).toEqual(["Lento"])
})

it("changes one attribute and keeps the others", () => {
  const onChange = vi.fn()
  render(<AttributeRating label="Atributos" value={{ skill: "high", pace: "slow" }} onChange={onChange} />)

  fireEvent.click(screen.getByRole("button", { name: "Avançado" }))

  expect(onChange).toHaveBeenCalledExactlyOnceWith({ skill: "high", pace: "slow", fieldPosition: "attack" })
})

it("lets a level be unchosen only when a second tap clears it", () => {
  function Rating({ whenChosenAgain }: Pick<AttributeRatingProps, "whenChosenAgain">) {
    const [value, setValue] = React.useState<Partial<AttributeValues>>({ skill: "high" })
    return <AttributeRating label="Atributos" value={value} onChange={setValue} whenChosenAgain={whenChosenAgain} />
  }
  const { rerender } = render(<Rating />)
  fireEvent.click(screen.getByRole("button", { name: "Alta" }))
  expect(pressedIn("Habilidade")).toEqual(["Alta"])

  rerender(<Rating whenChosenAgain="clear" />)
  fireEvent.click(screen.getByRole("button", { name: "Alta" }))
  expect(screen.queryAllByRole("button", { pressed: true })).toEqual([])
})

it("locks every level when disabled", () => {
  render(<AttributeRating label="Atributos" value={{}} onChange={() => {}} disabled />)

  expect(screen.getAllByRole<HTMLButtonElement>("button").every((level) => level.disabled)).toBe(true)
})

it("reports the current level as chosen, and keeps it marked, when a tap confirms it", () => {
  const onChange = vi.fn()
  const value = { skill: "medium", fieldPosition: "midfield", pace: "medium" } as const
  render(<AttributeRating label="Atributos" value={value} onChange={onChange} whenChosenAgain="confirm" />)

  fireEvent.click(screen.getByRole("button", { name: "Média" }))

  expect(onChange).toHaveBeenCalledExactlyOnceWith(value)
  expect(pressedIn("Habilidade")).toEqual(["Média"])
})

it("names each attribute with the player it is about", () => {
  render(<AttributeRating label="Atributos de Dudu" subject="Dudu" value={{}} onChange={() => {}} />)

  expect(screen.getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual([
    "Atributos de Dudu",
    "Habilidade, Dudu",
    "Posição em campo, Dudu",
    "Velocidade, Dudu",
  ])
})
