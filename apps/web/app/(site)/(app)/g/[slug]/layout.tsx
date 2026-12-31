import type { ReactNode } from "react"
import { GroupShell } from "../../../../../features/group-shell/group-shell"

export default function GroupLayout({ children }: { children: ReactNode }) {
  return <GroupShell>{children}</GroupShell>
}
