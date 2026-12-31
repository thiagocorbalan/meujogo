"use client"

import type { ReactNode } from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"
import { THEME_STORAGE_KEY } from "../lib/saved-theme"

export function ThemeProvider({ nonce, children }: { nonce?: string; children: ReactNode }) {
  // Not `light`: that class is reserved for forced-light subtrees (see `@custom-variant dark`).
  return (
    <NextThemesProvider storageKey={THEME_STORAGE_KEY} attribute="class" value={{ light: "theme-light", dark: "dark" }} enableSystem nonce={nonce}>
      {children}
    </NextThemesProvider>
  )
}
