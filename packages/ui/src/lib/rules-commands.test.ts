import type { Node } from "prosemirror-model"
import { EditorState, TextSelection, type Command } from "prosemirror-state"
import { describe, expect, test } from "vitest"
import { indentItem, outdentItem } from "./rules-commands"
import { readRules } from "./rules-document"

/** Runs the command with the selection from the start of one text to the end of another. */
function run(command: Command, markdown: string, from: string, to = from): string | null {
  const rules = readRules(markdown)
  if (!rules) throw new Error("not formatted")
  const { doc, write } = rules
  let state = EditorState.create({ doc })
  state = state.apply(state.tr.setSelection(TextSelection.create(doc, startOf(doc, from), startOf(doc, to) + to.length)))
  const canRun = command(state)
  const before = state
  const hasRun = command(state, (transaction) => (state = state.apply(transaction)))
  expect(hasRun).toBe(canRun)
  expect(state !== before).toBe(hasRun)
  state.doc.check()
  return hasRun ? write(state.doc) : null
}

function startOf(doc: Node, text: string): number {
  let start = -1
  doc.descendants((node, position) => {
    const index = node.isText ? (node.text ?? "").indexOf(text) : -1
    if (start === -1 && index >= 0) start = position + index
  })
  return start
}

describe("indenting an item", () => {
  test.each([
    ["puts it under the one above", "- um\n- dois", "dois", "- um\n  - dois"],
    ["keeps the numbers of a numbered list", "1. um\n2. dois\n3. três", "dois", "1. um\n   1. dois\n2. três"],
    ["joins the list that is already there", "- um\n  - dois\n- três", "três", "- um\n  - dois\n  - três"],
    ["joins it also when it is of the other kind", "1. um\n   - dois\n2. três", "três", "1. um\n   - dois\n   - três"],
    ["takes what is inside it along", "- um\n- dois\n  - três", "dois", "- um\n  - dois\n    - três"],
    ["reaches the third level", "- um\n  - dois\n  - três", "três", "- um\n  - dois\n    - três"],
    ["works inside a quote", "> - um\n> - dois", "dois", "> - um\n>   - dois"],
  ])("%s", (_, before, text, after) => {
    expect(run(indentItem, before, text)).toBe(after)
  })

  test("changes no number of the items left behind, not even around an empty one", () => {
    expect(run(indentItem, "1. a\n2.\n3. c\n4. xx", "xx")).toBe("1. a\n2.\n3. c\n   1. xx")
  })

  test("works under an empty item", () => {
    expect(run(indentItem, "- a\n-\n- xx", "xx")).toBe("- a\n- - xx")
  })

  test("takes all the selected ones", () => {
    expect(run(indentItem, "- um\n- dois\n- três", "dois", "três")).toBe("- um\n  - dois\n  - três")
  })

  test.each([
    ["the first item", "- um\n- dois", "um"],
    ["the first item of a list inside another", "- um\n  - dois", "dois"],
    ["a text out of a list", "um\n\n- dois", "um"],
    ["a title", "# um", "um"],
  ])("does not apply to %s", (_, markdown, text) => {
    expect(run(indentItem, markdown, text)).toBeNull()
  })

  test("stops before the text gets too deep to be opened again", () => {
    const nested = (levels: number) =>
      [...Array.from({ length: levels }, (_, level) => `${"  ".repeat(level)}- a`), `${"  ".repeat(levels - 1)}- fim`].join("\n")
    expect(run(indentItem, nested(7), "fim")).not.toBeNull()
    expect(run(indentItem, nested(8), "fim")).toBeNull()
  })
})

describe("outdenting an item", () => {
  test.each([
    ["puts it after the one above", "- um\n  - dois", "dois", "- um\n- dois"],
    ["gives it the kind of the list outside", "1. um\n   - dois\n2. três", "dois", "1. um\n2. dois\n3. três"],
    ["leaves the ones below it inside it", "- um\n  - dois\n  - três", "dois", "- um\n- dois\n  - três"],
    ["leaves one level at a time", "- um\n  - dois\n    - três", "três", "- um\n  - dois\n  - três"],
  ])("%s", (_, before, text, after) => {
    expect(run(outdentItem, before, text)).toBe(after)
  })

  test.each([
    ["an item of the first level", "- um\n- dois", "dois"],
    ["a text out of a list", "um", "um"],
    ["a list in a quote inside an item", "- um\n\n  > - dois", "dois"],
  ])("does not apply to %s", (_, markdown, text) => {
    expect(run(outdentItem, markdown, text)).toBeNull()
  })
})
