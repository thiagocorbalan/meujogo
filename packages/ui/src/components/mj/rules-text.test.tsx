import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test } from "vitest"
import { RulesText } from "./rules-text"

afterEach(cleanup)

const show = (markdown: string) => render(<RulesText markdown={markdown} />).container

describe("the formatting", () => {
  test("shows titles below the title of the screen, lists, quotes and dividers", () => {
    const container = show("# Horário\n\n## Atraso\n\n- um\n- **dois**\n\n3. *três*\n\n> aviso\n\n---")

    expect(screen.getByRole("heading", { level: 2, name: "Horário" })).toBeDefined()
    expect(screen.getByRole("heading", { level: 3, name: "Atraso" })).toBeDefined()
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    expect(container.querySelector("ol")?.start).toBe(3)
    expect(container.querySelector("strong")?.textContent).toBe("dois")
    expect(container.querySelector("em")?.textContent).toBe("três")
    expect(container.querySelector("blockquote")?.textContent?.trim()).toBe("aviso")
    expect(screen.getByRole("separator")).toBeDefined()
  })

  test("shows lists inside lists, of both kinds", () => {
    const container = show("- um\n  1. **dois**\n     - [três](https://a.com/x)\n- quatro")

    expect(container.querySelector("ul > li > ol > li > strong")?.textContent).toBe("dois")
    expect(container.querySelector("ul > li > ol > li > ul > li > a")?.textContent).toBe("três")
    expect(container.querySelector("ul")?.children).toHaveLength(2)
  })

  test("keeps the line breaks as they were typed", () => {
    expect(show("Terça, 20h\nQuadra 2\\\nLeve colete").querySelectorAll("p br")).toHaveLength(2)
  })

  test.each([
    ["a table", "| a | b |\n|---|---|\n| 1 | 2 |", "|---|---|"],
    ["a code block", "```js\nx\n```", "```js"],
    ["an indented line", "    quatro espaços", "quatro espaços"],
    ["inline code", "usa `x`", "`x`"],
    ["a reference", "[a][b]\n\n[b]: https://a.com", "[b]: https://a.com"],
  ])("shows %s as text", (_, markdown, text) => {
    const container = show(markdown)
    expect(container.textContent).toContain(text)
    expect(container.querySelector("table, pre, code, a")).toBeNull()
  })
})

describe("the links", () => {
  test.each(["https://a.com/x", "http://a.com/x", "mailto:a@b.com", "HTTPS://a.com/x"])("opens %s in a new tab", (address) => {
    show(`[abrir](${address})`)
    const link = screen.getByRole("link", { name: "abrir" })

    expect(link.getAttribute("href")?.toLowerCase()).toBe(address.toLowerCase())
    expect(link.getAttribute("rel")).toBe("noopener nofollow")
    expect(link.getAttribute("target")).toBe("_blank")
  })

  test("follows an address between angle brackets", () => {
    show("<https://a.com/x>")
    expect(screen.getByRole("link").getAttribute("rel")).toBe("noopener nofollow")
  })

  test.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "<java script:alert(1)>",
    "< javascript:alert(1)>",
    "<java\tscript:alert(1)>",
    "java&#10;script:alert(1)",
    "&#106;avascript:alert(1)",
    "javascript&colon;alert(1)",
    "&#x01;javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:msgbox(1)",
    "VBScript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://a.com/1",
    "regras.html",
    "/admin",
    "#fim",
    "//dominio.com",
    "\\\\\\\\dominio.com",
    "",
  ])("turns %j into text", (address) => {
    const container = show(`antes [rótulo](${address})`)

    expect(container.querySelector("a, [href]")).toBeNull()
    expect(container.textContent).toContain("rótulo")
  })

  test.each(["<javascript:alert(1)>", "<data:text/html,x>", "<VBSCRIPT:x>"])("turns the automatic link %s into text", (markdown) => {
    expect(show(markdown).querySelector("a")).toBeNull()
  })
})

describe("the HTML", () => {
  test.each([
    "<script>alert(1)</script>",
    "<SCRIPT SRC=//x.com/a.js></SCRIPT>",
    '<img src="x" onerror="alert(1)">',
    '<iframe src="https://a.com"></iframe>',
    "<svg/onload=alert(1)>",
    "<style>*{display:none}</style>",
    "<!-- comentário -->",
    '<a href="javascript:alert(1)">x</a>',
  ])("shows %s as text", (html) => {
    const container = show(`${html}\n\ne no meio ${html} do texto`)

    expect(container.querySelector("script, img, iframe, svg, style, a")).toBeNull()
    expect(container.textContent?.split(html)).toHaveLength(3)
  })
})

test.each(["![foto](https://a.com/a.png)", "![foto][a]\n\n[a]: https://a.com/a.png", "[![foto](https://a.com/a.png)](https://a.com)"])(
  "loads no image from %s",
  (markdown) => {
    const container = show(markdown)
    expect(container.querySelector("img, picture, source, [src], [style], link")).toBeNull()
    expect(container.textContent).toContain("foto")
  }
)

describe("a hostile text", () => {
  const fill = (piece: string) => piece.repeat(Math.ceil(20_000 / piece.length)).slice(0, 20_000)

  test.each([">", "> - ", "> - > - > - > - > a\n", "1. ", "*[_", "- *\n", ">>>>>a\n\n", "a* ", "[a]("])("full of %j shows without formatting", (piece) => {
    const text = fill(piece)
    const container = show(text)

    expect(container.textContent).toBe(text)
    expect(container.querySelectorAll("*").length).toBeLessThan(5)
  })

  test.each(["*", "- ", "a", "<a ", "&", "\\", "[", "*a "])("full of %j keeps the formatting of the rest", (piece) => {
    const container = show(`${fill(piece).slice(0, 19_900)}\n\n**Chegar cedo**`)
    expect(container.querySelector("strong")?.textContent).toBe("Chegar cedo")
  })

  test("nested by indentation shows without formatting", () => {
    const text = Array.from({ length: 130 }, (_, depth) => `${"  ".repeat(depth)}- a`).join("\n")
    expect(show(text).textContent).toBe(text)
  })
})
