import type { Metadata } from "next"
import { MatchScreen } from "../../../../../../../../../features/match/ui/match-screen"

export const metadata: Metadata = { title: "Partida" }

export default function Page() {
  return <MatchScreen />
}
