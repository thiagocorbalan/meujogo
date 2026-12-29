import type { ReactNode } from "react"
import { DetailHeader } from "@meujogo/ui/components/mj/header"

type InviteFrameProps = {
  title: string
  subtitle?: string
  /** Without it, the header has no way back. */
  onBack?: () => void
  /** At most one `HeaderButton`. */
  action?: ReactNode
  children: ReactNode
  /** An `ActionBar`, which stays at the foot of the window. */
  footer?: ReactNode
}

/** A screen of the invite, which is outside any group. */
export function InviteFrame({ children, footer, ...header }: InviteFrameProps) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <DetailHeader {...header} className="sticky top-0 z-30 shrink-0" />
      <main className="flex flex-1 flex-col gap-6 px-4 py-6">{children}</main>
      {footer}
    </div>
  )
}
