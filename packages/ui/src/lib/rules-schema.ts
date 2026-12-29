import { Schema, type Attrs, type DOMOutputSpec, type Node } from "prosemirror-model"
import { RULES_LINK_ATTRIBUTES, safeLink } from "./rules-markdown"

/** Everything the rules can be made of. What is pasted and is not here loses the formatting and keeps the text. */
export const rulesSchema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*", parseDOM: [{ tag: "p" }], toDOM: () => ["p", 0] },
    heading: {
      group: "block",
      content: "inline*",
      attrs: { level: { default: 1 } },
      defining: true,
      parseDOM: [{ tag: "h1, h2, h3, h4, h5, h6", getAttrs: (title) => ({ level: levelOf(title) }) }],
      // One below the title of the screen, as `RulesText` shows them.
      toDOM: ({ attrs }) => [`h${String(Math.min(Number(attrs.level) + 1, 6))}`, { "data-level": String(attrs.level) }, 0],
    },
    blockquote: {
      group: "block",
      content: "block+",
      defining: true,
      parseDOM: [{ tag: "blockquote" }],
      toDOM: () => ["blockquote", 0],
    },
    bullet_list: {
      group: "block",
      content: "list_item+",
      attrs: { spread: { default: false } },
      parseDOM: [{ tag: "ul" }],
      toDOM: () => ["ul", 0],
    },
    ordered_list: {
      group: "block",
      content: "list_item+",
      attrs: { start: { default: 1 }, spread: { default: false } },
      parseDOM: [{ tag: "ol", getAttrs: (list) => ({ start: startOf(list) }) }],
      toDOM: ({ attrs }) => ["ol", attrs.start === 1 ? {} : { start: String(attrs.start) }, 0],
    },
    list_item: {
      content: "block+",
      attrs: { spread: { default: false } },
      defining: true,
      parseDOM: [{ tag: "li" }],
      toDOM: () => ["li", 0],
    },
    thematic_break: { group: "block", parseDOM: [{ tag: "hr" }], toDOM: () => ["hr"] },
    text: { group: "inline" },
    hard_break: {
      group: "inline",
      inline: true,
      selectable: false,
      attrs: { isSoft: { default: false } },
      parseDOM: [{ tag: "br" }],
      toDOM: () => ["br"],
      leafText: () => "\n",
    },
  },
  marks: {
    link: {
      attrs: { href: {}, title: { default: null } },
      inclusive: false,
      parseDOM: [{ tag: "a[href]", getAttrs: linkAttributes }],
      toDOM: ({ attrs }): DOMOutputSpec => {
        const href = safeLink(String(attrs.href))
        return href ? ["a", { href, title: attrs.title as string | null, ...RULES_LINK_ATTRIBUTES }, 0] : ["span", 0]
      },
    },
    strong: {
      parseDOM: [
        // Google Docs wraps all that is copied in a `<b>` that is not bold.
        { tag: "b, strong", getAttrs: (element) => (isBold(element.style.fontWeight || "bold") ? null : false) },
        { style: "font-weight", getAttrs: (weight) => (isBold(weight) ? null : false) },
      ],
      toDOM: () => ["strong", 0],
    },
    em: {
      parseDOM: [{ tag: "i, em" }, { style: "font-style=italic" }],
      toDOM: () => ["em", 0],
    },
  },
})

export function isList({ type }: Node): boolean {
  return type === rulesSchema.nodes.bullet_list || type === rulesSchema.nodes.ordered_list
}

/** What comes from outside becomes one of the two levels that the toolbar offers. */
function levelOf(title: HTMLElement): number {
  const written = Number(title.dataset.level)
  if (Number.isInteger(written) && written >= 1 && written <= 6) return written
  return title.nodeName === "H1" ? 1 : 2
}

function startOf(list: HTMLElement): number {
  const start = Number(list.getAttribute("start") ?? 1)
  return Number.isInteger(start) && start >= 0 && start <= 999_999_999 ? start : 1
}

function linkAttributes(link: HTMLElement): Attrs | false {
  const href = safeLink(link.getAttribute("href") ?? "")
  return href ? { href } : false
}

function isBold(weight: string): boolean {
  return /^(bold(er)?|[6-9]\d\d)$/.test(weight)
}
