import type { Metadata } from "next"
import { NewSessionScreen } from "../../../../../../../features/sessions/new-session-screen"

export const metadata: Metadata = { title: "Novo jogo" }

export default function Page() {
  return <NewSessionScreen />
}
