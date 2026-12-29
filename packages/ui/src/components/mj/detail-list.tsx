import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"

type DetailRowProps = {
  label: string
  /** O valor em Rajdhani, com algarismos da mesma largura. */
  isNumber?: boolean
  children: React.ReactNode
}

/** Contêiner branco com o que está salvo, para quem só lê. */
function DetailList({ children }: { children: React.ReactNode }) {
  return (
    <dl data-slot="detail-list" className="rounded-xl bg-surface">
      {children}
    </dl>
  )
}

function DetailRow({ label, isNumber = false, children }: DetailRowProps) {
  return (
    <div className="ml-4 flex min-h-row items-center justify-between gap-4 border-b border-line py-2 pr-4 last:border-b-0">
      <dt className="min-w-0 text-[15px] leading-snug font-medium text-fg-2">{label}</dt>
      <dd
        className={cn(
          "flex max-w-1/2 min-w-0 items-center justify-end gap-2 text-right leading-snug wrap-anywhere text-foreground",
          isNumber ? "font-num text-base font-semibold tabular-nums" : "text-[15px] font-bold"
        )}
      >
        {children}
      </dd>
    </div>
  )
}

export { DetailList, DetailRow }
export type { DetailRowProps }
