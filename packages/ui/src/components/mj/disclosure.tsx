import * as React from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"

type DisclosureProps = {
  title: string
  children: React.ReactNode
}

/** Conteúdo secundário, fechado até o toque no título. Discreto: texto neutro e a seta, sem contêiner próprio. */
function Disclosure({ title, children }: DisclosureProps) {
  return (
    <details data-slot="disclosure" className="group/disclosure">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-muted-foreground outline-none select-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <h2 className="font-body text-sm font-medium">{title}</h2>
        <Icon
          path={iconPath("expand")}
          className="size-5 transition-transform duration-150 group-open/disclosure:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="pt-1">{children}</div>
    </details>
  )
}

export { Disclosure }
export type { DisclosureProps }
