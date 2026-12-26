import { cn } from "@meujogo/ui/lib/utils"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"

type AttributeValues = {
  skill: "low" | "medium" | "high"
  fieldPosition: "defense" | "midfield" | "attack"
  pace: "slow" | "medium" | "fast"
}

const SKILLS = [
  { value: "low", label: "Básica" },
  { value: "medium", label: "Média" },
  { value: "high", label: "Alta" },
] as const

const FIELD_POSITIONS = [
  { value: "defense", label: "Recuado" },
  { value: "midfield", label: "Meio" },
  { value: "attack", label: "Avançado" },
] as const

const PACES = [
  { value: "slow", label: "Lento" },
  { value: "medium", label: "Normal" },
  { value: "fast", label: "Rápido" },
] as const

type AttributeRatingProps = {
  /** Nome acessível do conjunto; numa lista, leva o nome do jogador. */
  label: string
  value: Partial<AttributeValues>
  onChange: (value: Partial<AttributeValues>) => void
  /** Deixa desmarcar um nível, para quem ainda pode ficar sem avaliação. */
  optional?: boolean
  disabled?: boolean
  className?: string
}

/** Os três atributos de jogo, cada um com três níveis. */
function AttributeRating({ label, value, onChange, optional, disabled, className }: AttributeRatingProps) {
  const change = (attributes: Partial<AttributeValues>) => onChange({ ...value, ...attributes })
  const clear = (attribute: keyof AttributeValues) =>
    optional ? () => onChange({ ...value, [attribute]: undefined }) : undefined

  return (
    <div role="group" aria-label={label} data-slot="attribute-rating" className={cn("flex flex-col gap-4", className)}>
      <ChoiceField
        label="Habilidade"
        options={SKILLS}
        value={value.skill}
        onChange={(skill) => change({ skill })}
        onClear={clear("skill")}
        disabled={disabled}
      />
      <ChoiceField
        label="Posição em campo"
        options={FIELD_POSITIONS}
        value={value.fieldPosition}
        onChange={(fieldPosition) => change({ fieldPosition })}
        onClear={clear("fieldPosition")}
        disabled={disabled}
      />
      <ChoiceField
        label="Velocidade"
        options={PACES}
        value={value.pace}
        onChange={(pace) => change({ pace })}
        onClear={clear("pace")}
        disabled={disabled}
      />
    </div>
  )
}

export { AttributeRating }
export type { AttributeRatingProps, AttributeValues }
