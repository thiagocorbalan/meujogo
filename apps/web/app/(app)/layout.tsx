import type { ReactNode } from "react"
import { AccessGate } from "../../features/access/access-gate"

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AccessGate>{children}</AccessGate>
}
