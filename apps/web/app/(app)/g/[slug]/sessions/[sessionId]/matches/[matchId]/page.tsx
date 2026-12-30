import type { Metadata } from "next"
import { MatchScreen } from "../../../../../../../../features/sessions/match-screen"

export const metadata: Metadata = { title: "Partida" }

export default function Page() {
  return <MatchScreen />
}
