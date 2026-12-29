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
  /** Nome acessível do conjunto. */
  label: string
  /** O jogador, quando a tela mostra vários; entra no nome acessível de cada atributo. */
  subject?: string
  value: Partial<AttributeValues>
  onChange: (value: Partial<AttributeValues>) => void
  /**
   * O toque no nível já marcado, que sem isto não faz nada: `clear` o desmarca, para quem pode ficar
   * sem avaliação; `confirm` avisa com os mesmos valores.
   */
  whenChosenAgain?: "clear" | "confirm"
  disabled?: boolean
  className?: string
}

/** Os três atributos de jogo, cada um com três níveis. */
function AttributeRating({
  label,
  subject,
  value,
  onChange,
  whenChosenAgain,
  disabled,
  className,
}: AttributeRatingProps) {
  const change = (attributes: Partial<AttributeValues>) => onChange({ ...value, ...attributes })
  const chooseAgain = (attribute: keyof AttributeValues) => {
    if (whenChosenAgain === "clear") return () => onChange({ ...value, [attribute]: undefined })
    return whenChosenAgain === "confirm" ? () => onChange(value) : undefined
  }

  return (
    <div role="group" aria-label={label} data-slot="attribute-rating" className={cn("flex flex-col gap-4", className)}>
      <ChoiceField
        label="Habilidade"
        subject={subject}
        options={SKILLS}
        value={value.skill}
        onChange={(skill) => change({ skill })}
        onChooseAgain={chooseAgain("skill")}
        disabled={disabled}
      />
      <ChoiceField
        label="Posição em campo"
        subject={subject}
        options={FIELD_POSITIONS}
        value={value.fieldPosition}
        onChange={(fieldPosition) => change({ fieldPosition })}
        onChooseAgain={chooseAgain("fieldPosition")}
        disabled={disabled}
      />
      <ChoiceField
        label="Velocidade"
        subject={subject}
        options={PACES}
        value={value.pace}
        onChange={(pace) => change({ pace })}
        onChooseAgain={chooseAgain("pace")}
        disabled={disabled}
      />
    </div>
  )
}

export { AttributeRating }
export type { AttributeRatingProps, AttributeValues }
