import seasonPlate from "@meujogo/brand/emblemas/placa-temporada-480.webp?url"
import { Icon } from "@meujogo/ui/components/icon"
import { Ordinal, PlateText, TitlePlate, type TitlePlateProps } from "@meujogo/ui/components/mj/title-plate"
import { iconPath } from "@meujogo/ui/icons"

const EMBLEMS = {
  season_champion: { name: "Campeão da temporada", plate: seasonPlate, icon: "trophy", label: "Campeão", unit: "da temporada" },
} as const

type EmblemProps = Omit<TitlePlateProps, "plate" | "label" | "children" | "title"> & {
  title: keyof typeof EMBLEMS
  /** The position. */
  value: number
  /** Empty next to a text that says the same. */
  label?: string
}

/** A title without a face, for next to the name of who won it. At least 64 px tall. */
function Emblem({ title, value, label, ...props }: EmblemProps) {
  const { name, plate, icon, label: word, unit } = EMBLEMS[title]
  return (
    <TitlePlate data-slot="emblem" plate={plate} label={label ?? name} {...props}>
      <Icon path={iconPath(icon)} className="absolute top-[20%] left-1/2 size-[calc(40*var(--u))] -translate-1/2" />
      <PlateText anchor="middle" className="top-[47%] w-[78%]" textClassName="text-[length:calc(140*var(--u))] font-bold">
        <Ordinal value={value} />
      </PlateText>
      <PlateText
        className="top-[74%] w-[88%]"
        textClassName="pl-[0.04em] text-[length:calc(34*var(--u))] font-bold tracking-[0.04em] uppercase"
      >
        {word}
      </PlateText>
      <PlateText
        className="top-[81.5%] w-[88%]"
        textClassName="pl-[0.22em] text-[length:calc(13.5*var(--u))] font-semibold tracking-[0.22em] uppercase"
      >
        {unit}
      </PlateText>
    </TitlePlate>
  )
}

export { Emblem }
export type { EmblemProps }
