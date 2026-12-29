import {
  drawTeams,
  goalsPerMatchOf,
  imbalanceCost,
  type DrawFieldPosition,
  type DrawPace,
  type DrawPlayer,
  type DrawSkill,
} from "../src/index.ts"

declare const process: { argv: string[]; exitCode?: number }
declare const console: { log(text: string): void; error(text: string): void }

const TEAM_COUNT = 3
const PLAYERS_PER_TEAM = 4

const SKILL_LABELS = { low: "Básica", medium: "Média", high: "Alta" }
const POSITION_LABELS = {
  defense: "Recuado",
  midfield: "Meio",
  attack: "Avançado",
}
const PACE_LABELS = { slow: "Lento", medium: "Normal", fast: "Rápido" }

type Row = [
  name: string,
  elo: number,
  skill: DrawSkill,
  fieldPosition: DrawFieldPosition,
  pace: DrawPace,
  goals: number,
  matches: number,
]

const rows: Row[] = [
  ["Abelardo", 1390, "high", "midfield", "medium", 18, 30],
  ["Benvindo", 1365, "high", "attack", "fast", 25, 28],
  ["Clodoaldo", 1330, "high", "attack", "medium", 48, 32],
  ["Dorival", 1290, "medium", "defense", "medium", 3, 31],
  ["Evaristo", 1270, "medium", "midfield", "fast", 10, 26],
  ["Firmino", 1245, "high", "defense", "slow", 2, 29],
  ["Gumercindo", 1220, "medium", "attack", "fast", 16, 24],
  ["Hermenegildo", 1200, "medium", "midfield", "medium", 0, 0],
  ["Isidoro", 1185, "medium", "defense", "medium", 4, 27],
  ["Juvenal", 1170, "low", "midfield", "fast", 6, 22],
  ["Lindomar", 1150, "medium", "attack", "slow", 14, 25],
  ["Militão", 1130, "low", "defense", "slow", 1, 30],
  ["Nivaldo", 1115, "low", "midfield", "medium", 5, 21],
  ["Olegário", 1090, "medium", "defense", "fast", 1, 3],
  ["Percival", 1060, "low", "attack", "slow", 7, 23],
]

const averages = goalsPerMatchOf(
  rows.map(([id, , , , , goals, matches]) => ({ id, goals, matches }))
)
const players: DrawPlayer[] = rows.map(
  ([id, elo, skill, fieldPosition, pace]) => ({
    id,
    elo,
    skill,
    fieldPosition,
    pace,
    goalsPerMatch: averages.get(id) ?? 0,
  })
)

const [firstSeed = 1, secondSeed] = process.argv.slice(2, 4).map(Number)
if (![firstSeed, secondSeed ?? 0].every(Number.isSafeInteger)) {
  console.error("Cada semente precisa ser um número inteiro. Exemplo: 7 8")
  process.exitCode = 1
} else {
  const previousTeams = showDraw("Sorteio equilibrado", firstSeed)
  if (secondSeed !== undefined) {
    console.log("")
    showDraw("Ressorteio equilibrado", secondSeed, previousTeams)
  }
}

/** Returns the ids of each team drawn. */
function showDraw(
  title: string,
  seed: number,
  previousTeams?: string[][]
): string[][] {
  const { teams, queue, repeated } = drawTeams({
    mode: "balanced",
    players,
    teamCount: TEAM_COUNT,
    playersPerTeam: PLAYERS_PER_TEAM,
    seed,
    previousTeams,
  })

  console.log(`${title}, semente ${String(seed)}`)
  if (repeated) {
    console.log("Não há outra divisão possível: os times se repetiram.")
  }
  teams.forEach(({ players: team, summary }, index) => {
    const { defense, midfield, attack } = summary.positions
    console.log(`\nTime ${String(index + 1)}`)
    for (const player of team) console.log(`  ${describe(player)}`)
    console.log(`  Média de ELO: ${decimal(summary.averageElo, 1)}`)
    console.log(`  Gols por partida: ${decimal(summary.goalsPerMatch, 2)}`)
    console.log(
      `  Posições: ${String(defense)} recuado(s), ${String(midfield)} meio(s), ${String(attack)} avançado(s)`
    )
    console.log(
      `  Habilidade: ${String(summary.skill)} · Velocidade: ${String(summary.pace)}`
    )
  })

  console.log("\nFila")
  for (const player of queue) console.log(`  ${describe(player)}`)

  const cost = imbalanceCost(teams.map((team) => team.players))
  console.log(`\nCusto de desequilíbrio: ${decimal(cost, 2)}`)
  return teams.map((team) => team.players.map(({ id }) => id))
}

function describe(player: DrawPlayer): string {
  return [
    player.id.padEnd(13),
    String(player.elo),
    SKILL_LABELS[player.skill].padEnd(6),
    POSITION_LABELS[player.fieldPosition].padEnd(8),
    PACE_LABELS[player.pace].padEnd(6),
    `${decimal(player.goalsPerMatch, 2)} gol/partida`,
  ].join("  ")
}

function decimal(value: number, digits: number): string {
  return value.toFixed(digits).replace(".", ",")
}
