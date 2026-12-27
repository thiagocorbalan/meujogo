"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { DetailHeader } from "@meujogo/ui/components/mj/header"
import { hasPreviousScreen } from "./screen-history"

type DetailScreenProps = {
  title: string
  subtitle?: ReactNode
  /** At most one `HeaderButton`. */
  action?: ReactNode
  /** Where the back button leads when the screen was opened by its address. */
  parentPath: string
  /** Decides when the back button may leave, for a screen with something to lose. */
  onLeave?: (leave: () => void) => void
  children: ReactNode
  /** An `ActionBar`, which stays at the foot of the window. */
  footer?: ReactNode
}

/** A screen pushed over a tab. */
export function DetailScreen({ title, subtitle, action, parentPath, onLeave, children, footer }: DetailScreenProps) {
  const router = useRouter()

  function goBack() {
    if (hasPreviousScreen()) router.back()
    else router.replace(parentPath)
  }

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <DetailHeader
        title={title}
        subtitle={subtitle}
        action={action}
        onBack={() => (onLeave ? onLeave(goBack) : goBack())}
        className="sticky top-0 z-30 shrink-0"
      />
      <main className="flex flex-1 flex-col px-4 py-6">{children}</main>
      {footer}
    </div>
  )
}
