import type { Metadata } from "next"
import { SimulationScreen } from "../../../../../../features/match/ui/simulation-screen"

export const metadata: Metadata = { title: "Simulação" }

export default function Page() {
  return <SimulationScreen />
}
