import { useState } from "react"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { stubLayout } from "../../lib/testing"
import { RulesEditor } from "./rules-editor"

// A dialog takes longer than the usual second to open on a slow machine.
const SLOW = { timeout: 4_000 }

// jsdom has no layout, which the editor reads to keep the cursor in sight.
let restoreLayout: () => void
beforeAll(() => {
  restoreLayout = stubLayout()
})
afterAll(() => restoreLayout())

const onChange = vi.fn<(markdown: string) => void>()
beforeEach(() => onChange.mockClear())
afterEach(cleanup)

function Controlled({ initial, readOnly }: { initial: string; readOnly?: boolean }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <RulesEditor
        value={value}
        onChange={(markdown) => {
          onChange(markdown)
          setValue(markdown)
        }}
        count={value.length}
        limit={20_000}
        readOnly={readOnly}
      />
      <button onClick={() => setValue("Outro texto")}>trocar</button>
    </>
  )
}

const open = (initial = "", readOnly?: boolean) => render(<Controlled initial={initial} readOnly={readOnly} />)
const field = () => screen.getByRole("textbox", { name: "Regras" })
const button = (name: string) => screen.getByRole("button", { name })
const isPressed = (name: string) => button(name).getAttribute("aria-pressed") === "true"
const last = () => onChange.mock.lastCall?.[0]

function paste(data: { html?: string; text?: string }) {
  const types: Record<string, string> = { "text/html": data.html ?? "", "text/plain": data.text ?? "" }
  fireEvent.paste(field(), { clipboardData: { getData: (type: string) => types[type] ?? "", files: [], types: Object.keys(types) } })
}
const selectAll = () => fireEvent.keyDown(field(), { key: "a", ctrlKey: true })
const show = (tab: "Visual" | "Markdown") => fireEvent.click(screen.getByRole("tab", { name: tab }))

const FORBIDDEN = "script, img:not(.ProseMirror-separator), iframe, svg, object, style, table, [onerror], [src], [style]"

describe("the two modes", () => {
  const MESSY = "Título\n===\n\n* a\n+ b\n\n| x | y |\n|---|---|\n\n<b>oi</b>  \n![f](https://a.com/f.png)\n\n\n"

  test("switching between them changes no letter", () => {
    open(MESSY)
    show("Markdown")
    expect((field() as HTMLTextAreaElement).value).toBe(MESSY)
    show("Visual")
    show("Markdown")

    expect((field() as HTMLTextAreaElement).value).toBe(MESSY)
    expect(onChange).not.toHaveBeenCalled()
  })

  test("what is written in one appears in the other", () => {
    open()
    show("Markdown")
    fireEvent.change(field(), { target: { value: "# Horário" } })
    show("Visual")
    expect(within(field()).getByRole("heading", { name: "Horário" })).toBeDefined()

    selectAll()
    paste({ text: "Atraso" })
    show("Markdown")
    expect((field() as HTMLTextAreaElement).value).toBe("# Atraso")
  })

  test("shows a text that came from outside", () => {
    open("Um texto")
    fireEvent.click(button("trocar"))
    expect(field().textContent).toBe("Outro texto")
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe("the toolbar", () => {
  test.each([
    ["Negrito", "**Chegar cedo**"],
    ["Itálico", "*Chegar cedo*"],
    ["Título", "# Chegar cedo"],
    ["Subtítulo", "## Chegar cedo"],
    ["Lista", "- Chegar cedo"],
    ["Lista numerada", "1. Chegar cedo"],
    ["Citação", "> Chegar cedo"],
  ])("%s turns on and off, and says so", (name, markdown) => {
    open("Chegar cedo")
    selectAll()
    expect(isPressed(name)).toBe(false)

    fireEvent.click(button(name))
    expect(last()).toBe(markdown)
    expect(isPressed(name)).toBe(true)

    fireEvent.click(button(name))
    expect(last()).toBe("Chegar cedo")
    expect(isPressed(name)).toBe(false)
  })

  test("a list takes each line of a pasted text", () => {
    open()
    paste({ text: "um\ndois\ntrês" })
    expect(last()).toBe("um\ndois\ntrês")
    selectAll()
    fireEvent.click(button("Lista"))

    expect(last()).toBe("- um\n- dois\n- três")
  })

  test("a list becomes a numbered one", () => {
    open("- um\n- dois")
    selectAll()
    fireEvent.click(button("Lista numerada"))
    expect(last()).toBe("1. um\n2. dois")
  })

  test("is one stop of the keyboard, and the arrows walk through it", async () => {
    open("a")
    const buttons = within(screen.getByRole("toolbar", { name: "Formatação" })).getAllByRole("button")
    expect(buttons).toHaveLength(8)
    expect(buttons.filter(({ tabIndex }) => tabIndex === 0)).toHaveLength(1)

    act(() => buttons[0].focus())
    fireEvent.keyDown(buttons[0], { key: "ArrowRight" })
    await waitFor(() => expect(document.activeElement).toBe(buttons[1]), SLOW)
  })

  test("undoes with the keyboard", () => {
    open("a")
    selectAll()
    fireEvent.keyDown(field(), { key: "b", ctrlKey: true })
    expect(last()).toBe("**a**")
    fireEvent.keyDown(field(), { key: "z", ctrlKey: true })
    expect(last()).toBe("a")
  })
})

describe("the link", () => {
  const dialog = () => screen.findByRole("dialog", {}, SLOW)
  const address = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Endereço" })

  test("goes over the selected text, also without https", async () => {
    open("mapa")
    selectAll()
    fireEvent.click(button("Link"))
    await dialog()
    fireEvent.change(address(), { target: { value: "maps.com/x" } })
    fireEvent.click(button("Aplicar"))

    expect(last()).toBe("[mapa](https://maps.com/x)")
    expect(within(field()).getByText("mapa").getAttribute("rel")).toBe("noopener nofollow")
  })

  test("without a selection, asks for the text", async () => {
    open()
    fireEvent.click(button("Link"))
    await dialog()
    fireEvent.change(address(), { target: { value: "ze@a.com" } })
    fireEvent.change(screen.getByRole("textbox", { name: "Texto do link" }), { target: { value: "Zé" } })
    fireEvent.click(button("Aplicar"))

    expect(last()).toBe("[Zé](mailto:ze@a.com)")
  })

  test("over a link, shows the address and takes it out", async () => {
    open("[mapa](https://maps.com/x)")
    selectAll()
    expect(isPressed("Link")).toBe(true)
    fireEvent.click(button("Link"))
    await dialog()
    expect(address().value).toBe("https://maps.com/x")
    fireEvent.click(button("Tirar link"))

    expect(last()).toBe("mapa")
  })

  test.each(["javascript:alert(1)", " JAVASCRIPT:alert(1)", "data:text/html,x", "vbscript:x", "//a.com", "/x", "nada", ""])(
    "refuses %j",
    async (typed) => {
      open("mapa")
      selectAll()
      fireEvent.click(button("Link"))
      await dialog()
      fireEvent.change(address(), { target: { value: typed } })
      fireEvent.click(button("Aplicar"))

      expect(screen.getByText("Use o endereço de um site ou um e-mail.")).toBeDefined()
      expect(address().getAttribute("aria-invalid")).toBe("true")
      expect(onChange).not.toHaveBeenCalled()
    }
  )
})

describe("a hostile text in the visual mode", () => {
  test.each([
    "<script>alert(1)</script>",
    '<img src="https://a.com/x.png" onerror="alert(1)">',
    '<iframe src="https://a.com"></iframe>',
    "[a](javascript:alert(1))",
    "[a](JaVa&#10;Script:alert(1))",
    "[a](data:text/html,x) [b](vbscript:x) [c](//a.com) [d](/x)",
    "<javascript:alert(1)>",
    "![f](https://a.com/x.png)",
  ])("%s runs and loads nothing", (markdown) => {
    open(markdown)

    expect(field().querySelector(FORBIDDEN)).toBeNull()
    for (const link of field().querySelectorAll("a")) expect(link.protocol).toBe("https:")
  })

  test("too tangled, sends the person to the Markdown mode", () => {
    const text = ">".repeat(20_000)
    open(text)
    expect(screen.getByRole("note").textContent).toContain("Edite no modo Markdown.")
    show("Markdown")
    expect((field() as HTMLTextAreaElement).value).toBe(text)
  })

  test("too tangled, the Markdown mode says that it shows without formatting", async () => {
    const notice = "Este texto é complexo demais e vai aparecer sem formatação."
    open("# Horário")
    show("Markdown")
    expect(screen.queryByText(notice)).toBeNull()

    fireEvent.change(field(), { target: { value: ">".repeat(11) } })
    expect((await screen.findByText(notice, {}, SLOW)).closest('[role="status"]')).not.toBeNull()

    fireEvent.change(field(), { target: { value: ">".repeat(10) } })
    await waitFor(() => expect(screen.queryByText(notice)).toBeNull(), SLOW)
  })
})

describe("pasting", () => {
  test.each([
    ["Word", `<html><head><style>p{color:red}</style></head><body><!--StartFragment--><p class=MsoNormal style='color:red'><b>Horário</b><o:p></o:p></p><p class=MsoListParagraph><span style='mso-list:Ignore'>· </span>Chegar</p><!--EndFragment--></body></html>`, "**Horário**\n\n· Chegar"],
    ["Google Docs", `<b style="font-weight:normal"><p><span style="font-weight:700">Um</span><span style="font-weight:400;font-style:italic"> dois</span></p></b>`, "**Um** *dois*"],
    ["a table", "<table><tr><td>Zé</td><td>10</td></tr><tr><td>Bia</td><td>7</td></tr></table>", "Zé | 10\n\nBia | 7"],
    ["a chat, with the emoji as a picture", `<div><span>Bora <img alt="⚽" src="https://a.com/e.png"> <s>hoje</s> <u>já</u></span></div>`, "Bora ⚽ hoje já"],
    ["titles and lists", "<h1>A</h1><h4>B</h4><ul><li>c</li></ul>", "# A\n\n## B\n\n- c"],
    ["scripts", `<p onclick="x()">oi<script>alert(1)</script><img src=x onerror=alert(1)><iframe src="https://a.com">y</iframe></p>`, "oi"],
    ["links", `<a href="javascript:x">a</a> <a href="https://a.com/x" onclick="x()">b</a> <a href="/x">c</a>`, "a [b](https://a.com/x) c"],
  ])("from %s keeps only what the rules can have", (_, html, markdown) => {
    open()
    paste({ html, text: "não usado" })

    expect(last()).toBe(markdown)
    expect(field().querySelector(FORBIDDEN)).toBeNull()
  })

  test("a plain text keeps its lines and signs", () => {
    open()
    paste({ text: "*Regras*\r\n1. Chegar <cedo>\r\n\r\n\r\nFim" })
    expect(last()).toBe("\\*Regras\\*\n1\\. Chegar <cedo>\n\nFim")
    expect(field().querySelectorAll("p")).toHaveLength(2)
  })

  test("too nested, keeps only the text", () => {
    open()
    paste({ html: `${"<blockquote>".repeat(12)}fundo${"</blockquote>".repeat(12)}` })
    expect(last()).toBe("fundo")
  })
})

describe("the field", () => {
  test.each(["Visual", "Markdown"] as const)("has a name, the counter and the error in the mode %s", (mode) => {
    render(<RulesEditor value="a" onChange={onChange} count={20_001} limit={20_000} errorId="erro" />)
    show(mode)

    const [counter, error] = (field().getAttribute("aria-describedby") ?? "").split(" ")
    expect(document.getElementById(counter)?.textContent).toBe("20.001 de 20.000")
    expect(error).toBe("erro")
    expect(field().getAttribute("aria-invalid")).toBe("true")
  })

  test("read only, takes no change", () => {
    open("a", true)
    expect(field().getAttribute("contenteditable")).toBe("false")
    expect(button("Negrito").getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(button("Título"))
    show("Markdown")
    expect((field() as HTMLTextAreaElement).readOnly).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })
})
