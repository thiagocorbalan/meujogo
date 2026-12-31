"use client"

import * as React from "react"
import { Toolbar } from "@base-ui/react/toolbar"
import { EditorState, type Command } from "prosemirror-state"
import { EditorView } from "prosemirror-view"
import { Icon } from "@meujogo/ui/components/icon"
import { RulesLinkDialog, type LinkQuestion } from "@meujogo/ui/components/mj/rules-link-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { Toggle } from "@meujogo/ui/components/ui/toggle"
import { iconPath } from "@meujogo/ui/icons"
import {
  hasFormat,
  indentItem,
  linkAt,
  outdentItem,
  removeLink,
  rulesPlugins,
  setLink,
  toggleFormat,
  type RulesFormat,
} from "@meujogo/ui/lib/rules-commands"
import type { RulesDocument } from "@meujogo/ui/lib/rules-document"
import { cleanPastedHtml, parsePastedText, pastedHtmlParser } from "@meujogo/ui/lib/rules-paste"
import { rulesTextStyles } from "@meujogo/ui/lib/rules-styles"
import { cn } from "@meujogo/ui/lib/utils"

type FormatLabel = { format: RulesFormat; label: string }

const TEXT_FORMATS: FormatLabel[] = [
  { format: "bold", label: "Negrito" },
  { format: "italic", label: "Itálico" },
  { format: "heading", label: "Título" },
  { format: "subheading", label: "Subtítulo" },
  { format: "bulleted-list", label: "Lista" },
  { format: "numbered-list", label: "Lista numerada" },
]
const QUOTE: FormatLabel = { format: "quote", label: "Citação" }

// The header and the toolbar stay over the text, and so does the action bar.
const KEEP_IN_SIGHT = { top: 128, right: 0, bottom: 128, left: 0 }

type RulesVisualEditorProps = {
  /** Lido uma vez: para trocar o texto, troque a `key`. */
  rules: RulesDocument
  onWrite: (markdown: string) => void
  label: string
  describedBy?: string
  isInvalid: boolean
  isReadOnly: boolean
}

function RulesVisualEditor({ rules, onWrite, label, describedBy, isInvalid, isReadOnly }: RulesVisualEditorProps) {
  const leavingId = React.useId()
  const holder = React.useRef<HTMLDivElement>(null)
  const view = React.useRef<EditorView>(null)
  const [question, setQuestion] = React.useState<LinkQuestion | null>(null)
  const [isAsking, setIsAsking] = React.useState(false)
  const askLink = React.useEffectEvent(() => {
    if (!view.current || isReadOnly) return
    const { state } = view.current
    const link = linkAt(state)
    setQuestion({ address: link?.href ?? "", hasLink: link !== null, asksText: link === null && state.selection.empty })
    setIsAsking(true)
  })
  const [state, setState] = React.useState(() =>
    EditorState.create({ doc: rules.doc, plugins: rulesPlugins(() => askLink()) })
  )
  const write = React.useEffectEvent((next: EditorState) => onWrite(rules.write(next.doc)))
  const initialState = React.useEffectEvent(() => state)

  const props = {
    editable: () => !isReadOnly,
    attributes: {
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": label,
      "aria-describedby": describedBy ? `${describedBy} ${leavingId}` : leavingId,
      ...(isInvalid ? { "aria-invalid": "true" } : {}),
      ...(isReadOnly ? { "aria-readonly": "true" } : {}),
      class: cn(
        rulesTextStyles,
        "relative min-h-[50svh] rounded-lg bg-surface-2 p-4 whitespace-break-spaces outline-none [font-variant-ligatures:none] focus-visible:ring-2 focus-visible:ring-ring aria-invalid:ring-2 aria-invalid:ring-destructive [&_li]:relative",
        "[&_.ProseMirror-selectednode]:outline-2 [&_.ProseMirror-selectednode]:outline-ring",
        "[&_.ProseMirror-separator]:m-0! [&_.ProseMirror-separator]:inline! [&_.ProseMirror-separator]:border-0!"
      ),
    },
  }
  const latestProps = React.useEffectEvent(() => props)

  React.useEffect(() => {
    if (!holder.current) return
    const editor = new EditorView(holder.current, {
      ...latestProps(),
      state: initialState(),
      dispatchTransaction(transaction) {
        const next = editor.state.apply(transaction)
        editor.updateState(next)
        setState(next)
        if (transaction.docChanged) write(next)
      },
      transformPastedHTML: cleanPastedHtml,
      clipboardParser: pastedHtmlParser,
      clipboardTextParser: (text, $context) => parsePastedText(text, $context.marks()),
      scrollMargin: KEEP_IN_SIGHT,
      scrollThreshold: KEEP_IN_SIGHT,
    })
    view.current = editor
    return () => {
      view.current = null
      editor.destroy()
    }
  }, [])

  React.useEffect(() => {
    view.current?.setProps(latestProps())
  }, [label, describedBy, isInvalid, isReadOnly])

  function run(command: Command, event?: React.MouseEvent) {
    const editor = view.current
    if (!editor || isReadOnly) return
    command(editor.state, editor.dispatch)
    // From the keyboard, the focus stays on the button, which then says its new state.
    if (event && event.detail > 0) editor.focus()
  }

  const formatButton = ({ format, label: name }: FormatLabel) => (
    <FormatButton
      key={format}
      icon={format}
      label={name}
      isOn={hasFormat(state, format)}
      onClick={(event) => run(toggleFormat(format), event)}
    />
  )
  const moveButton = (icon: string, name: string, command: Command) => (
    <MoveButton icon={icon} label={name} disabled={isReadOnly || !command(state)} onClick={(event) => run(command, event)} />
  )

  return (
    <div className="flex flex-col gap-3">
      <Toolbar.Root
        aria-label="Formatação"
        disabled={isReadOnly}
        className="sticky top-topbar z-20 grid grid-cols-10 rounded-xl border border-line bg-surface p-px"
        // Taking the focus would close the keyboard of the phone.
        onMouseDown={(event) => event.preventDefault()}
      >
        {TEXT_FORMATS.map(formatButton)}
        {moveButton("outdent", "Recuar item", outdentItem)}
        {moveButton("indent", "Avançar item", indentItem)}
        {formatButton(QUOTE)}
        <FormatButton icon="link" label="Link" isOn={linkAt(state) !== null} hasDialog onClick={() => askLink()} />
      </Toolbar.Root>
      <div ref={holder} className="rounded-xl bg-surface p-2" />
      <p id={leavingId} className="text-sm text-muted-foreground pointer-coarse:sr-only">
        Numa lista, Tab avança o item e Shift+Tab recua. Para sair do texto, aperte Esc e depois Tab.
      </p>
      <RulesLinkDialog
        open={isAsking}
        question={question}
        onClose={() => setIsAsking(false)}
        onApply={(href, text) => run(setLink(href, text))}
        onRemove={() => run(removeLink)}
        returnFocusTo={() => view.current?.dom ?? null}
      />
    </div>
  )
}

// The ten fit side by side on a narrow phone.
const TOOLBAR_BUTTON =
  "h-11 w-full min-w-0 rounded-lg bg-transparent px-0 text-ink after:hidden aria-disabled:opacity-45 [&_svg]:h-[22px]! [&_svg]:w-full! [&_svg]:max-w-[22px]"

type FormatButtonProps = {
  icon: string
  label: string
  isOn: boolean
  hasDialog?: boolean
  onClick: (event: React.MouseEvent) => void
}

function FormatButton({ icon, label, isOn, hasDialog, onClick }: FormatButtonProps) {
  return (
    <Toolbar.Button
      render={<Toggle pressed={isOn} />}
      aria-label={label}
      aria-haspopup={hasDialog ? "dialog" : undefined}
      title={label}
      onClick={onClick}
      className={TOOLBAR_BUTTON}
    >
      <Icon path={iconPath(icon)} />
    </Toolbar.Button>
  )
}

type MoveButtonProps = {
  icon: string
  label: string
  disabled: boolean
  onClick: (event: React.MouseEvent) => void
}

function MoveButton({ icon, label, disabled, onClick }: MoveButtonProps) {
  return (
    <Toolbar.Button
      render={<Button variant="ghost" size="icon" focusableWhenDisabled />}
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(TOOLBAR_BUTTON, "aria-disabled:hover:bg-transparent")}
    >
      <Icon path={iconPath(icon)} />
    </Toolbar.Button>
  )
}

export { RulesVisualEditor }
