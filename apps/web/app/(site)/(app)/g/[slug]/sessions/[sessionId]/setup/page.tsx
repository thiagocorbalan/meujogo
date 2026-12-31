import type { Metadata } from "next"
import { SetupScreen } from "../../../../../../../../features/sessions/setup-screen"

export const metadata: Metadata = { title: "Preparo da 1ª partida" }

export default function Page() {
  return <SetupScreen />
}
