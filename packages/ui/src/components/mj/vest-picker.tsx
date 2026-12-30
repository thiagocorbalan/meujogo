import * as React from "react"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { ColorOption, type NamedColor } from "@meujogo/ui/components/mj/color-picker"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { NewVestSheet } from "@meujogo/ui/components/mj/new-vest-sheet"
import type { VestItem } from "@meujogo/ui/components/mj/vest-set-editor"
import { Button } from "@meujogo/ui/components/ui/button"

type VestPickerProps = {
  /** De quem é a cor, como "Cor do Time Amarelo"; é só o nome acessível. */
  label: string
  /** O jogo de coletes da quadra. */
  vests: readonly VestItem[]
  /** A cor do time agora, que pode não ser da quadra. */
  value: NamedColor
  /** Os outros times: a cor e o nome da cor deles não se repetem. */
  otherTeams: readonly { name: string; vest: NamedColor }[]
  onChoose: (color: NamedColor) => void
  /** O caminho para uma cor nova: diz se ela vai para a quadra ou só para o jogo. */
  addLabel: string
  /** Apoio do caminho para a cor nova. */
  addHint?: string
  /** Sugestões para a cor nova; as que já estão na quadra ou num time não aparecem. */
  palette: readonly NamedColor[]
  /** Confere o nome e o código da cor nova; a cor de outro time já é recusada aqui. */
  validate: (color: NamedColor) => { name?: string; hex?: string }
  /** Dois nomes de cor são o mesmo quando isto devolve o mesmo texto. */
  comparableName: (name: string) => string
  onAdd: (color: NamedColor) => void
}

const SECTIONS = [
  { isDefault: true, title: "Padrão" },
  { isDefault: false, title: "Extras" },
] as const

/** A cor de um time, entre as da quadra ou uma nova. */
function VestPicker({
  label,
  vests,
  value,
  otherTeams,
  onChoose,
  addLabel,
  addHint,
  palette,
  validate,
  comparableName,
  onAdd,
}: VestPickerProps) {
  const id = React.useId()
  const [isAdding, setIsAdding] = React.useState(false)
  const isFromVenue = vests.some(({ hex }) => hex === value.hex)
  const seen = new Set([...vests, value, ...otherTeams.map(({ vest }) => vest)].map(({ hex }) => hex))

  const isSameName = (one: string, other: string) => comparableName(one) === comparableName(other)

  function findErrors(color: NamedColor) {
    const { name, hex } = validate(color)
    const sameHex = otherTeams.find(({ vest }) => vest.hex === color.hex)
    const sameName = otherTeams.find(({ vest }) => isSameName(vest.name, color.name))
    return {
      hex: hex ?? (sameHex && takenMessage(sameHex.name)),
      name: name ?? (sameName && sameName !== sameHex ? takenMessage(sameName.name) : undefined),
    }
  }

  const optionOf = ({ name, hex }: NamedColor) => (
    <ColorOption
      key={`${hex} ${name}`}
      color={{ name, hex }}
      swatch="vest"
      isChosen={hex === value.hex}
      takenNote={otherTeams.find(({ vest }) => vest.hex === hex || isSameName(vest.name, name))?.name}
      onChoose={() => onChoose({ name, hex })}
    />
  )

  return (
    <div role="group" aria-label={label} data-slot="vest-picker" className="flex flex-col gap-6">
      {SECTIONS.map(({ isDefault, title }) => {
        const colors = vests.filter((vest) => vest.isDefault === isDefault)
        if (colors.length === 0) return null
        const titleId = `${id}-${String(isDefault)}`
        return (
          <div key={title} role="group" aria-labelledby={titleId} className="flex flex-col gap-2">
            <SectionTitle id={titleId} title={title} level="h3" />
            <div className="grid grid-cols-2 gap-2">{colors.map(optionOf)}</div>
          </div>
        )
      })}
      <div className="flex flex-col gap-2">
        {isFromVenue ? null : <div className="grid grid-cols-2 gap-2">{optionOf(value)}</div>}
        <Button
          variant="ghost"
          aria-describedby={addHint ? `${id}-hint` : undefined}
          onClick={() => setIsAdding(true)}
          className="w-full"
        >
          <Icon path={iconPath("add")} />
          {addLabel}
        </Button>
        {addHint ? (
          <p id={`${id}-hint`} className="text-center text-sm text-muted-foreground">
            {addHint}
          </p>
        ) : null}
      </div>
      <NewVestSheet
        title={addLabel}
        description={addHint}
        submitLabel={addLabel}
        open={isAdding}
        onOpenChange={setIsAdding}
        palette={palette.filter(({ hex }) => !seen.has(hex))}
        findErrors={findErrors}
        onAdd={(color) => {
          setIsAdding(false)
          onAdd(color)
        }}
      />
    </div>
  )
}

export function takenMessage(teamName: string): string {
  return `Essa cor já é do ${teamName}.`
}

export { VestPicker }
export type { VestPickerProps }
