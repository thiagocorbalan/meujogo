import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PlayerPicker, type PlayerPickerProps } from "./player-picker.tsx"

afterEach(cleanup)

const sections: PlayerPickerProps["sections"] = [
  {
    title: "Time Azul",
    vestHex: "#2F6FD6",
    players: [
      { id: "jo", name: "João", initials: "J" },
      { id: "du", name: "Dudu", fullName: "Eduardo Conceição", initials: "D" },
    ],
  },
  {
    title: "Time Preto",
    vestHex: "#1C1426",
    players: [{ id: "ma", name: "Marcão", initials: "M" }],
  },
]

function open(props: Partial<PlayerPickerProps> = {}) {
  const onChoose = vi.fn()
  render(<PlayerPicker label="Goleiro convidado" sections={sections} emptyMessage="Ninguém esperando." onChoose={onChoose} {...props} />)
  return onChoose
}

const search = (text: string) =>
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar jogador" }), { target: { value: text } })
const shownNames = () => screen.queryAllByRole("button").map(({ textContent }) => textContent)

it("lists the people of each section, and one tap chooses", () => {
  const onChoose = open()

  expect(screen.getByRole("group", { name: "Goleiro convidado" })).toBeDefined()
  const blue = within(screen.getByRole("list", { name: "Time Azul" }))
  expect(blue.getAllByRole("listitem")).toHaveLength(2)
  fireEvent.click(blue.getByRole("button", { name: /Dudu/ }))

  expect(onChoose).toHaveBeenCalledExactlyOnceWith("du")
})

it("blocks every row while the choice is being sent, and keeps the focus", () => {
  const onChoose = open({ disabled: true })

  const rows = screen.getAllByRole("button")
  rows[0].focus()
  rows.forEach((row) => fireEvent.click(row))

  expect(rows.every((row) => row.getAttribute("aria-disabled") === "true")).toBe(true)
  expect(document.activeElement).toBe(rows[0])
  expect(onChoose).not.toHaveBeenCalled()
})

describe("the search", () => {
  it.each([
    ["JOAO", "JJoão"],
    [" joão ", "JJoão"],
    ["conceicao", "DDudu"],
  ])("finds with %j, whatever the accents and the case", (typed, found) => {
    open()
    search(typed)

    expect(shownNames()).toEqual([found])
    expect(screen.queryByText("Time Preto")).toBeNull()
  })

  it("says in the live region that nobody has the name", () => {
    open()
    expect(screen.getByRole("status").textContent).toBe("")
    search("zico")

    expect(screen.getByRole("status").textContent).toBe("Ninguém com esse nome.")
    expect(shownNames()).toEqual([])
  })
})

it("says the message of the screen, without a search, when there is nobody", () => {
  open({ sections: [{ title: "Time Azul", players: [] }] })

  expect(screen.getByText("Ninguém esperando.")).toBeDefined()
  expect(screen.queryByRole("searchbox")).toBeNull()
  expect(screen.queryByText("Time Azul")).toBeNull()
})

it("without the search, has only the people", () => {
  open({ searchable: false })

  expect(screen.queryByRole("searchbox")).toBeNull()
  expect(shownNames()).toEqual(["JJoão", "DDudu", "MMarcão"])
})

it("keeps who cannot be chosen in the list, with the reason", () => {
  const goalkeeper = { id: "ma", name: "Marcão", initials: "M", meta: "Use Trocar goleiro", disabled: true }
  const onChoose = open({ sections: [{ title: "Goleiros", players: [goalkeeper] }] })
  const row = screen.getByRole("button", { name: /Marcão.*Use Trocar goleiro/ })
  fireEvent.click(row)

  expect(row.getAttribute("aria-disabled")).toBe("true")
  expect(onChoose).not.toHaveBeenCalled()
})
