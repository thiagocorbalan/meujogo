import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"

/** Barra fixa no rodapé com a ação principal da tela; uma ação fantasma pode vir abaixo dela. */
function ActionBar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="action-bar"
      className={cn(
        "sticky bottom-0 z-10 flex flex-col gap-1 bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-action-bar *:w-full *:max-w-2xl *:self-center",
        className
      )}
      {...props}
    />
  )
}

export { ActionBar }
