import * as React from "react"
import { flushSync } from "react-dom"
import { ColorPicker, toHex, type NamedColor } from "@meujogo/ui/components/mj/color-picker"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"

type NewVestSheetProps = NewVestFormProps & {
  title: string
  description?: string
  open: boolean
  onOpenChange: (isOpen: boolean) => void
}

/** Uma cor de colete nova, com nome, da paleta ou qualquer outra. */
function NewVestSheet({ title, description, open, onOpenChange, ...form }: NewVestSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 overflow-hidden">
        <SheetHeader className="pr-14">
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <NewVestForm {...form} />
      </SheetContent>
    </Sheet>
  )
}

type NewVestFormProps = {
  palette: readonly NamedColor[]
  /** Cores da paleta que aparecem, mas não se escolhem. */
  taken?: readonly string[]
  submitLabel: string
  /** O que impede a cor de entrar; `list` é um erro que não é de um campo. */
  findErrors: (color: NamedColor) => { list?: string; name?: string; hex?: string }
  onAdd: (color: NamedColor) => void
}

function NewVestForm({ palette, taken, submitLabel, findErrors, onAdd }: NewVestFormProps) {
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
      <Button type="submit">{submitLabel}</Button>
    </form>
  )
}

export { NewVestSheet }
export type { NewVestSheetProps }
