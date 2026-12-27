import * as React from "react"
import { flushSync } from "react-dom"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { ColorPicker, toHex, type NamedColor } from "@meujogo/ui/components/mj/color-picker"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"

type VestItem = NamedColor & {
  /** Cor de um time; as outras são extras para troca. */
  isDefault: boolean
}

type VestSetErrors = {
  list?: string
  /** Pela posição da cor em `value`. */
  items?: Partial<Record<number, { name?: string; hex?: string }>>
}

type VestSetEditorProps = {
  label: string
  palette: readonly NamedColor[]
  /** As cores dos times primeiro, na ordem de uso. */
  value: readonly VestItem[]
  onChange: (value: VestItem[]) => void
  /** Confere a lista com a cor nova no fim, antes de ela entrar. */
  validate: (value: VestItem[]) => VestSetErrors
  errors?: VestSetErrors
  disabled?: boolean
}

const GROUPS = [
  { isDefault: true, title: "Uma cor por time, na ordem", empty: "Nenhuma cor ainda.", passLabel: "para extras" },
  { isDefault: false, title: "Extras para troca", empty: "Nenhuma cor extra.", passLabel: "para os times" },
] as const

type Group = (typeof GROUPS)[number]
type Action = "up" | "down" | "pass" | "remove"

/** Jogo de coletes de uma quadra: as cores dos times, em ordem, e as extras. */
function VestSetEditor({ label, palette, value, onChange, validate, errors = {}, disabled }: VestSetEditorProps) {
  const id = React.useId()
  const rootRef = React.useRef<HTMLDivElement>(null)
  const [news, setNews] = React.useState("")
  const [adding, setAdding] = React.useState({ isOpen: false, isDefault: true })

  /** Every change moves or removes the row that has the keyboard, and the browser would drop it. */
  function change(next: VestItem[], text: string, focusOn: string) {
    flushSync(() => {
      onChange(teamsFirst(next))
      setNews(text)
    })
    rootRef.current?.querySelector<HTMLElement>(focusOn)?.focus()
  }

  function move(vest: VestItem, step: -1 | 1) {
    const group = value.filter(({ isDefault }) => isDefault === vest.isDefault)
    const from = group.indexOf(vest)
    const reordered = group.with(from, group[from + step]).with(from + step, vest)
    const others = value.filter(({ isDefault }) => isDefault !== vest.isDefault)
    const text = `${vest.name}: ${String(from + step + 1)} de ${String(group.length)}.`
    change([...reordered, ...others], text, buttonOf(vest, step < 0 ? "up" : "down"))
  }

  function pass(vest: VestItem, group: Group) {
    const passed = { ...vest, isDefault: !vest.isDefault }
    change([...value.filter((other) => other !== vest), passed], `${vest.name} foi ${group.passLabel}.`, buttonOf(vest, "pass"))
  }

  function remove(vest: VestItem) {
    const group = value.filter(({ isDefault }) => isDefault === vest.isDefault)
    const position = group.indexOf(vest)
    const neighbor = group[position + 1] ?? group[position - 1]
    const focusOn = neighbor ? buttonOf(neighbor, "remove") : `[data-add="${String(vest.isDefault)}"]`
    change(value.filter((other) => other !== vest), `${vest.name} saiu.`, focusOn)
  }

  return (
    <div
      ref={rootRef}
      role="group"
      tabIndex={-1}
      aria-labelledby={`${id}-label`}
      aria-describedby={errors.list ? `${id}-error` : undefined}
      data-slot="vest-set-editor"
      data-invalid={errors.list || errors.items ? true : undefined}
      className="flex flex-col gap-4 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <SectionTitle id={`${id}-label`} title={label} />
      {errors.list ? <ErrorMessage id={`${id}-error`}>{errors.list}</ErrorMessage> : null}
      {GROUPS.map((group) => {
        const titleId = `${id}-${String(group.isDefault)}`
        const vests = value.filter(({ isDefault }) => isDefault === group.isDefault)
        return (
          <div key={titleId} role="group" aria-labelledby={titleId} className="flex flex-col gap-2">
            <h3 id={titleId} className="text-sm font-semibold text-foreground">
              {group.title}
            </h3>
            <div className="overflow-hidden rounded-xl bg-surface">
              {vests.length > 0 ? (
                <ul>
                  {vests.map((vest, position) => (
                    <VestRow
                      key={`${vest.hex} ${vest.name}`}
                      vest={vest}
                      number={group.isDefault ? position + 1 : undefined}
                      passLabel={group.passLabel}
                      isFirst={position === 0}
                      isLast={position === vests.length - 1}
                      errors={errors.items?.[value.indexOf(vest)]}
                      disabled={disabled}
                      onMove={(step) => move(vest, step)}
                      onPass={() => pass(vest, group)}
                      onRemove={() => remove(vest)}
                    />
                  ))}
                </ul>
              ) : (
                <p className="border-b border-line p-4 text-sm font-medium text-muted-foreground">{group.empty}</p>
              )}
              <Button
                id={`${titleId}-add`}
                data-add={group.isDefault}
                aria-labelledby={`${titleId}-add ${titleId}`}
                variant="ghost"
                disabled={disabled}
                onClick={() => setAdding({ isOpen: true, isDefault: group.isDefault })}
                className="w-full rounded-none focus-visible:ring-inset"
              >
                <Icon path={iconPath("add")} />
                Adicionar cor
              </Button>
            </div>
          </div>
        )
      })}
      <p role="status" className="sr-only">
        {news}
      </p>
      <Sheet open={adding.isOpen} onOpenChange={(isOpen) => setAdding({ ...adding, isOpen })}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 overflow-hidden">
          <SheetHeader className="pr-14">
            <SheetTitle>Adicionar cor</SheetTitle>
          </SheetHeader>
          <NewVestForm
            palette={palette}
            taken={value.map(({ hex }) => hex)}
            findErrors={(color) => {
              const { list, items } = validate([...value, { ...color, isDefault: adding.isDefault }])
              return { list, ...items?.[value.length] }
            }}
            onAdd={(color) => {
              onChange(teamsFirst([...value, { ...color, isDefault: adding.isDefault }]))
              setNews(`${color.name} entrou.`)
              setAdding({ ...adding, isOpen: false })
            }}
          />
        </SheetContent>
      </Sheet>
    </div>
  )
}

type VestRowProps = {
  vest: VestItem
  number?: number
  passLabel: string
  isFirst: boolean
  isLast: boolean
  errors?: { name?: string; hex?: string }
  disabled?: boolean
  onMove: (step: -1 | 1) => void
  onPass: () => void
  onRemove: () => void
}

function VestRow({ vest, number, passLabel, isFirst, isLast, errors, disabled, onMove, onPass, onRemove }: VestRowProps) {
  const actions = [
    { id: "up", icon: "up", label: `Subir ${vest.name}`, isBlocked: isFirst, run: () => onMove(-1) },
    { id: "down", icon: "down", label: `Descer ${vest.name}`, isBlocked: isLast, run: () => onMove(1) },
    { id: "pass", icon: "substitution", label: `Passar ${vest.name} ${passLabel}`, isBlocked: false, run: onPass },
    { id: "remove", icon: "close", label: `Remover ${vest.name}`, isBlocked: false, run: onRemove },
  ] as const

  return (
    <li data-vest={vest.hex} className="ml-4 border-b border-line py-1.5 pr-1">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="flex min-w-0 shrink grow basis-[min-content] items-center gap-2 py-1.5 text-[15px] leading-snug font-bold text-foreground">
          {number ? <span className="min-w-4 shrink-0 font-num text-base font-semibold text-muted-foreground">{number}</span> : null}
          <Vest hex={vest.hex} size="lg" />
          <span className="min-w-0 wrap-break-word">{vest.name}</span>
        </span>
        <span className="ml-auto flex shrink-0">
          {actions.map(({ id, icon, label, isBlocked, run }) => (
            <Button
              key={id}
              data-action={id}
              variant="ghost"
              size="icon"
              aria-label={label}
              disabled={disabled || isBlocked}
              focusableWhenDisabled={!disabled}
              onClick={run}
              className="text-muted-foreground focus-visible:ring-inset data-disabled:opacity-35"
            >
              <Icon path={iconPath(icon)} />
            </Button>
          ))}
        </span>
      </div>
      {errors?.name ? <ErrorMessage>{errors.name}</ErrorMessage> : null}
      {errors?.hex ? <ErrorMessage>{errors.hex}</ErrorMessage> : null}
    </li>
  )
}

type NewVestFormProps = {
  palette: readonly NamedColor[]
  taken: readonly string[]
  findErrors: (color: NamedColor) => { list?: string; name?: string; hex?: string }
  onAdd: (color: NamedColor) => void
}

function NewVestForm({ palette, taken, findErrors, onAdd }: NewVestFormProps) {
  const formRef = React.useRef<HTMLFormElement>(null)
  const [color, setColor] = React.useState("")
  const [name, setName] = React.useState("")
  const [isPaletteName, setIsPaletteName] = React.useState(false)
  const [errors, setErrors] = React.useState<ReturnType<NewVestFormProps["findErrors"]>>({})

  function changeColor(next: string) {
    setColor(next)
    setErrors({ ...errors, hex: undefined })
    const isOwnName = name.trim() !== "" && !isPaletteName
    if (isOwnName) return
    // A name of the palette on another color would mislead, and would refuse the real one later.
    const known = palette.find(({ hex }) => hex === toHex(next))
    setName(known?.name ?? "")
    setIsPaletteName(known !== undefined)
    if (known) setErrors({})
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    // React carries the event through the portal to the form of the screen.
    event.stopPropagation()
    const vest = { name: name.trim(), hex: toHex(color) }
    const found = findErrors(vest)
    if (!found.list && !found.name && !found.hex) {
      onAdd(vest)
      return
    }
    flushSync(() => setErrors(found))
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      <ColorPicker label="Cor" palette={palette} taken={taken} value={color} onChange={changeColor} error={errors.hex} />
      <TextField
        label="Nome da cor"
        value={name}
        onChange={(next) => {
          setName(next)
          setIsPaletteName(false)
          setErrors({ ...errors, name: undefined })
        }}
        error={errors.name}
      />
      {errors.list ? <ErrorMessage>{errors.list}</ErrorMessage> : null}
      <Button type="submit">Adicionar</Button>
    </form>
  )
}

function teamsFirst(vests: readonly VestItem[]): VestItem[] {
  return [...vests.filter(({ isDefault }) => isDefault), ...vests.filter(({ isDefault }) => !isDefault)]
}

function buttonOf({ hex }: VestItem, action: Action): string {
  return `[data-vest="${hex}"] [data-action="${action}"]`
}

export { VestSetEditor }
export type { VestItem, VestSetEditorProps, VestSetErrors }
