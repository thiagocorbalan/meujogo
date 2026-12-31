"use client"

import { LoadError } from "../group-shell/load-error"

/** What a match shows when the page itself could not be read. It is one page for every match. */
export function MatchShell({ reload = () => window.location.reload() }: { reload?: () => void }) {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <LoadError onRetry={reload} />
    </main>
  )
}
