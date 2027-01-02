import type { DayPenalties, DayScorer } from "@meujogo/shared"

/** "4 jogos · 2 vitórias" */
export function matchesText({ matches, wins }: Pick<DayScorer, "matches" | "wins">): string {
  return joined(counted(matches, "jogo"), counted(wins, "vitória"))
}

export function scorerText({ penaltyGoals, ...numbers }: Pick<DayScorer, "matches" | "wins" | "penaltyGoals">): string {
  return joined(matchesText(numbers), penaltyGoals > 0 && `${String(penaltyGoals)} de pênalti`)
}

/** Who only took them has nothing about the ones that were saved, and the other way around. */
export function penaltiesText({ taken, scored, saved }: Omit<DayPenalties, "player">): string {
  return joined(
    taken > 0 && counted(taken, "cobrado"),
    taken > 0 && counted(scored, "convertido"),
    saved > 0 && counted(saved, "defendido")
  )
}

/** "1 gol", "3 gols" */
export function counted(count: number, unit: string): string {
  return `${String(count)} ${pluralOf(count, unit)}`
}

export function pluralOf(count: number, unit: string): string {
  return count === 1 ? unit : `${unit}s`
}

function joined(...parts: (string | false)[]): string {
  return parts.filter(Boolean).join(" · ")
}
