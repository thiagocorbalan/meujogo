import type { Node } from "prosemirror-model"
import { EditorState } from "prosemirror-state"
import { expect, describe, test } from "vitest"
import { readRules } from "./rules-document"
import { rulesSchema } from "./rules-schema"

const { nodes, marks, text } = { ...rulesSchema, text: rulesSchema.text.bind(rulesSchema) }

function read(markdown: string) {
  const rules = readRules(markdown)
  if (!rules) throw new Error("not formatted")
  return rules
}

/** Writes something at the end of the document, as the person would. */
function editEnd(markdown: string, added: string): string {
  const { doc, write } = read(markdown)
  const state = EditorState.create({ doc })
  return write(state.apply(state.tr.insert(doc.content.size, nodes.paragraph.create(null, text(added)))).doc)
}

/** Puts a text after the first block that has it, in the middle of the document. */
function append(markdown: string, target: string, added: string): string {
  const { doc, write } = read(markdown)
  let end = -1
  doc.descendants((node, position) => {
    if (end === -1 && node.isText && node.text?.includes(target)) end = position + node.nodeSize
  })
  const state = EditorState.create({ doc })
  return write(state.apply(state.tr.insertText(added, end)).doc)
}

const written = (...blocks: Node[]) => read("").write(nodes.doc.create(null, blocks))
const paragraph = (...content: Node[]) => nodes.paragraph.create(null, content)
const strong = marks.strong.create()
const em = marks.em.create()
const br = nodes.hard_break.create()

const MESSY = [
  "\n\n  Título\n===\n",
  "* um\n* dois\n\n\n\n+ outro",
  "| a | b |\n|---|---|\n| 1 | 2 |",
  '<div class="x">oi & tchau</div>',
  "![foto](https://a.com/a.png)",
  "__forte__ e _leve_ &amp; `código`",
  "1) um\n7) dois\n   > dentro",
  "[a](javascript:alert(1)) e [b](/x) <https://a.com>",
  "[r]: https://a.com",
  "    recuo",
  "```\ncerca\n```",
  "* * *",
  "fim   \n\n\n",
].join("\n\n")

describe("the text that nobody changed", () => {
  test.each([MESSY, "", "\n", "a\r\nb", "- a\n- b\n\n\n- c"])("is written back letter by letter: %j", (markdown) => {
    const { doc, write } = read(markdown)
    expect(write(doc)).toBe(markdown)
  })

  test("stays as it was when only another block changes", () => {
    expect(editEnd(MESSY.trimEnd(), "novo")).toBe(`${MESSY.trimEnd()}\n\nnovo`)
    expect(append(MESSY, "fim", "!")).toBe(MESSY.replace("fim   \n", "fim!\n").trimEnd())
  })

  test("comes back when the change is undone", () => {
    const { doc, write } = read(MESSY)
    const state = EditorState.create({ doc })
    const { tr } = state
    tr.insertText("x", 2).delete(2, 3)
    expect(write(tr.doc)).toBe(MESSY)
  })
})

describe("what the visual mode does not format", () => {
  test.each([
    ["a table", "| a | b |\n|---|---|\n| 1 | 2 |", "2 |"],
    ["HTML", '<img src="x" onerror="alert(1)"> <b>oi</b>', "oi</b>"],
    ["code", "usa `x` e ~~y~~", "y~~"],
    ["a reference", "veja [a][b] e [c]", "[c]"],
    ["an e-mail and an ampersand", "a@b.com R&B", "R&B"],
  ])("stays in a block that changed: %s", (_, markdown, target) => {
    expect(append(markdown, target, " fim")).toBe(`${markdown} fim`)
  })

  test("stays in a block that changed: an image", () => {
    expect(append("![foto](https://a.com/a.png) aqui", "aqui", " fim")).toBe("![foto](https://a.com/a.png) aqui fim")
  })

  test("stays in a block that changed: a link that does not open", () => {
    expect(append("[a](javascript:x) aqui", "aqui", " fim")).toBe("[a](javascript:x) aqui fim")
  })
})

describe("what is written", () => {
  test.each([
    ["marks with spaces at the edges", [paragraph(text("a "), text(" b ", [strong]), text("c"))], "a  **b** c"],
    ["a mark inside another", [paragraph(text("a ", [em]), text("b", [em, strong]), text(" c", [em]))], "*a **b** c*"],
    ["line breaks", [paragraph(text("a "), br, br, text(" b"), br)], "a\\\n\\\nb"],
    ["a title with a line break", [nodes.heading.create({ level: 2 }, [text("a"), br, text("b")])], "a\\\nb\n-"],
    ["empty lines, which vanish", [paragraph(), paragraph(text("a")), paragraph(text("  ")), paragraph(text("b"))], "a\n\nb"],
    ["nothing", [paragraph(), nodes.blockquote.create(null, paragraph())], ""],
    ["text that looks like Markdown", [paragraph(text("1. *a* # _b_")), paragraph(text("# c")), paragraph(text("- d"))], "1\\. \\*a\\* # \\_b\\_\n\n\\# c\n\n\\- d"],
  ])("%s", (_, blocks, markdown) => {
    expect(written(...blocks)).toBe(markdown)
  })

  test("keeps apart two lists of the same kind", () => {
    const list = (type: typeof nodes.bullet_list, name: string) =>
      type.create(null, nodes.list_item.create(null, paragraph(text(name))))
    const markdown = written(
      list(nodes.ordered_list, "a"),
      list(nodes.ordered_list, "b"),
      list(nodes.bullet_list, "c"),
      list(nodes.bullet_list, "d")
    )
    expect(markdown).toBe("1. a\n\n1) b\n\n- c\n\n* d")
    expect(read(markdown).doc.childCount).toBe(4)
  })
})

const item = (...content: Node[]) => nodes.list_item.create(null, content)
const bullets = (...items: Node[]) => nodes.bullet_list.create(null, items)
const numbers = (...items: Node[]) => nodes.ordered_list.create(null, items)
const line = (...content: Node[]) => paragraph(...content)

describe("lists inside lists", () => {
  test.each([
    ["bullets", bullets(item(line(text("a")), bullets(item(line(text("b")))))), "- a\n  - b"],
    ["numbers inside bullets", bullets(item(line(text("a")), numbers(item(line(text("b"))), item(line(text("c")))))), "- a\n  1. b\n  2. c"],
    ["bullets inside numbers", numbers(item(line(text("a")), bullets(item(line(text("b"))))), item(line(text("c")))), "1. a\n   - b\n2. c"],
    [
      "three levels, with bold and a link",
      bullets(
        item(
          line(text("Horário", [strong])),
          numbers(item(line(text("veja o "), text("mapa", [marks.link.create({ href: "https://a.com/x" })])), bullets(item(line(text("c"))))))
        )
      ),
      "- **Horário**\n  1. veja o [mapa](https://a.com/x)\n     - c",
    ],
  ])("%s are written and open the same", (_, list, markdown) => {
    expect(written(list)).toBe(markdown)
    const reopened = read(markdown).doc
    expect(reopened.toJSON()).toEqual(nodes.doc.create(null, list).toJSON())
  })

  test("written by hand, in other styles, stay as they are and open nested", () => {
    const markdown = "* a\n\n    1) b\n\n       + c\n* d"
    const { doc, write } = read(markdown)
    expect(write(doc)).toBe(markdown)
    expect(shown(doc)).toHaveLength(4)
    expect(doc.childCount).toBe(1)
    expect(read(append(markdown, "c", "!")).doc.textContent).toBe("abc!d")
  })

  test("one that starts at another number does not become part of the line above", () => {
    const list = bullets(item(line(text("a")), nodes.ordered_list.create({ start: 3 }, item(line(text("b"))))))
    expect(shown(read(written(list)).doc)).toEqual(["paragraph:a", "paragraph:b"])
  })

  const empty = item(line())

  test.each([
    ["between others keeps its number", numbers(item(line(text("a"))), empty, item(line(text("c")))), "1. a\n2.\n3. c"],
    ["at the end stays", bullets(item(line(text("a"))), empty), "- a\n-"],
    ["does not turn the line above into a title", bullets(item(line(text("a")), bullets(empty))), "- a\n\n  -"],
    ["with a list inside keeps its own line", bullets(item(line(), bullets(item(line(text("b")))))), "- - b"],
  ])("an item with nothing on it %s", (_, list, markdown) => {
    expect(written(list)).toBe(markdown)
    expect(withoutSpread(read(markdown).doc)).toEqual(withoutSpread(nodes.doc.create(null, list)))
  })
})

/** A blank line between the items changes no line and no number. */
function withoutSpread(doc: Node): unknown {
  return JSON.parse(JSON.stringify(doc.toJSON(), (key, value: unknown) => (key === "spread" ? undefined : value)))
}

test.each([
  ["a list", bullets(item(line()))],
  ["a numbered list", numbers(item(line()), item(line(text("  "))))],
  ["a list inside a list", bullets(item(line(), numbers(item(line()))))],
  ["a quote with a list", nodes.blockquote.create(null, bullets(item(line())))],
  ["a title", nodes.heading.create()],
  ["invisible characters", line(text("\u200b\u2800\u00a0"))],
])("%s without a text is written as nothing", (_, block) => {
  expect(written(block)).toBe("")
})

/** A small generator with a seed, so that a failure repeats. */
function randomOf(seed: number) {
  let state = seed
  const next = (limit: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((state / 2_147_483_648) * limit)
  }
  return { next, pick: <T>(list: readonly T[]) => list[next(list.length)] }
}

const PIECES = ["a", "bola ", " gol", "*", "_", "**", "#", "- ", "1. ", ">", "[", "](x)", "!", "<b>", "&amp;", "\\", "`", "|", "=", "~", "<http://a>", "+ ", ".", "é", "⚽"]

function randomBlock({ next, pick }: ReturnType<typeof randomOf>, depth = 0): Node {
  const inline = () =>
    Array.from({ length: 1 + next(5) }, () => {
      if (next(6) === 0) return br
      const active = [strong, em, marks.link.create({ href: pick(["https://a.com/(x", "mailto:a@b.com", "javascript:a b"]) })]
      return text(
        Array.from({ length: 1 + next(3) }, () => pick(PIECES)).join(""),
        active.reduce<readonly typeof strong[]>((set, mark) => (next(3) === 0 ? mark.addToSet(set) : set), [])
      )
    })
  const blocks = () => Array.from({ length: 1 + next(2) }, () => randomBlock({ next, pick }, depth + 1))
  const kind = next(depth < 2 ? 6 : 2)
  if (kind === 0) return nodes.heading.create({ level: 1 + next(4) }, inline())
  if (kind === 3) return nodes.blockquote.create(null, blocks())
  if (kind === 4 || kind === 5) {
    const spread = next(2) === 0
    const items = Array.from({ length: 1 + next(3) }, () =>
      nodes.list_item.create({ spread }, [nodes.paragraph.create(null, next(5) === 0 ? [] : inline()), ...blocks()])
    )
    return (kind === 4 ? nodes.bullet_list : nodes.ordered_list).create({ spread }, items)
  }
  return nodes.paragraph.create(null, inline())
}

/** What the person reads: the text of each line, with its formatting. */
function shown(doc: Node): string[] {
  const lines: string[] = []
  doc.descendants((node) => {
    if (!node.isTextblock) return
    const content = node.children.map((child) =>
      child.isText
        ? [...(child.text ?? "")].map((letter) => (letter.trim() ? letter + child.marks.map(({ type }) => type.name[0]).join("") : "")).join("")
        : ""
    )
    const line = content.join("")
    if (line) lines.push(`${node.type.name}${String(node.attrs.level ?? "")}:${line}`)
  })
  return lines
}

test.each(Array.from({ length: 10 }, (_, batch) => batch))("is read back as it was written, batch %i", (batch) => {
  for (let seed = batch * 60; seed < (batch + 1) * 60; seed++) {
    const random = randomOf(seed)
    const doc = nodes.doc.create(null, Array.from({ length: 1 + random.next(4) }, () => randomBlock(random)))
    const markdown = read("").write(doc)
    expect(shown(read(markdown).doc), `seed ${String(seed)}: ${JSON.stringify(markdown)}`).toEqual(shown(doc))
  }
})

test("lists of any kind, up to four levels deep, open exactly as they were", () => {
  for (let seed = 0; seed < 1_000; seed++) {
    const { next } = randomOf(seed)
    const listAt = (level: number): Node => {
      const items = Array.from({ length: 1 + next(3) }, () => {
        const content = [next(3) === 0 ? line() : line(text("a", next(3) === 0 ? [strong] : []), text(" b"))]
        if (level < 4 && next(2) === 0) content.push(listAt(level + 1))
        return item(...content)
      })
      return next(2) === 0 ? bullets(...items) : numbers(...items)
    }
    const list = listAt(1)
    const markdown = written(list)
    if (list.textContent === "") expect(markdown).toBe("")
    else expect(withoutSpread(read(markdown).doc), markdown).toEqual(withoutSpread(nodes.doc.create(null, list)))
  }
})
