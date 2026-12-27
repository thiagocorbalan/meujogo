import { baseKeymap, setBlockType, toggleMark, wrapIn } from "prosemirror-commands"
import { history, redo, undo } from "prosemirror-history"
import { inputRules, textblockTypeInputRule, undoInputRule, wrappingInputRule } from "prosemirror-inputrules"
import { keymap } from "prosemirror-keymap"
import type { Mark, NodeType, ResolvedPos } from "prosemirror-model"
import { liftListItem, sinkListItem, splitListItem, wrapInList } from "prosemirror-schema-list"
import { Selection, TextSelection, type Command, type EditorState, type Plugin, type Transaction } from "prosemirror-state"
import { liftTarget } from "prosemirror-transform"
import { safeLink } from "./rules-markdown"
import { rulesSchema } from "./rules-schema"

const { nodes, marks } = rulesSchema

export type RulesFormat =
  | "bold"
  | "italic"
  | "heading"
  | "subheading"
  | "bulleted-list"
  | "numbered-list"
  | "quote"

const COMMANDS: Record<RulesFormat, Command> = {
  bold: toggleMark(marks.strong),
  italic: toggleMark(marks.em),
  heading: toggleHeading(1),
  subheading: toggleHeading(2),
  "bulleted-list": toggleList(nodes.bullet_list),
  "numbered-list": toggleList(nodes.ordered_list),
  quote: toggleQuote,
}

export function toggleFormat(format: RulesFormat): Command {
  return COMMANDS[format]
}

export function hasFormat(state: EditorState, format: RulesFormat): boolean {
  const { $from } = state.selection
  switch (format) {
    case "bold":
      return hasMark(state, marks.strong.create())
    case "italic":
      return hasMark(state, marks.em.create())
    case "heading":
      return $from.parent.type === nodes.heading && $from.parent.attrs.level === 1
    case "subheading":
      return $from.parent.type === nodes.heading && Number($from.parent.attrs.level) > 1
    case "bulleted-list":
      return closestList($from)?.type === nodes.bullet_list
    case "numbered-list":
      return closestList($from)?.type === nodes.ordered_list
    case "quote":
      return depthOf($from, nodes.blockquote) !== null
  }
}

function hasMark({ selection, storedMarks, doc }: EditorState, mark: Mark): boolean {
  const { $from, from, to, empty } = selection
  if (empty) return mark.isInSet(storedMarks ?? $from.marks())
  return doc.rangeHasMark(from, to, mark.type)
}

/** The link under the cursor, or at the start of the selection. */
export function linkAt({ selection, doc }: EditorState): { from: number; to: number; href: string } | null {
  const { $from, from, to, empty } = selection
  const findIn = (nodeAt: typeof $from.nodeAfter) => nodeAt?.marks.find(({ type }) => type === marks.link)
  const link = findIn($from.nodeAfter) ?? (empty ? findIn($from.nodeBefore) : undefined)
  if (!link) return null

  const parent = $from.parent
  const start = $from.start()
  let first = $from.index()
  if (!parent.maybeChild(first) || !link.isInSet(parent.child(first).marks)) first -= 1
  let last = first
  while (first > 0 && link.isInSet(parent.child(first - 1).marks)) first -= 1
  while (last + 1 < parent.childCount && link.isInSet(parent.child(last + 1).marks)) last += 1
  const range = { from: start, to: start }
  parent.forEach((child, offset, index) => {
    if (index === first) range.from = start + offset
    if (index === last) range.to = start + offset + child.nodeSize
  })
  const isWithin = doc.resolve(from).sameParent(doc.resolve(to)) && from >= range.from && to <= range.to
  return isWithin ? { ...range, href: String(link.attrs.href) } : null
}

/** Without a selection, it writes the text; over a link, it changes that link. */
export function setLink(href: string, text: string): Command {
  return (state, dispatch) => {
    const link = marks.link.create({ href })
    const { from, to } = linkAt(state) ?? state.selection
    const { tr } = state
    if (from === to) {
      const active = state.storedMarks ?? state.selection.$from.marks()
      tr.replaceSelectionWith(rulesSchema.text(text, link.addToSet(active)), false)
    } else {
      tr.removeMark(from, to, marks.link).addMark(from, to, link)
    }
    dispatch?.(tr.scrollIntoView())
    return true
  }
}

export const removeLink: Command = (state, dispatch) => {
  const link = linkAt(state)
  if (!link) return false
  dispatch?.(state.tr.removeMark(link.from, link.to, marks.link))
  return true
}

/** What the person typed as an address, also without `https://`; `null` when a link cannot open it. */
export function readAddress(typed: string): string | null {
  const address = typed.trim()
  const written = safeLink(address)
  if (written) return written
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(address)) return safeLink(`mailto:${address}`)
  return /^[\p{L}\d_-]+(\.[\p{L}\d_-]+)+([/?#:]\S*)?$/u.test(address) ? safeLink(`https://${address}`) : null
}

export function rulesPlugins(openLink: () => void): Plugin[] {
  const insertBreak: Command = (state, dispatch) => {
    const { parent } = state.selection.$from
    // Markdown has no line break in the titles below the second level.
    if (parent.type === nodes.heading && Number(parent.attrs.level) > 2) return false
    dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView())
    return true
  }

  return [
    inputRules({
      rules: [
        wrappingInputRule(/^\s*[-+*]\s$/, nodes.bullet_list),
        wrappingInputRule(
          /^(\d{1,9})[.)]\s$/,
          nodes.ordered_list,
          (match) => ({ start: Number(match[1]) }),
          (match, list) => list.childCount + Number(list.attrs.start) === Number(match[1])
        ),
        wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
        textblockTypeInputRule(/^(#{1,2})\s$/, nodes.heading, (match) => ({ level: match[1].length })),
      ],
    }),
    keymap({
      Enter: splitListItem(nodes.list_item),
      "Shift-Enter": insertBreak,
      Backspace: undoInputRule,
      "Mod-b": COMMANDS.bold,
      "Mod-i": COMMANDS.italic,
      "Mod-k": () => {
        openLink()
        return true
      },
      "Mod-a": selectAllText,
      "Mod-z": undo,
      "Shift-Mod-z": redo,
      "Mod-y": redo,
      "Mod-]": sinkListItem(nodes.list_item),
      "Mod-[": liftListItem(nodes.list_item),
    }),
    keymap(baseKeymap),
    history(),
  ]
}

/** A selection of the whole document is outside of every block, where no title, list or link is found. */
const selectAllText: Command = ({ doc, selection, tr }, dispatch) => {
  const all = TextSelection.between(Selection.atStart(doc).$from, Selection.atEnd(doc).$to)
  // A second time, it also takes what is not text at the edges.
  if (selection.eq(all)) return false
  dispatch?.(tr.setSelection(all))
  return true
}

function toggleHeading(level: 1 | 2): Command {
  return (state, dispatch) => {
    if (hasFormat(state, level === 1 ? "heading" : "subheading")) return setBlockType(nodes.paragraph)(state, dispatch)
    return onSelectedLines(setBlockType(nodes.heading, { level }), { isEachLineApart: false })(state, dispatch)
  }
}

function toggleList(type: NodeType): Command {
  return (state, dispatch) => {
    const list = closestList(state.selection.$from)
    if (list?.type === type) return liftListItem(nodes.list_item)(state, dispatch)
    if (list) {
      dispatch?.(state.tr.setNodeMarkup(list.position, type, { spread: list.spread }))
      return true
    }
    return onSelectedLines(wrapInList(type), { isEachLineApart: true })(state, dispatch)
  }
}

function toggleQuote(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { $from, $to } = state.selection
  if (depthOf($from, nodes.blockquote) === null) return wrapIn(nodes.blockquote)(state, dispatch)
  const range = $from.blockRange($to, (node) => node.type === nodes.blockquote)
  const target = range ? liftTarget(range) : null
  if (!range || target === null) return false
  dispatch?.(state.tr.lift(range, target).scrollIntoView())
  return true
}

/**
 * A paragraph can hold many lines, as a text pasted from a chat does. This takes the selected ones out of it
 * first, so that a title or a list does not swallow the others.
 */
function onSelectedLines(command: Command, { isEachLineApart }: { isEachLineApart: boolean }): Command {
  return (state, dispatch) => {
    const { from, to, $from, $to } = state.selection
    const breaks: number[] = []
    state.doc.nodesBetween($from.start(), $to.end(), (node, position) => {
      if (node.type === nodes.hard_break) breaks.push(position)
    })
    const before = breaks.filter((position) => position < from).at(-1)
    const after = breaks.find((position) => position >= to)
    const inside = isEachLineApart ? breaks.filter((position) => position >= from && position < to) : []
    const splits = [before, ...inside, after].filter((position) => position !== undefined)
    if (splits.length === 0 || !(state.selection instanceof TextSelection)) return command(state, dispatch)

    const { tr } = state
    for (const position of splits.reverse()) tr.delete(position, position + 1).split(position)
    return command(state.apply(tr), dispatch && ((change) => {
      change.steps.forEach((step) => tr.step(step))
      dispatch(tr.scrollIntoView())
    }))
  }
}

function closestList($position: ResolvedPos): { type: NodeType; position: number; spread: boolean } | null {
  for (let depth = $position.depth; depth > 0; depth--) {
    const node = $position.node(depth)
    if (node.type === nodes.bullet_list || node.type === nodes.ordered_list) {
      return { type: node.type, position: $position.before(depth), spread: Boolean(node.attrs.spread) }
    }
  }
  return null
}

function depthOf($position: ResolvedPos, type: NodeType): number | null {
  for (let depth = $position.depth; depth > 0; depth--) if ($position.node(depth).type === type) return depth
  return null
}
