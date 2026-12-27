import * as React from "react"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Icon } from "@meujogo/ui/components/icon"
import { cn } from "@meujogo/ui/lib/utils"

type OptionCardGroupProps<Value extends string> = {
  /** Sem valor, nenhuma opção começa marcada. */
  value: Value | undefined
  onChange: (value: Value) => void
  disabled?: boolean
  children: React.ReactNode
  className?: string
} & ({ "aria-label": string } | { "aria-labelledby": string })

/** Uma escolha entre opções que precisam de explicação. Para as curtas, `ChoiceField`. */
function OptionCardGroup<Value extends string>({
  value,
  onChange,
  className,
  ...props
}: OptionCardGroupProps<Value>) {
  return (
    <RadioGroup
      data-slot="option-card-group"
      value={value ?? null}
      onValueChange={(chosen) => {
        if (chosen !== null) onChange(chosen)
      }}
      className={cn("flex flex-col gap-3", className)}
      {...props}
    />
  )
}

type OptionCardProps = {
  value: string
  /** Caminho MDI, de `iconPath()`. */
  icon: string
  title: string
  description?: string
}

/** Opção grande com ícone, título e descrição, dentro de um `OptionCardGroup`. */
function OptionCard({ value, icon, title, description }: OptionCardProps) {
  const id = React.useId()
  return (
    <Radio.Root
      data-slot="option-card"
      value={value}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      className="group/option flex w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-line bg-surface p-3.5 text-left transition-colors duration-150 outline-none hover:border-ink/40 focus-visible:ring-3 focus-visible:ring-ring data-checked:border-ink data-disabled:cursor-not-allowed data-disabled:opacity-45"
    >
      <Icon path={icon} className="size-6 shrink-0 text-ink" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-title`} className="text-[15px] leading-snug font-bold text-foreground">
          {title}
        </span>
        {description ? (
          <span id={`${id}-description`} className="text-sm leading-snug font-medium text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className="flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground group-data-checked/option:border-ink"
      >
        <Radio.Indicator className="size-2.5 rounded-full bg-ink" />
      </span>
    </Radio.Root>
  )
}

export { OptionCard, OptionCardGroup }
export type { OptionCardGroupProps, OptionCardProps }
