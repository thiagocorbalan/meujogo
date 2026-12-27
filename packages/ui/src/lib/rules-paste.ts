import { Fragment, Slice, type Mark, type Node } from "prosemirror-model"
import { rulesSchema } from "./rules-schema"

const { paragraph, hard_break } = rulesSchema.nodes

// Deeper than this the text could be written but not read back.
const MAX_CONTAINERS = 8
const MAX_DEPTH = 200

const EMBEDDED = "script, style, template, noscript, iframe, object, embed, svg, math, canvas, audio, video, head, title"
const EMOJI = /^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u

/** Rewrites what the schema would lose from another app. The parsed document is inert: it runs and loads nothing. */
export function cleanPastedHtml(html: string): string {
  const pasted = new DOMParser().parseFromString(html, "text/html")
  pasted.querySelectorAll(EMBEDDED).forEach((element) => element.remove())
  // Some chats copy the emoji as a picture.
  pasted.querySelectorAll("img").forEach((image) => image.replaceWith(EMOJI.test(image.alt) ? image.alt : ""))
  if (isTooNested(pasted.body)) return toParagraphs(pasted.body.textContent)

  pasted.querySelectorAll("tr").forEach((row) => {
    const line = pasted.createElement("p")
    line.textContent = Array.from(row.cells, (cell) => cell.textContent.trim().replace(/\s+/g, " ")).join(" | ")
    row.replaceWith(line)
  })
  return pasted.body.innerHTML
}

/** A blank line starts another paragraph, and the other line breaks stay inside it. */
export function parsePastedText(text: string, marks: readonly Mark[]): Slice {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n\s*/)
    .map((block) =>
      paragraph.create(
        null,
        block.split("\n").flatMap((line, index): Node[] => [
          ...(index > 0 ? [hard_break.create({ isSoft: true })] : []),
          ...(line ? [rulesSchema.text(line, marks)] : []),
        ])
      )
    )
  return new Slice(Fragment.from(paragraphs), 1, 1)
}

function isTooNested(body: HTMLElement): boolean {
  const depths = new Map<Element, { depth: number; containers: number }>([[body, { depth: 0, containers: 0 }]])
  for (const element of body.querySelectorAll("*")) {
    const parent = (element.parentElement && depths.get(element.parentElement)) ?? { depth: 0, containers: 0 }
    const depth = parent.depth + 1
    const containers = parent.containers + (element.matches("ul, ol, blockquote") ? 1 : 0)
    if (depth > MAX_DEPTH || containers > MAX_CONTAINERS) return true
    depths.set(element, { depth, containers })
  }
  return false
}

function toParagraphs(text: string): string {
  const holder = document.implementation.createHTMLDocument().createElement("div")
  for (const line of text.split("\n").filter((candidate) => candidate.trim())) {
    const paragraphElement = holder.ownerDocument.createElement("p")
    paragraphElement.textContent = line
    holder.append(paragraphElement)
  }
  return holder.innerHTML
}
