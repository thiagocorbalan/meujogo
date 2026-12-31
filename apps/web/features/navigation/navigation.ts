import { createContext, useContext } from "react"
import { useRouter } from "next/navigation"

/** How a screen leads to another one. */
export type Navigation = {
  push: (path: string) => void
  replace: (path: string) => void
  back: () => void
}

/** Set where the router cannot open other screens. */
export const NavigationContext = createContext<Navigation | null>(null)

export function useNavigation(): Navigation {
  const router = useRouter()
  return useContext(NavigationContext) ?? router
}
