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
const MAX_CONTAINERS_PER_LINE = 10
const MAX_DELIMITERS_PER_BLOCK = 1_000
const MAX_DEPTH = 40

const CONTAINER_MARKER = /[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))/y
const DIVIDER = /^[ \t]*(?:(?:-[ \t]*)+|(?:\*[ \t]*)+)$/
const LINK_PROTOCOLS = ["http:", "https:", "mailto:"]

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

/** The address a link may open, or `null` when it is relative or of another kind. */
export function safeLink(address: string): string | null {
  if (!URL.canParse(address)) return null
  const { protocol, href } = new URL(address)
  return LINK_PROTOCOLS.includes(protocol) ? href : null
}

function isTooTangled(markdown: string): boolean {
  let lines = 0
  let delimiters = 0
  for (const line of markdown.split(/\r\n?|\n/)) {
    if (line.trim() === "") {
      delimiters = 0
      continue
    }
    lines += 1
    delimiters += line.match(/\*+|_+|\[/g)?.length ?? 0
    if (lines > MAX_LINES || delimiters > MAX_DELIMITERS_PER_BLOCK) return true
    if (hasTooManyContainers(line)) return true
  }
  return false
}

function hasTooManyContainers(line: string): boolean {
  let containers = 0
  CONTAINER_MARKER.lastIndex = 0
  while (CONTAINER_MARKER.test(line)) {
    containers += 1
    if (containers > MAX_CONTAINERS_PER_LINE) {
      CONTAINER_MARKER.lastIndex = 0
      return !DIVIDER.test(line)
    }
  }
  return false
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
