import type { Metadata } from "next"
import { NextMatchScreen } from "../../../../../../../../features/sessions/next-match-screen"

export const metadata: Metadata = { title: "Próxima partida" }

export default function Page() {
  return <NextMatchScreen />
}
