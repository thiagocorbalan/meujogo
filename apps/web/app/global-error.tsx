"use client"

import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { EmptyScreen } from "../features/group-shell/empty-screen"
import { lexend, manrope, rajdhani } from "./fonts"
import "./globals.css"

/** Takes the place of the root layout. The link reloads the page without the help of the router, which may have failed. */
export default function GlobalError() {
  return (
    <html lang="pt-BR" className={`${lexend.variable} ${manrope.variable} ${rajdhani.variable}`}>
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
