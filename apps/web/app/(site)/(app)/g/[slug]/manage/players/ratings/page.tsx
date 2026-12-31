import type { Metadata } from "next"
import { PlayersRatingsScreen } from "../../../../../../../../features/players/players-ratings-screen"

export const metadata: Metadata = { title: "Atributos de jogo" }

export default function Page() {
  return <PlayersRatingsScreen />
}
