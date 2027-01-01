"use client"

import type { ReactNode } from "react"
import { CSPProvider } from "@meujogo/ui/components/csp-provider"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { QueryClientProvider } from "@tanstack/react-query"
import { DeviceAccountContext } from "../features/access/device-account"
import { matchDevice } from "../features/match/ui/match-device"
import { SnapshotEraser } from "../features/match/ui/snapshot-eraser"
import { getQueryClient } from "../lib/query-client"
import { ThemeProvider } from "./theme-provider"

/** Clear of the back button and of the action of a header. */
const BELOW_HEADER = { top: "calc(var(--mj-h-topbar) + 0.5rem)" }

export function Providers({ nonce, children }: { nonce?: string; children: ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <SnapshotEraser />
      <ThemeProvider nonce={nonce}>
        {/* The only style that Base UI would add is in `globals.css`. */}
        <CSPProvider disableStyleElements>
          <DeviceAccountContext value={matchDevice}>{children}</DeviceAccountContext>
        </CSPProvider>
        {/* At the top because the on-screen keyboard covers the bottom of the code screen. */}
        <Toaster position="top-center" offset={BELOW_HEADER} mobileOffset={BELOW_HEADER} />
      </ThemeProvider>
    </QueryClientProvider>
  )
}
