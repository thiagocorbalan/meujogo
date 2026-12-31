import type { Match, MatchTeam } from "@meujogo/shared"

/** Nobody of the group: names that cannot be taken for a real player. The goalkeeper first. */
const SIDES = {
  a: { colorName: "Amarelo", colorHex: "#F2C200", names: ["Muralha Teste", "Fulano", "Beltrano", "Sicrano", "Zé Ninguém"] },
  b: { colorName: "Vermelho", colorHex: "#D93636", names: ["Paredão Teste", "Tião Treino", "Juca Ensaio", "Nando Exemplo", "Beto Rascunho"] },
} as const

export function simulationTeams(newId: () => string): Match["teams"] {
  const teamOf = ({ colorName, colorHex, names }: (typeof SIDES)["a" | "b"]): MatchTeam => ({
    id: newId(),
    name: `Time ${colorName}`,
    colorName,
    colorHex,
    players: names.map((name, index) => {
      const role = index === 0 ? "goalkeeper" : "outfield"
      return { id: newId(), name, nickname: null, avatarUrl: null, position: role, type: "regular", elo: 1200, isMe: false, role }
    }),
  })
  return { a: teamOf(SIDES.a), b: teamOf(SIDES.b) }
}
