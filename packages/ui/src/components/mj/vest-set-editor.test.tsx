import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { VestSetEditor, type VestItem, type VestSetEditorProps } from "./vest-set-editor.tsx"

afterEach(cleanup)

const TEAMS = "Uma cor por time, na ordem"
const EXTRAS = "Extras para troca"
const palette = [
  { name: "Amarelo", hex: "#F2C200" },
  { name: "Vermelho", hex: "#D93636" },
  { name: "Preto", hex: "#1C1426" },
  { name: "Azul", hex: "#2F6FD6" },
]
const [yellow, red, black, blue] = palette
const vests: VestItem[] = [
  { ...yellow, isDefault: true },
  { ...red, isDefault: true },
  { ...black, isDefault: true },
  { ...blue, isDefault: false },
]

function open(props: Partial<VestSetEditorProps> = {}) {
  const onChange = vi.fn()
  function Host() {
    const [value, setValue] = useState(props.value ?? vests)
    const change = (next: VestItem[]) => {
      onChange(next)
      setValue(next)
    }
    return <VestSetEditor label="Coletes" palette={palette} validate={() => ({})} {...props} value={value} onChange={change} />
  }
  render(<Host />)
  return { onChange }
}

const rowsOf = (group: string) =>
  within(screen.getByRole("group", { name: group }))
    .queryAllByRole("listitem")
    .map((row) => row.textContent)
const button = (name: string) => screen.getByRole("button", { name })
const click = (name: string) => fireEvent.click(button(name))

it("writes the name of every color, numbered in the order of the teams", () => {
  open()

  expect(rowsOf(TEAMS)).toEqual(["1Amarelo", "2Vermelho", "3Preto"])
  expect(rowsOf(EXTRAS)).toEqual(["Azul"])
})

describe("by button, without dragging", () => {
  it("moves a color up and down, and keeps the keyboard on the same button", () => {
    open()

    click("Subir Preto")
    expect(rowsOf(TEAMS)).toEqual(["1Amarelo", "2Preto", "3Vermelho"])
    expect(document.activeElement).toBe(button("Subir Preto"))
    expect(screen.getByRole("status").textContent).toBe("Preto: 2 de 3.")

    click("Subir Preto")
    expect(rowsOf(TEAMS)).toEqual(["1Preto", "2Amarelo", "3Vermelho"])
    // At the top it has nowhere to go, but the keyboard is not dropped.
    expect(document.activeElement).toBe(button("Subir Preto"))
    expect(button("Subir Preto").getAttribute("aria-disabled")).toBe("true")

    click("Descer Preto")
    expect(rowsOf(TEAMS)).toEqual(["1Amarelo", "2Preto", "3Vermelho"])
  })

  it("does not move past the ends of the group", () => {
    const { onChange } = open()

    click("Subir Amarelo")
    click("Descer Preto")
    click("Subir Azul")

    expect(onChange).not.toHaveBeenCalled()
  })

  it("passes a color to the other group and back, always with the ones of the teams first", () => {
    const { onChange } = open()

    click("Passar Amarelo para extras")
    expect(rowsOf(TEAMS)).toEqual(["1Vermelho", "2Preto"])
    expect(rowsOf(EXTRAS)).toEqual(["Azul", "Amarelo"])
    expect(document.activeElement).toBe(button("Passar Amarelo para os times"))

    click("Passar Azul para os times")
    expect(onChange).toHaveBeenLastCalledWith([
      { ...red, isDefault: true },
      { ...black, isDefault: true },
      { ...blue, isDefault: true },
      { ...yellow, isDefault: false },
    ])
  })

  it("removes a color and takes the keyboard to the next one, to the previous, and then to adding", () => {
    open({ value: vests.slice(0, 3) })

    click("Remover Vermelho")
    expect(rowsOf(TEAMS)).toEqual(["1Amarelo", "2Preto"])
    expect(document.activeElement).toBe(button("Remover Preto"))
    expect(screen.getByRole("status").textContent).toBe("Vermelho saiu.")

    click("Remover Preto")
    expect(document.activeElement).toBe(button("Remover Amarelo"))

    click("Remover Amarelo")
    expect(document.activeElement).toBe(button(`Adicionar cor ${TEAMS}`))
    expect(within(screen.getByRole("group", { name: TEAMS })).getByText("Nenhuma cor ainda.")).toBeDefined()
  })
})

describe("adding a color", () => {
  async function openSheet(group: string) {
    button(`Adicionar cor ${group}`).focus()
    click(`Adicionar cor ${group}`)
    return within(await screen.findByRole("dialog", { name: "Adicionar cor" }))
  }

  it("comes from the palette with its name, into the group it was asked for", async () => {
    open({ value: vests.slice(0, 2) })
    const sheet = await openSheet(TEAMS)
    expect(sheet.getByRole("button", { name: "Amarelo Na lista" }).hasAttribute("disabled")).toBe(true)

    fireEvent.click(sheet.getByRole("button", { name: "Azul" }))
    expect(sheet.getByRole<HTMLInputElement>("textbox", { name: "Nome da cor" }).value).toBe("Azul")
    fireEvent.click(sheet.getByRole("button", { name: "Adicionar" }))

    expect(rowsOf(TEAMS)).toEqual(["1Amarelo", "2Vermelho", "3Azul"])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(button(`Adicionar cor ${TEAMS}`)))
  })

  it("can be any color, with the name the person gives it", async () => {
    const { onChange } = open()
    const sheet = await openSheet(EXTRAS)

    fireEvent.change(sheet.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: "0a1a3a" } })
    fireEvent.change(sheet.getByRole("textbox", { name: "Nome da cor" }), { target: { value: "Azul-marinho" } })
    fireEvent.submit(sheet.getByRole("textbox", { name: "Nome da cor" }))

    expect(onChange).toHaveBeenCalledExactlyOnceWith([...vests, { name: "Azul-marinho", hex: "#0A1A3A", isDefault: false }])
  })

  it("keeps the name the person typed when the color changes", async () => {
    open({ value: [] })
    const sheet = await openSheet(TEAMS)
    const name = sheet.getByRole<HTMLInputElement>("textbox", { name: "Nome da cor" })

    fireEvent.click(sheet.getByRole("button", { name: "Azul" }))
    fireEvent.click(sheet.getByRole("button", { name: "Preto" }))
    expect(name.value).toBe("Preto")

    fireEvent.change(name, { target: { value: "Time do Dudu" } })
    fireEvent.click(sheet.getByRole("button", { name: "Azul" }))
    expect(name.value).toBe("Time do Dudu")
  })

  it("drops the name of the palette when the color stops being that one", async () => {
    open({ value: [] })
    const sheet = await openSheet(TEAMS)
    const name = sheet.getByRole<HTMLInputElement>("textbox", { name: "Nome da cor" })
    const code = sheet.getByRole("textbox", { name: "Cor personalizada" })

    fireEvent.click(sheet.getByRole("button", { name: "Azul" }))
    fireEvent.change(code, { target: { value: "#E85AA1" } })
    expect(name.value).toBe("")

    fireEvent.change(name, { target: { value: "Azul" } })
    fireEvent.change(code, { target: { value: "#E85AA2" } })
    expect(name.value).toBe("Azul")
  })

  it("shows what is wrong next to each field, and adds nothing", async () => {
    const validate = vi.fn(() => ({
      list: "São no máximo 30 cores.",
      items: { 4: { hex: "Escolha uma cor válida.", name: "Dá um nome para a cor." } },
    }))
    const { onChange } = open({ validate })
    const sheet = await openSheet(TEAMS)

    fireEvent.click(sheet.getByRole("button", { name: "Adicionar" }))

    expect(validate).toHaveBeenCalledWith([...vests, { name: "", hex: "", isDefault: true }])
    expect(sheet.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Escolha uma cor válida.",
      "Dá um nome para a cor.",
      "São no máximo 30 cores.",
    ])
    expect(document.activeElement).toBe(sheet.getByRole("textbox", { name: "Cor personalizada" }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it("does not submit the form of the screen around it", async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <VestSetEditor label="Coletes" palette={palette} value={[]} onChange={() => {}} validate={() => ({})} />
      </form>
    )
    const sheet = await openSheet(TEAMS)

    fireEvent.submit(sheet.getByRole("textbox", { name: "Nome da cor" }))

    expect(onSubmit).not.toHaveBeenCalled()
  })
})

it("shows the errors of the set and of each color, and describes the editor with the first", () => {
  open({ errors: { list: "Faltam cores: o grupo joga com até 3 times.", items: { 1: { name: "Já tem uma cor com esse nome." } } } })

  const editor = screen.getByRole("group", { name: "Coletes" })
  const [listError] = screen.getAllByRole("alert")
  expect(listError.textContent).toBe("Faltam cores: o grupo joga com até 3 times.")
  expect(editor.getAttribute("aria-describedby")).toBe(listError.id)
  expect(within(screen.getByRole("group", { name: TEAMS })).getAllByRole("listitem")[1].textContent).toContain(
    "Já tem uma cor com esse nome."
  )
})

it("locks every button while saving", () => {
  open({ disabled: true })

  expect(screen.getAllByRole("button").every((control) => control.hasAttribute("disabled"))).toBe(true)
})
