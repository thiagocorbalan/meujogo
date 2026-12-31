import type { Metadata } from "next"
import type { ReactNode } from "react"
import { lexend, manrope, rajdhani } from "./fonts"
import "./globals.css"

export const documentMetadata: Metadata = {
  title: { template: "%s · Meu Jogo", default: "Meu Jogo" },
}

/** What the root layouts have in common. */
export function Document({ children }: { children: ReactNode }) {
  return (
    // next-themes writes the theme class on <html> before hydration.
    <html
      lang="pt-BR"
      className={`${lexend.variable} ${manrope.variable} ${rajdhani.variable}`}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  )
}
