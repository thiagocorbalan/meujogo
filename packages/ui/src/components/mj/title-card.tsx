import * as React from "react"
import cyanPlate from "@meujogo/brand/emblemas/placa-ciano-480.webp?url"
import goldPlate from "@meujogo/brand/emblemas/placa-ouro-480.webp?url"
import pinkPlate from "@meujogo/brand/emblemas/placa-rosa-480.webp?url"
import { Icon } from "@meujogo/ui/components/icon"
import { Ordinal, PlateText, TitlePlate, type TitlePlateProps } from "@meujogo/ui/components/mj/title-plate"
import { Avatar, AvatarFallback, AvatarImage } from "@meujogo/ui/components/ui/avatar"
import { iconPath } from "@meujogo/ui/icons"
import { signed } from "@meujogo/ui/lib/signed"

type TitleDefinition = {
  name: string
  plate: string
  icon: string
  /** The line under the name of the player. */
  line: (value: number) => string
  number: (value: number) => React.ReactNode
  /** The number with its unit, to be read out. */
  spoken: (value: number) => string
}

/** A title whose number counts something. */
function counting(short: string, one: string, many: string): Pick<TitleDefinition, "line" | "number" | "spoken"> {
  const unitOf = (value: number) => (value === 1 ? one : many)
  return {
    line: (value) => `${short} · ${unitOf(value)}`,
    number: (value) => value,
    spoken: (value) => `${value} ${unitOf(value)}`,
  }
}

/** One line for each title that a player can win in a night. */
const TITLES = {
  night_champion: {
    name: "Campeão da noite",
    plate: goldPlate,
    icon: "champion",
    line: () => "Campeão da noite",
    number: (value) => <Ordinal value={value} />,
    spoken: (value) => `${value}º lugar`,
  },
  top_scorer: { name: "Artilheiro da noite", plate: pinkPlate, icon: "goal", ...counting("Artilheiro", "gol", "gols") },
  top_assister: { name: "Garçom da noite", plate: cyanPlate, icon: "assist", ...counting("Garçom", "assistência", "assistências") },
  best_goalkeeper: { name: "Paredão da noite", plate: cyanPlate, icon: "goalkeeper", ...counting("Paredão", "gol sofrido", "gols sofridos") },
  unbeaten: {
    name: "Invicto",
    plate: pinkPlate,
    icon: "unbeaten",
    line: () => "Invicto · noites",
    number: (value) => value,
    spoken: (value) => `${value} noites seguidas sem perder`,
  },
  rising_elo: { name: "ELO em alta", plate: cyanPlate, icon: "elo", line: () => "Em alta · de ELO", number: signed, spoken: (value) => `${signed(value)} de ELO` },
} satisfies Record<string, TitleDefinition>

type TitleCardProps = Omit<TitlePlateProps, "plate" | "label" | "children" | "title"> & {
  title: keyof typeof TITLES
  value: number
  /** Of the player. */
  name: string
  initials: string
  photo?: string
}

/** A title of the night with who won it: the number, the face in a round frame and the name. From 160 to 240 px wide. */
function TitleCard({ title, value, name, initials, photo, ...props }: TitleCardProps) {
  const { name: titleName, plate, icon, line, number, spoken }: TitleDefinition = TITLES[title]
  return (
    <TitlePlate data-slot="title-card" plate={plate} label={`${titleName}: ${name}, ${spoken(value)}`} {...props}>
      <PlateText anchor="middle" className="top-[21%] w-[60%]" textClassName="text-[length:calc(76*var(--u))] font-bold">
        {number(value)}
      </PlateText>
      <div className="absolute top-[49%] left-1/2 size-[calc(96*var(--u))] -translate-1/2">
        <Avatar className="size-full border-[length:calc(4.5*var(--u))] border-purple bg-purple shadow-[0_calc(2.5*var(--u))_calc(6*var(--u))_rgb(46_11_87/0.35)] after:absolute after:inset-0 after:rounded-full after:border-[length:calc(1*var(--u))] after:border-white/75">
          {photo ? <AvatarImage src={photo} alt="" /> : null}
          <AvatarFallback className="text-[length:calc(30*var(--u))]">
            {initials || <Icon path={iconPath("account")} className="size-3/5" />}
          </AvatarFallback>
        </Avatar>
        <span className="absolute top-[86%] left-[86%] flex size-[calc(29.5*var(--u))] -translate-1/2 items-center justify-center rounded-full border-[length:calc(1.5*var(--u))] border-white/85 bg-purple text-white">
          <Icon path={iconPath(icon)} className="size-[calc(15.4*var(--u))]" />
        </span>
      </div>
      <PlateText
        className="top-[76%] w-[88%]"
        textClassName="pl-[0.04em] text-[length:calc(30*var(--u))] font-bold tracking-[0.04em] uppercase"
      >
        {name}
      </PlateText>
      <PlateText
        className="top-[81.5%] w-[88%]"
        textClassName="pl-[0.2em] text-[length:calc(12.5*var(--u))] font-semibold tracking-[0.2em] uppercase"
      >
        {line(value)}
      </PlateText>
    </TitlePlate>
  )
}

export { TitleCard }
export type { TitleCardProps }
