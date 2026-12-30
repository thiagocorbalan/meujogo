import type { ReactNode } from "react"

/** A number in the middle of a text of the hero. */
export function HeroNum({ children }: { children: ReactNode }) {
  return <span className="font-num text-base leading-none font-bold">{children}</span>
}
