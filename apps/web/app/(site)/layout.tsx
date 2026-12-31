import type { Metadata } from "next"
import { headers } from "next/headers"
import type { ReactNode } from "react"
import { lexend, manrope, rajdhani } from "../fonts"
import { Providers } from "../providers"
import "../globals.css"

export const metadata: Metadata = {
  title: { template: "%s · Meu Jogo", default: "Meu Jogo" },
}

/** Reading the request also keeps every page out of the build, where Next could not put the nonce on its scripts. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined

  return (
    // next-themes writes the theme class on <html> before hydration.
    <html
      lang="pt-BR"
      className={`${lexend.variable} ${manrope.variable} ${rajdhani.variable}`}
      suppressHydrationWarning
    >
      <body>
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  )
}
