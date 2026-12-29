import type { GroupSettings, Venue } from "@meujogo/shared"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { cn } from "@meujogo/ui/lib/utils"
import { courtName } from "../courts/court-names"
import type { NumberSetting } from "./settings-draft"
import {
  DRAW_MODES,
  GOALKEEPER_MODES,
  LEFTOVER_POLICIES,
  NUMBER_LABELS,
  optionLabel,
  ROTATION_MODES,
} from "./settings-labels"

interface Row {
  label: string
  value: string
  isNumber?: boolean
}

type SettingsDetailsProps = { settings: GroupSettings; courts: readonly Venue[] }

/** The settings for who does not manage the group. */
export function SettingsDetails({ settings, courts }: SettingsDetailsProps) {
  const defaultCourt = courts.find(({ id }) => id === settings.defaultVenueId)
  const numberRow = (field: NumberSetting, label = NUMBER_LABELS[field].label): Row => ({
    label,
    value: `${String(settings[field])}${NUMBER_LABELS[field].unit}`,
    isNumber: true,
  })
  const sections: { title: string; rows: Row[] }[] = [
    {
      title: "Partida",
      rows: [
        numberRow("fieldPlayersPerTeam"),
        numberRow("maxTeams"),
        numberRow("sessionDurationMin"),
        numberRow("matchDurationMin"),
        settings.changeoverEnabled
          ? numberRow("changeoverMin", "Tempo de troca")
          : { label: "Tempo de troca", value: onOrOff(false) },
      ],
    },
    {
      title: "Goleiros",
      rows: [{ label: "Como funciona o gol", value: optionLabel(GOALKEEPER_MODES, settings.goalkeeperMode) }],
    },
    {
      title: "Rotação",
      rows: [{ label: "Quem fica depois da 2ª partida", value: optionLabel(ROTATION_MODES, settings.rotationMode) }],
    },
    {
      title: "Sobras",
      rows: [{ label: "Quem sobra", value: optionLabel(LEFTOVER_POLICIES, settings.leftoverPolicy) }],
    },
    {
      title: "Sorteio",
      rows: [
        { label: "Modo padrão", value: optionLabel(DRAW_MODES, settings.drawMode) },
        { label: "Marcar assistência", value: onOrOff(settings.assistsEnabled) },
      ],
    },
    {
      title: "ELO",
      rows: [numberRow("eloKFactor"), { label: "ELO inicial", value: String(settings.initialElo), isNumber: true }],
    },
    { title: "Quadra", rows: [{ label: "Quadra padrão", value: defaultCourt ? courtName(defaultCourt) : "Nenhuma" }] },
    { title: "Entrada", rows: [{ label: "Aprovar quem entra", value: onOrOff(settings.requiresApproval) }] },
  ]

  return sections.map(({ title, rows }) => (
    <section key={title} className="flex flex-col gap-2">
      <SectionTitle title={title} />
      <dl className="rounded-xl bg-surface">
        {rows.map(({ label, value, isNumber }) => (
          <div
            key={label}
            className="ml-4 flex min-h-row items-center justify-between gap-4 border-b border-line py-2 pr-4 last:border-b-0"
          >
            <dt className="min-w-0 text-[15px] leading-snug font-medium text-fg-2">{label}</dt>
            <dd
              className={cn(
                "max-w-1/2 min-w-0 text-right leading-snug wrap-anywhere text-foreground",
                isNumber ? "font-num text-base font-semibold tabular-nums" : "text-[15px] font-bold"
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  ))
}

function onOrOff(isOn: boolean): string {
  return isOn ? "Ligado" : "Desligado"
}
