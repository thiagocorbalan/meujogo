import type { Metadata } from "next"
import { MatchShell } from "../../../features/offline/match-shell"

export const metadata: Metadata = { title: "Partida" }
export const dynamic = "error"

export default function Page() {
  return <MatchShell />
}
