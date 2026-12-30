import { cn } from "@meujogo/ui/lib/utils"
import { ToggleGroup, ToggleGroupItem } from "@meujogo/ui/components/ui/toggle-group"

type FilterOption<Value extends string> = {
  value: Value
  label: string
  count?: number
}

type FilterPillsProps<Value extends string> = {
  /** Nome acessível do grupo. */
  label: string
  options: readonly FilterOption<Value>[]
  value: Value
  onChange: (value: Value) => void
  /** Sem efeito por enquanto; as pílulas seguem alcançáveis pelo teclado. */
  disabled?: boolean
  className?: string
}

/** Pílulas de filtro com contagem; sempre uma escolhida, e a fila rola de lado quando não cabe. */
function FilterPills<Value extends string>({ label, options, value, onChange, disabled = false, className }: FilterPillsProps<Value>) {
  return (
    // The padding keeps the focus ring from being cut by the scroll container.
    <div data-slot="filter-pills" className={cn("-m-1 overflow-x-auto p-1 [scrollbar-width:none]", className)}>
      <ToggleGroup
        aria-label={label}
        value={[value]}
        onValueChange={(values: string[]) => {
          const chosen = options.find((option) => option.value === values[0])
          if (chosen && !disabled) onChange(chosen.value)
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            aria-disabled={disabled || undefined}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-45"
          >
            {option.count === undefined ? (
              option.label
            ) : (
              <>
                {option.label} <span className="font-num text-base leading-none font-bold">{option.count}</span>
              </>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

export { FilterPills }
export type { FilterPillsProps, FilterOption }
