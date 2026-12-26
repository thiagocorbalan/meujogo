"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { DetailHeader } from "@meujogo/ui/components/mj/header"

type DetailScreenProps = {
  title: string
  /** Where the back button leads when the screen was opened by its address. */
  parentPath: string
  children: ReactNode
}

/** A screen pushed over a tab. */
export function DetailScreen({ title, parentPath, children }: DetailScreenProps) {
  const router = useRouter()

  function goBack() {
    if (hasPreviousScreen()) router.back()
    else router.replace(parentPath)
  }

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <DetailHeader title={title} onBack={goBack} className="sticky top-0 z-30 shrink-0" />
      <main className="flex flex-1 flex-col p-4">{children}</main>
    </div>
  )
}

/** Unlike `history.length`, the Navigation API does not count pages of other sites. Older browsers lack it. */
function hasPreviousScreen(): boolean {
  return "navigation" in window && window.navigation.canGoBack
}
