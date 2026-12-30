import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { VestPicker, type VestPickerProps } from "./vest-picker.tsx"

afterEach(cleanup)

const yellow = { name: "Amarelo", hex: "#F2C200" }
const red = { name: "Vermelho", hex: "#D93636" }
const black = { name: "Preto", hex: "#1C1426" }
const blue = { name: "Azul", hex: "#2F6FD6" }
const green = { name: "Verde", hex: "#2E9E4F" }

function open(props: Partial<VestPickerProps> = {}) {
  const onChoose = vi.fn()
  const onAdd = vi.fn()
  render(
    <VestPicker
      label="Cor do Time Amarelo"
      vests={[
        { ...yellow, isDefault: true },
        { ...black, isDefault: true },
        { ...blue, isDefault: false },
        { ...red, isDefault: false },
      ]}
      value={yellow}
      otherTeams={[{ name: "Time Preto", vest: black }]}
      onChoose={onChoose}
      addLabel="Adicionar cor à quadra"
      palette={[yellow, black, blue, green]}
      validate={() => ({})}
      comparableName={(name) => name.replace(/\s+/g, " ").toLowerCase()}
      onAdd={onAdd}
      {...props}
    />
  )
  return { onChoose, onAdd }
}

const button = (name: string) => screen.getByRole("button", { name })
const namesIn = (group: string) =>
  within(screen.getByRole("group", { name: group }))
    .getAllByRole("button")
    .map(({ textContent }) => textContent)

describe("the colors of the venue", () => {
  it("come in two sections, and one tap chooses", () => {
    const { onChoose } = open()

    expect(screen.getByRole("group", { name: "Cor do Time Amarelo" })).toBeDefined()
    expect(namesIn("Padrão")).toEqual(["Amarelo", "Preto Time Preto"])
    expect(namesIn("Extras")).toEqual(["Azul", "Vermelho"])
    fireEvent.click(button("Azul"))

    expect(onChoose).toHaveBeenCalledExactlyOnceWith(blue)
  })

  it("leave out the section that has no color", () => {
    open({ vests: [{ ...yellow, isDefault: true }] })

    expect(screen.queryByRole("group", { name: "Extras" })).toBeNull()
  })

  it("mark the color the team has now", () => {
    open()

    expect(button("Amarelo").getAttribute("aria-pressed")).toBe("true")
    expect(button("Azul").getAttribute("aria-pressed")).toBe("false")
  })

  it("block the color of another team and write whose it is", () => {
    const { onChoose } = open()

    const taken = button("Preto Time Preto")
    fireEvent.click(taken)

    expect(taken.hasAttribute("disabled")).toBe(true)
    expect(onChoose).not.toHaveBeenCalled()
  })

  it("block a color with the name of another team, even in another shade", () => {
    open({ otherTeams: [{ name: "Time azul", vest: { name: "azul", hex: "#0000FF" } }] })

    expect(button("Azul Time azul").hasAttribute("disabled")).toBe(true)
  })

  it("show the color of the team as marked when the venue does not have it", () => {
    open({ value: { name: "Creme", hex: "#FFF6D6" } })

    expect(button("Creme").getAttribute("aria-pressed")).toBe("true")
    expect(namesIn("Padrão")).not.toContain("Creme")
    expect(namesIn("Extras")).not.toContain("Creme")
  })
})

describe("a new color", () => {
  async function openSheet() {
    button("Adicionar cor à quadra").focus()
    fireEvent.click(button("Adicionar cor à quadra"))
    return within(await screen.findByRole("dialog", { name: "Adicionar cor à quadra" }))
  }

  function fill(sheet: Awaited<ReturnType<typeof openSheet>>, { name, hex }: { name: string; hex: string }) {
    fireEvent.change(sheet.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: hex } })
    fireEvent.change(sheet.getByRole("textbox", { name: "Nome da cor" }), { target: { value: name } })
    fireEvent.click(sheet.getByRole("button", { name: "Adicionar cor à quadra" }))
  }

  it("is reported apart from the ones of the venue, and the focus goes back", async () => {
    const { onAdd, onChoose } = open()
    fill(await openSheet(), { name: " Azul-marinho ", hex: "0a1a3a" })

    expect(onAdd).toHaveBeenCalledExactlyOnceWith({ name: "Azul-marinho", hex: "#0A1A3A" })
    expect(onChoose).not.toHaveBeenCalled()
    await waitFor(() => expect(document.activeElement).toBe(button("Adicionar cor à quadra")))
  })

  it("carries the text of who uses it", () => {
    open({ addLabel: "Usar outra cor", addHint: "Vale só neste jogo." })

    const add = button("Usar outra cor")
    expect(document.getElementById(add.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Vale só neste jogo.")
    expect(screen.queryByText("Adicionar cor à quadra")).toBeNull()
  })

  it("offers from the palette only what the lists do not have", async () => {
    open()
    const sheet = await openSheet()

    expect(sheet.getByRole("button", { name: "Verde" })).toBeDefined()
    expect(sheet.queryByRole("button", { name: /Amarelo|Preto|Azul/ })).toBeNull()
  })

  it.each([
    ["the shade", { name: "Carvão", hex: "#1C1426" }, "Cor personalizada"],
    ["the name", { name: "PRETO", hex: "#111111" }, "Nome da cor"],
    ["what the caller takes as the same name", { name: "Preto  fosco", hex: "#111111" }, "Nome da cor"],
  ])("does not repeat %s of another team", async (_what, color, field) => {
    const { onAdd } = open({
      otherTeams: [
        { name: "Time Preto", vest: black },
        { name: "Time Preto", vest: { name: "Preto fosco", hex: "#222222" } },
      ],
    })
    const sheet = await openSheet()
    fill(sheet, color)

    expect(sheet.getByRole("alert").textContent).toBe("Essa cor já é do Time Preto.")
    expect(document.activeElement).toBe(sheet.getByRole("textbox", { name: field }))
    expect(onAdd).not.toHaveBeenCalled()
  })

  it("shows what the contract refuses", async () => {
    const { onAdd } = open({ validate: () => ({ name: "Dá um nome para a cor.", hex: "Escolha uma cor válida." }) })
    const sheet = await openSheet()
    fill(sheet, { name: "", hex: "azul" })

    expect(sheet.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual([
      "Escolha uma cor válida.",
      "Dá um nome para a cor.",
    ])
    expect(onAdd).not.toHaveBeenCalled()
  })
})
