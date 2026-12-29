import { describe, expect, test } from "vitest"
import { isBlankRules, parseRules } from "./rules-markdown"

const lines = (count: number, line: (index: number) => string) => Array.from({ length: count }, (_, index) => line(index + 1)).join("\n")
const isFormatted = (markdown: string) => parseRules(markdown) !== null

describe("a text of real rules is formatted", () => {
  test.each([
    ["a player per line, in bold and italic", lines(201, (index) => `* **Jogador ${index}** _mensalista_`)],
    ["the same list up to the limit of characters", lines(550, (index) => `* **Jogador ${index}** _mensalista_`)],
    ["the same lines without a list", lines(550, (index) => `**Jogador ${index}** _mensalista_`)],
    ["a loose asterisk per line", lines(1_500, (index) => `- Zé ${index}*`)],
    ["boxes to tick", lines(1_300, (index) => `- [ ] Zé ${index}`)],
    ["a link per line", lines(600, (index) => `${index}. [Zé ${index}](https://a.com)`)],
  ])("%s", (_, markdown) => {
    expect(markdown.length).toBeLessThanOrEqual(20_000)
    expect(isFormatted(markdown)).toBe(true)
  })
})

describe("the limits of what is formatted", () => {
  // Every item indented under the one before it.
  const nested = (levels: number) => lines(levels, (level) => `${"  ".repeat(level - 1)}- a`)

  test.each([
    ["lines", lines(2_000, () => "a"), lines(2_001, () => "a")],
    ["containers in a line", `${">".repeat(10)}a`, `${">".repeat(11)}a`],
    ["containers in the text", lines(1_500, () => "> - a"), lines(1_501, () => "> - a")],
    ["marks without a pair in a block", "a* ".repeat(1_999), "a* ".repeat(2_000)],
    ["links without an end in a block", "[a](".repeat(2_000), "[a](".repeat(2_001)],
    ["levels", nested(19), nested(20)],
  ])("%s", (_, below, above) => {
    expect(isFormatted(below)).toBe(true)
    expect(isFormatted(above)).toBe(false)
  })

  test("a blank line starts the count of the marks again", () => {
    expect(isFormatted(`${"a* ".repeat(1_400)}\n\n${"a* ".repeat(1_400)}`)).toBe(true)
  })

  test("dividers are not nested lists", () => {
    expect(isFormatted("- ".repeat(5_000))).toBe(true)
  })
})

describe("a text that shows nothing", () => {
  test.each(["", " \n ", "\u200b", "-", "- \n- ", "1.", "2) ", ">", "> - ", "#", "## ", "-\n  1. "])("%j is blank", (markdown) => {
    expect(isBlankRules(markdown)).toBe(true)
  })

  test.each(["a", "- a", "2026", "1. 2", "---", "⚽", "\\-", "-a", "[ ]", ">".repeat(11)])("%j is not", (markdown) => {
    expect(isBlankRules(markdown)).toBe(false)
  })
})
