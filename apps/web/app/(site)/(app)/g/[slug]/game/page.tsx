import type { Metadata } from "next"
import { GameTab } from "../../../../../../features/sessions/game-tab"

export const metadata: Metadata = { title: "Jogo" }

export default function Page() {
  return <GameTab />
}
