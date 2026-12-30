import { GROUP_SETTINGS_RANGES, type GroupSettings } from "@meujogo/shared"
import type { NumberSetting } from "./settings-draft"

interface Option<Value extends string> {
  value: Value
  label: string
  description: string
}

type Options<Setting extends keyof GroupSettings> = readonly Option<Extract<GroupSettings[Setting], string>>[]

export const GOALKEEPER_MODES: Options<"goalkeeperMode"> = [
  {
    value: "fixed",
    label: "Fixo por lado",
    description: "Os goleiros ficam no gol a noite toda, cada um num lado.",
  },
  { value: "per_team", label: "Um por time", description: "Cada time tem o seu goleiro e ele roda com o time." },
  { value: "none", label: "Sem goleiro fixo", description: "Todo mundo joga na linha e entra no sorteio." },
]

export const ROTATION_MODES: Options<"rotationMode"> = [
  { value: "two_in_a_row", label: "2 seguidas", description: "Cada time joga duas partidas seguidas e sai." },
  {
    value: "winner_stays",
    label: "Vencedor fica",
    description: "Quem perde sai. Quem ganha fica, até duas partidas seguidas.",
  },
]

export const LEFTOVER_POLICIES: Options<"leftoverPolicy"> = [
  {
    value: "rotate_loser",
    label: "Rodízio no perdedor",
    description: "Quem está na fila entra no time que perdeu. Vale só com 2 times.",
  },
  {
    value: "substitution_only",
    label: "Só substituição",
    description: "A fila só entra quando alguém sai ou se machuca.",
  },
  {
    value: "distribute",
    label: "Distribuir",
    description: "Sem fila: as sobras completam os times. Ainda não funciona; por enquanto, só guardamos a escolha.",
  },
]

export const DRAW_MODES: Options<"drawMode"> = [
  { value: "balanced", label: "Equilibrado", description: "Os times saem com força parecida." },
  { value: "random", label: "Aleatório", description: "Os times saem na sorte, sem olhar a força." },
]

/** The settings that are not a number, to read. */
export const SETTING_LABELS = {
  changeover: "Tempo de troca",
  goalkeeperMode: "Como funciona o gol",
  rotationMode: "Quem fica depois da 2ª partida",
  leftoverPolicy: "Quem sobra",
  assistsEnabled: "Marcar assistência",
} as const

interface NumberLabel {
  label: string
  description: string
  unit: string
}

export const NUMBER_LABELS: Record<NumberSetting, NumberLabel> = {
  fieldPlayersPerTeam: numberLabel("fieldPlayersPerTeam", "Jogadores de linha por time"),
  maxTeams: numberLabel("maxTeams", "Máximo de times"),
  sessionDurationMin: numberLabel("sessionDurationMin", "Duração do jogo", { unit: " min", help: "A noite toda." }),
  matchDurationMin: numberLabel("matchDurationMin", "Duração da partida", { unit: " min" }),
  changeoverMin: numberLabel("changeoverMin", "Minutos de troca", { unit: " min", help: "Entre uma partida e outra." }),
  eloKFactor: numberLabel("eloKFactor", "Fator K", { help: "Peso de cada partida no ELO." }),
}

export function optionLabel<Value extends string>(options: readonly Option<Value>[], value: Value): string {
  return options.find((option) => option.value === value)?.label ?? value
}

export function onOrOff(isOn: boolean): string {
  return isOn ? "Ligado" : "Desligado"
}

function numberLabel(field: NumberSetting, label: string, { unit = "", help = "" } = {}): NumberLabel {
  const { min, max } = GROUP_SETTINGS_RANGES[field]
  return { label, unit, description: `${help} De ${String(min)} a ${String(max)}${unit}.`.trim() }
}
