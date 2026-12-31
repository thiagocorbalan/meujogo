import type { Metadata } from "next"
import { SessionScreen } from "../../../../../../../features/sessions/session-screen"

export const metadata: Metadata = { title: "Jogo" }

export default function Page() {
  return <SessionScreen />
}
