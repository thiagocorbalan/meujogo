import type { ReactNode } from "react"
import { SimulationFrame } from "../../../../../../features/match/ui/simulation-frame"

export default function SimulationLayout({ children }: { children: ReactNode }) {
  return <SimulationFrame>{children}</SimulationFrame>
}
