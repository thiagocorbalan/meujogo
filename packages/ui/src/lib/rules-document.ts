import type { BlockContent, Break, List, ListItem, PhrasingContent, RootContent } from "mdast"
import { defaultHandlers, toMarkdown, type Options, type Unsafe } from "mdast-util-to-markdown"
import type { Mark, Node } from "prosemirror-model"
import { hasVisibleText, isSoftBreak, parseRules, type SoftBreak } from "./rules-markdown"
import { isList, rulesSchema } from "./rules-schema"

const { nodes, marks } = rulesSchema

export type RulesDocument = {
  doc: Node
  /** The Markdown of a document that came from this one. The blocks nobody touched keep the original writing. */
  write: (doc: Node) => string
}

/** `null` when the text is too tangled to be formatted. */
export function readRules(markdown: string): RulesDocument | null {
  const root = parseRules(markdown)
  if (!root) return null

  const originals: Original[] = []
  let end = 0
  for (const child of root.children) {
    const from = child.position?.start.offset ?? end
    const to = child.position?.end.offset ?? from
    originals.push({ node: toBlock(child), source: markdown.slice(from, to), gap: markdown.slice(end, from) })
    end = to
  }
  const tail = markdown.slice(end)
  const doc = nodes.doc.create(null, originals.length > 0 ? originals.map(({ node }) => node) : nodes.paragraph.create())

  return { doc, write: (edited) => (edited.eq(doc) ? markdown : writeBlocks(edited, originals, tail)) }
}

type Original = {
  node: Node
  source: string
  /** What the source has between this block and the one before it. */
  gap: string
}

type Written = { node: Node; index: number; source: string }

function writeBlocks(doc: Node, originals: readonly Original[], tail: string): string {
  const indexes = new Map(originals.map(({ node }, index) => [node, index]))
  let markdown = ""
  let previous: Written | null = null

  for (const node of doc.children) {
    if (isEmpty(node)) continue
    // Undoing makes an equal block that is another object.
    const next: number = previous ? previous.index + 1 : 0
    const index: number = indexes.get(node) ?? (originals[next]?.node.eq(node) ? next : -1)
    const isNeighbor: boolean = index >= 0 && index === next && (previous !== null || markdown === "")
    const marker: string | null = previous && !isNeighbor && isSameList(previous.node, node) ? markerOf(previous.source) : null
    const isKept: boolean = index >= 0 && marker === null
    const source: string = isKept ? originals[index].source : writeBlock(node, marker)
    markdown += (isNeighbor ? originals[index].gap : previous ? "\n\n" : "") + source
    previous = { node, index: isKept ? index : -2, source }
  }
  return previous?.index === originals.length - 1 ? markdown + tail : markdown
}

/** A list right after another one of the same kind is read as part of it, unless the markers differ. */
function isSameList(previous: Node, node: Node): boolean {
  return previous.type === node.type && isList(node)
}

function markerOf(source: string): string {
  return /^(?:\d+([.)])|([-*+]))/.exec(source)?.slice(1).find(Boolean) ?? ""
}

function writeBlock(node: Node, markerBefore: string | null): string {
  const options: Options = {
    bullet: markerBefore === "-" ? "*" : "-",
    bulletOrdered: markerBefore === "." ? ")" : ".",
    rule: "-",
    // Without a blank line, a paragraph takes in an empty item that comes right below it.
    join: [(left, right) => (left.type === "paragraph" && right.type === "list" && startsEmpty(right) ? 1 : undefined)],
    handlers: {
      root: (root: Parameters<typeof defaultHandlers.root>[0], _parent, state, info) => {
        state.unsafe = state.unsafe.filter(isInDialect).concat(DIALECT_UNSAFE)
        return defaultHandlers.root(root, undefined, state, info)
      },
      break: (node: Break, parent, state, info) =>
        isSoftBreak(node) ? "\n" : defaultHandlers.break(node, parent, state, info),
    },
  }
  return toMarkdown({ type: "root", children: fromBlock(node) }, options).trimEnd()
}

function startsEmpty(list: List): boolean {
  const first = list.children[0]?.children[0]
  return first === undefined || (first.type === "list" && startsEmpty(first))
}

/** The rules have no code, images, HTML or references, so what starts them needs no escaping. */
function isInDialect({ character, atBreak, inConstruct }: Unsafe): boolean {
  if ("`~!&".includes(character)) return false
  return !("<[".includes(character) && (atBreak || inConstruct === "phrasing"))
}

const DIALECT_UNSAFE: Unsafe[] = [
  {
    character: "&",
    after: "(?:#\\d{1,7}|#[xX][\\dA-Fa-f]{1,6}|[A-Za-z][A-Za-z\\d]{1,31});",
    inConstruct: ["phrasing", "destinationLiteral", "destinationRaw", "titleQuote"],
  },
  {
    character: "<",
    after: "(?:[A-Za-z][A-Za-z\\d+.-]*:|[\\w.!#$%&'*+/=?^`{|}~-]+@)",
    inConstruct: "phrasing",
    notInConstruct: ["autolink", "destinationLiteral", "destinationRaw", "titleQuote"],
  },
]

function toBlock(node: RootContent): Node {
  switch (node.type) {
    case "heading":
      return nodes.heading.create({ level: node.depth }, toInline(node.children, []))
    case "blockquote":
      return nodes.blockquote.create(null, toBlocks(node.children))
    case "list": {
      const items = node.children.map((item) =>
        nodes.list_item.create({ spread: item.spread ?? false }, toItemBlocks(item.children))
      )
      const spread = node.spread ?? false
      return node.ordered
        ? nodes.ordered_list.create({ start: node.start ?? 1, spread }, items)
        : nodes.bullet_list.create({ spread }, items)
    }
    case "thematicBreak":
      return nodes.thematic_break.create()
    default:
      return nodes.paragraph.create(null, "children" in node ? toInline(node.children as PhrasingContent[], []) : null)
  }
}

function toBlocks(children: readonly RootContent[]): Node[] {
  return children.length > 0 ? children.map(toBlock) : [nodes.paragraph.create()]
}

/** Markdown has no way to write the empty line over a list inside an item, so every such list gets it. */
function toItemBlocks(children: readonly RootContent[]): Node[] {
  const blocks = toBlocks(children)
  return isList(blocks[0]) ? [nodes.paragraph.create(), ...blocks] : blocks
}

function toInline(children: readonly PhrasingContent[], active: readonly Mark[]): Node[] {
  return children.flatMap((child): Node[] => {
      switch (child.type) {
        case "text":
          return child.value ? [rulesSchema.text(child.value, active)] : []
        case "break":
          return [nodes.hard_break.create({ isSoft: isSoftBreak(child) }, null, active)]
        case "strong":
          return toInline(child.children, marks.strong.create().addToSet(active))
        case "emphasis":
          return toInline(child.children, marks.em.create().addToSet(active))
        case "link":
          return toInline(child.children, marks.link.create({ href: child.url, title: child.title ?? null }).addToSet(active))
        default:
          return []
      }
    })
}

/** A line, a quote or a whole list with nothing on it exists only while the person writes. */
function isEmpty(node: Node): boolean {
  if (node.isTextblock) return !hasVisibleText(node.textContent)
  return node.type !== nodes.thematic_break && node.children.every(isEmpty)
}

function fromBlock(node: Node): BlockContent[] {
  // Inside a list that has a text, an empty item still counts: without it, the numbers of the others would change.
  if (!isList(node) && isEmpty(node)) return []
  switch (node.type) {
    case nodes.heading: {
      const depth = Number(node.attrs.level) as 1 | 2 | 3 | 4 | 5 | 6
      // Only the first two levels can have more than one line.
      return [{ type: "heading", depth, children: fromInline(node, { hasBreaks: depth < 3 }) }]
    }
    case nodes.blockquote:
      return [{ type: "blockquote", children: node.children.flatMap(fromBlock) }]
    case nodes.bullet_list:
      return [listOf(node, { ordered: false })]
    case nodes.ordered_list:
      return [listOf(node, { ordered: true, start: Number(node.attrs.start) })]
    case nodes.thematic_break:
      return [{ type: "thematicBreak" }]
    default:
      return [{ type: "paragraph", children: fromInline(node, { hasBreaks: true }) }]
  }
}

function listOf(node: Node, kind: Pick<List, "ordered" | "start">): List {
  const children = node.children.map(
    (item): ListItem => ({
      type: "listItem",
      spread: Boolean(item.attrs.spread),
      children: item.children.flatMap(fromBlock),
    })
  )
  return { type: "list", ...kind, spread: Boolean(node.attrs.spread), children }
}

type Run = { text: string | null; isSoft: boolean; marks: readonly Mark[] }

function fromInline(block: Node, { hasBreaks }: { hasBreaks: boolean }): PhrasingContent[] {
  const runs = block.children.map((node): Run => {
    if (node.isText) return { text: node.text ?? "", isSoft: false, marks: node.marks }
    if (!hasBreaks) return { text: " ", isSoft: false, marks: node.marks }
    return { text: null, isSoft: Boolean(node.attrs.isSoft), marks: node.marks }
  })
  return trimLines(nest(runs, []))
}

/** The mark that goes on for longer is the one outside, so that none is closed and opened again. */
function nest(runs: readonly Run[], open: readonly Mark[]): PhrasingContent[] {
  const content: PhrasingContent[] = []
  for (let index = 0; index < runs.length; ) {
    const run = runs[index]
    const candidates = run.marks
      .filter((mark) => !mark.isInSet(open))
      .map((mark) => ({ mark, length: lengthOf(mark, runs, index) }))
      .sort((one, other) => other.length - one.length)
    const longest = candidates.at(0)
    if (longest) {
      const children = nest(runs.slice(index, index + longest.length), [...open, longest.mark])
      content.push(...wrap(longest.mark, children))
      index += longest.length
    } else {
      content.push(run.text === null ? breakOf(run.isSoft) : { type: "text", value: run.text })
      index += 1
    }
  }
  return mergeText(content)
}

function lengthOf(mark: Mark, runs: readonly Run[], from: number): number {
  const end = runs.findIndex((run, index) => index > from && !mark.isInSet(run.marks))
  return (end === -1 ? runs.length : end) - from
}

/** Markdown does not open or close a mark next to a space, so the ones at the edges stay outside. */
function wrap(mark: Mark, children: readonly PhrasingContent[]): PhrasingContent[] {
  const start = children.findIndex((node) => !isBlank(node))
  if (start === -1) return [...children]
  const end = children.findLastIndex((node) => !isBlank(node)) + 1
  const before = children.slice(0, start)
  const inside = children.slice(start, end)
  const after = children.slice(end)

  const first = inside[0]
  if (first.type === "text") {
    const value = first.value.trimStart()
    before.push({ type: "text", value: first.value.slice(0, first.value.length - value.length) })
    inside[0] = { type: "text", value }
  }
  const last = inside[inside.length - 1]
  if (last.type === "text") {
    const value = last.value.trimEnd()
    after.unshift({ type: "text", value: last.value.slice(value.length) })
    inside[inside.length - 1] = { type: "text", value }
  }
  return [...before, markedWith(mark, inside), ...after]
}

function isBlank(node: PhrasingContent): boolean {
  return node.type === "break" || (node.type === "text" && node.value.trim() === "")
}

function markedWith(mark: Mark, children: PhrasingContent[]): PhrasingContent {
  if (mark.type === marks.strong) return { type: "strong", children }
  if (mark.type === marks.em) return { type: "emphasis", children }
  const { href, title } = mark.attrs as { href: string; title: string | null }
  return { type: "link", url: href, title, children: children as Exclude<PhrasingContent, { type: "link" }>[] }
}

/** Without spaces around the breaks, which would not come back, nor breaks at the edges of the block. */
function trimLines(content: PhrasingContent[]): PhrasingContent[] {
  const isEdge = (node: PhrasingContent | undefined) => node === undefined || node.type === "break"
  const trimmed = content.flatMap((node, index): PhrasingContent[] => {
    if (node.type !== "text") return [node]
    let { value } = node
    if (isEdge(content[index - 1])) value = value.trimStart()
    if (isEdge(content[index + 1])) value = value.trimEnd()
    return value ? [{ type: "text", value }] : []
  })
  while (trimmed.at(0)?.type === "break") trimmed.shift()
  while (trimmed.at(-1)?.type === "break") trimmed.pop()
  // Two line breaks in a row would split the paragraph.
  return trimmed.map((node, index) =>
    node.type === "break" && [trimmed[index - 1], trimmed[index + 1]].some((other) => other?.type === "break")
      ? breakOf(false)
      : node
  )
}

function mergeText(content: readonly PhrasingContent[]): PhrasingContent[] {
  const merged: PhrasingContent[] = []
  for (const node of content) {
    if (node.type === "text" && !node.value) continue
    const last = merged.at(-1)
    if (node.type === "text" && last?.type === "text") merged[merged.length - 1] = { type: "text", value: last.value + node.value }
    else merged.push(node)
  }
  return merged
}

function breakOf(isSoft: boolean): Break | SoftBreak {
  return isSoft ? { type: "break", data: { isSoft: true } } : { type: "break" }
}
