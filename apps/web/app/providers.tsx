"use client"

import type { ReactNode } from "react"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { QueryClientProvider } from "@tanstack/react-query"
import { getQueryClient } from "../lib/query-client"
import { ThemeProvider } from "./theme-provider"

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <ThemeProvider>
        {children}
        {/* At the top because the on-screen keyboard covers the bottom of the code screen. */}
        <Toaster position="top-center" />
      </ThemeProvider>
    </QueryClientProvider>
  )
}
