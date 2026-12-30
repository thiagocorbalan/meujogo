import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Button } from "@meujogo/ui/components/ui/button"
import { Field, FieldLabel, FieldTitle } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"

type NamedColor = { name: string; hex: string }

type ColorPickerProps = {
  label: string
  palette: readonly NamedColor[]
  /** Cores da paleta, em `#RRGGBB`, que já estão em uso. */
  taken?: readonly string[]
  /** O texto do campo, que pode ainda não ser uma cor: `toHex` o converte. */
  value: string
  onChange: (value: string) => void
  /** Deixa sem cor. Sem ela, só dá para trocar. */
  onRemove?: () => void
  error?: string
  /** Cor que serve no lugar da escolhida; aparece com o erro. */
  suggestion?: string
  /** Como cada cor da paleta aparece: num colete ou num círculo. */
  swatch?: "vest" | "dot"
  /** Bloqueia a escolha, como durante o salvamento, sem tirar o foco do código. */
  disabled?: boolean
}

/** Cor da paleta, com o nome escrito, ou qualquer outra pelo código ou pelo seletor do aparelho. */
function ColorPicker({
  label,
  palette,
  taken = [],
  value,
  onChange,
  onRemove,
  error,
  suggestion,
  swatch = "vest",
  disabled = false,
}: ColorPickerProps) {
  const id = React.useId()
  const codeRef = React.useRef<HTMLInputElement>(null)
  const pickerRef = React.useRef<HTMLInputElement>(null)
  const hex = toHex(value)
  const isColor = HEX.test(hex)

  function takeSuggestion(color: string) {
    onChange(color)
    // O botão some com o erro, e o foco iria junto.
    codeRef.current?.focus()
  }

  function remove() {
    onRemove?.()
    // O botão some com a cor. No campo do código, o foco abriria o teclado do celular.
    pickerRef.current?.focus()
  }

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-disabled={disabled || undefined}
      data-slot="color-picker"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-2">
        <FieldTitle id={`${id}-label`}>{label}</FieldTitle>
        <div className={cn("grid grid-cols-2 gap-2", disabled && "opacity-45")}>
          {palette.map((color) => (
            <ColorOption
              key={color.hex}
              color={color}
              swatch={swatch}
              isChosen={color.hex === hex}
              takenNote={taken.includes(color.hex) ? "Na lista" : undefined}
              disabled={disabled}
              onChoose={() => onChange(color.hex)}
            />
          ))}
        </div>
      </div>
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={id}>Cor personalizada</FieldLabel>
        <div className={cn("flex gap-2", disabled && "opacity-45")}>
          <span
            style={isColor ? { backgroundColor: hex } : undefined}
            className="relative flex size-13 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2 text-ink ring-1 ring-muted-foreground/70 ring-inset has-focus-visible:ring-3 has-focus-visible:ring-ring"
          >
            {isColor ? null : <Icon path={iconPath("identity")} className="size-5" />}
            <input
              ref={pickerRef}
              type="color"
              aria-label="Escolher no seletor de cores"
              value={isColor ? hex.toLowerCase() : "#8e8a99"}
              disabled={disabled}
              onChange={(event) => onChange(event.target.value.toUpperCase())}
              className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
            />
          </span>
          <Input
            ref={codeRef}
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            readOnly={disabled}
            placeholder="#2E9E4F"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="font-num text-lg font-semibold"
          />
        </div>
        {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
        {error && suggestion ? (
          <div className="flex items-center gap-3">
            <Dot hex={suggestion} className="size-9" />
            <span className="font-num text-lg font-semibold text-foreground">{suggestion}</span>
            <Button variant="secondary" size="sm" disabled={disabled} onClick={() => takeSuggestion(suggestion)}>
              Usar esta
            </Button>
          </div>
        ) : null}
        {onRemove && value.trim() ? (
          <div className="flex">
            <Button variant="ghost" size="sm" disabled={disabled} onClick={remove}>
              Tirar cor
            </Button>
          </div>
        ) : null}
      </Field>
    </div>
  )
}

type ColorOptionProps = {
  color: NamedColor
  swatch: "vest" | "dot"
  isChosen: boolean
  /** Por que a cor não se escolhe, escrito junto do nome. */
  takenNote?: string
  disabled?: boolean
  onChoose: () => void
}

/** Uma cor com o nome escrito, para um grid de duas colunas. */
function ColorOption({ color, swatch, isChosen, takenNote, disabled = false, onChoose }: ColorOptionProps) {
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      disabled={takenNote !== undefined || disabled}
      onClick={onChoose}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-lg bg-surface-2 px-3 text-left text-sm font-semibold text-foreground transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:text-muted-foreground",
        isChosen ? "bg-tint-10 inset-ring-2 inset-ring-ink" : "enabled:hover:bg-tint-10"
      )}
    >
      {swatch === "dot" ? <Dot hex={color.hex} className="size-5" /> : <Vest hex={color.hex} size="lg" />}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 py-1.5">
        <span className="min-w-0 grow wrap-anywhere">{color.name}</span>
        {takenNote ? <> <span className="min-w-0 text-xs font-medium wrap-anywhere">{takenNote}</span></> : null}
      </span>
      {isChosen && !takenNote ? <Icon path={iconPath("check")} className="size-[18px] text-ink" /> : null}
    </button>
  )
}

function Dot({ hex, className }: { hex: string; className: string }) {
  return <span aria-hidden="true" style={{ backgroundColor: hex }} className={cn("shrink-0 rounded-full", className)} />
}

const HEX = /^#[0-9A-F]{6}$/

/** `#RRGGBB` when the text is a color, with or without the `#`; otherwise the text as it is. */
function toHex(text: string): string {
  const hex = `#${text.trim().replace(/^#/, "").toUpperCase()}`
  return HEX.test(hex) ? hex : text
}

export { ColorOption, ColorPicker, toHex }
export type { ColorPickerProps, NamedColor }
