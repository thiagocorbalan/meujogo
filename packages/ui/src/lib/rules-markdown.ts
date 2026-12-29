import type { Break, Nodes, Parents, PhrasingContent, Root } from "mdast"
import { fromMarkdown, type Options } from "mdast-util-from-markdown"

/** Turned off in the parser, so the text shows as it was written instead of vanishing. */
const DIALECT: Options["extensions"] = [
  {
    disable: {
      null: ["codeFenced", "codeIndented", "codeText", "definition", "htmlFlow", "htmlText", "labelStartImage"],
    },
  },
]

// The parser takes quadratic time on some texts, and a deep tree overflows the stack of who walks it.
const MAX_LINES = 2_000
const MAX_CONTAINERS = 3_000
const MAX_CONTAINERS_PER_LINE = 10
const MAX_MATCHING_COST = 2_000_000
const CHARACTERS_PER_STEP = 4
const MAX_DEPTH = 40

/** How many lists and quotes, one inside the other, the editor makes. It stays below what is read back. */
export const MAX_EDITED_CONTAINERS = 8

const CONTAINER_MARKER = /[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))/y
const DIVIDER = /^[ \t]*(?:(?:-[ \t]*)+|(?:\*[ \t]*)+)$/
const LINE_BREAK = /\r\n?|\n/
const BLANK_LINE = /(?:\r\n?|\n)[ \t]*(?:\r\n?|\n)/
const MARKS = /\*+|_+|[[\]]/g
const LETTER = /\p{L}/u
// The same characters that the API takes for nothing: U+2800 is a blank Braille cell.
const VISIBLE_CHARACTER = /[^\p{White_Space}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u
const LINK_PROTOCOLS = ["http:", "https:", "mailto:"]

export const RULES_LINK_ATTRIBUTES = { target: "_blank", rel: "noopener nofollow" } as const

/** Text from a single line break, which shows as one but is not a hard break in the source. */
export type SoftBreak = Break & { data: { isSoft: true } }

export function isSoftBreak(node: Nodes): node is SoftBreak {
  return node.type === "break" && node.data !== undefined && "isSoft" in node.data
}

/** The formatting of the rules, or `null` when the text is too tangled to be formatted. */
export function parseRules(markdown: string): Root | null {
  if (isTooTangled(markdown)) return null
  const root = fromMarkdown(markdown, { extensions: DIALECT })
  if (isTooDeep(root)) return null
  splitSoftBreaks(root)
  return root
}

/** Whether nothing shows, as in a list, a quote or a title without a text. */
export function isBlankRules(markdown: string): boolean {
  // Most texts have a letter, and the screen asks this at each key.
  if (LETTER.test(markdown)) return false
  const root = parseRules(markdown)
  return root !== null && showsNothing(root)
}

export function hasVisibleText(text: string): boolean {
  return VISIBLE_CHARACTER.test(text)
}

function showsNothing(node: Nodes): boolean {
  if ("children" in node) return node.children.every(showsNothing)
  return node.type === "break" || (node.type === "text" && !hasVisibleText(node.value))
}

/** The address a link may open, or `null` when it is relative or of another kind. */
export function safeLink(address: string): string | null {
  if (!URL.canParse(address)) return null
  const { protocol, href } = new URL(address)
  return LINK_PROTOCOLS.includes(protocol) ? href : null
}

function isTooTangled(markdown: string): boolean {
  let lines = 0
  let containers = 0
  for (const line of markdown.split(LINE_BREAK)) {
    if (line.trim() === "") continue
    lines += 1
    const opened = countContainers(line)
    containers += opened
    if (lines > MAX_LINES || opened > MAX_CONTAINERS_PER_LINE || containers > MAX_CONTAINERS) return true
  }
  return isCostlyToMatch(markdown)
}

function countContainers(line: string): number {
  if (DIVIDER.test(line)) return 0
  let containers = 0
  CONTAINER_MARKER.lastIndex = 0
  while (CONTAINER_MARKER.test(line)) containers += 1
  return containers
}

/**
 * A mark that closes makes the parser walk back to the one that opened it, or to the start of the block when
 * there is none, and a link walks ahead to its end. Bold, italic and links that close right away are cheap,
 * however many there are.
 */
function isCostlyToMatch(markdown: string): boolean {
  let cost = 0
  for (const block of markdown.split(BLANK_LINE)) {
    const open: { mark: string; index: number; length: number }[] = []
    let index = 0
    for (const { 0: run, index: start } of block.matchAll(MARKS)) {
      if (cost > MAX_MATCHING_COST) return true
      index += 1
      const mark = run[0]
      if (mark === "[") continue
      if (mark === "]") {
        if (block[start + 1] === "(") cost += lengthOfLink(block, start) / CHARACTERS_PER_STEP
        continue
      }
      const canClose = /\S/.test(block[start - 1] ?? " ")
      const canOpen = /\S/.test(block[start + run.length] ?? " ")
      let { length } = run
      while (canClose && length > 0) {
        const position = open.findLastIndex((other) => other.mark === mark)
        const opener = open[position]
        cost += index - (opener?.index ?? 0)
        if (!opener) break
        const matched = Math.min(length, opener.length)
        // Each pair of a long run is one more level.
        cost += matched ** 2
        length -= matched
        opener.length -= matched
        open.length = opener.length > 0 ? position + 1 : position
      }
      if (canOpen && length > 0) open.push({ mark, index, length })
    }
  }
  return cost > MAX_MATCHING_COST
}

function lengthOfLink(block: string, start: number): number {
  const end = block.indexOf(")", start)
  return (end === -1 ? block.length : end) - start
}

function isTooDeep(root: Root): boolean {
  const pending: { node: Nodes; depth: number }[] = [{ node: root, depth: 0 }]
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { node, depth } = next
    if (depth > MAX_DEPTH) return true
    if ("children" in node) for (const child of node.children) pending.push({ node: child, depth: depth + 1 })
  }
  return false
}

function splitSoftBreaks(parent: Parents): void {
  const children = parent.children.flatMap((child): Parents["children"] => {
    if ("children" in child) splitSoftBreaks(child)
    return child.type === "text" && child.value.includes("\n") ? splitLines(child.value) : [child]
  })
  parent.children = children as typeof parent.children
}

function splitLines(text: string): PhrasingContent[] {
  return text.split("\n").flatMap((value, index) => {
    const line: PhrasingContent[] = value ? [{ type: "text", value }] : []
    return index === 0 ? line : [{ type: "break", data: { isSoft: true } } as SoftBreak, ...line]
  })
}
