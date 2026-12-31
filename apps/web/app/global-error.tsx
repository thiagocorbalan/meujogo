"use client"

import { useSyncExternalStore } from "react"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { cn } from "@meujogo/ui/lib/utils"
import { EmptyScreen } from "../features/group-shell/empty-screen"
import { isDarkThemeChosen } from "../lib/saved-theme"
import { lexend, manrope, rajdhani } from "./fonts"
import "./globals.css"

const neverChanges = () => () => {}

/** Takes the place of the root layout. The link reloads the page without the help of the router, which may have failed. */
export default function GlobalError() {
  const isDark = useSyncExternalStore(neverChanges, isDarkThemeChosen, () => false)

  return (
    <html lang="pt-BR" className={cn(lexend.variable, manrope.variable, rajdhani.variable, isDark && "dark")}>
      <body>
        <title>Meu Jogo</title>
        <main className="flex min-h-svh flex-col p-4">
          <EmptyScreen
            level="h1"
            title="Algo deu errado do nosso lado."
            description="Tente de novo em instantes."
            action={
              <a href="" className={buttonVariants()}>
                Tentar de novo
              </a>
            }
          />
        </main>
      </body>
    </html>
  )
}
