import type { ReactNode } from "react"
import { AccessGate } from "../../../features/access/access-gate"
import { ScreenFocus } from "../../../features/navigation/screen-focus"

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AccessGate>{children}</AccessGate>
      <ScreenFocus />
    </>
  )
}
