import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { createContext, use, type ReactNode } from "react"
import { createPortal } from "react-dom"

/** The line under the title of the tab that writes its own, once it is on the screen. */
export const TabMetaSlot = createContext<HTMLElement | null>(null)

/** Goes under the title of the tab, for what only the tab knows. */
export function TabMeta({ children }: { children: ReactNode }) {
  const slot = use(TabMetaSlot)
  return slot ? createPortal(children, slot) : null
}

export function TabMetaLoading() {
  return <Skeleton role="status" aria-label="Carregando a temporada" className="h-5 w-32" />
}
