import type { Metadata } from "next"
import { DrawScreen } from "../../../../../../../../features/sessions/draw-screen"

export const metadata: Metadata = { title: "Sorteio" }

export default function Page() {
  return <DrawScreen />
}
