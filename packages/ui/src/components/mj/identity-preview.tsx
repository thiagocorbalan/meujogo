import type * as React from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import { GroupCrest, type GroupCrestProps } from "@meujogo/ui/components/mj/group-crest"
import { iconPath } from "@meujogo/ui/icons"

type IdentityPreviewProps = Pick<GroupCrestProps, "name" | "emblem" | "color" | "initialsColor"> & {
  /** O endereço do grupo, como aparece no link. */
  address: string
}

/** O topo do app e o card do WhatsApp com a identidade que está na tela, salva ou não. */
function IdentityPreview({ address, ...crest }: IdentityPreviewProps) {
  return (
    <div data-slot="identity-preview" className="grid items-start gap-4 sm:grid-cols-2">
      <Sample caption="Assim fica no app">
        <div className="flex h-topbar items-center gap-[8px] rounded-xl bg-surface px-4 text-ink max-[240px]:px-[8px]">
          <BrandMark variant="symbol" label="" className="h-[48px]" />
          <span aria-hidden="true" className="h-[24px] w-px shrink-0 bg-line max-[240px]:hidden" />
          <div className="flex min-w-0 items-center gap-[6px] text-sm font-semibold">
            <GroupCrest {...crest} size={24} />
            <span className="truncate">{crest.name}</span>
            <Icon path={iconPath("expand")} className="size-[18px]" />
          </div>
        </div>
      </Sample>
      <Sample caption="Assim chega no WhatsApp">
        <div className="flex flex-col gap-2 rounded-xl rounded-bl-sm bg-surface p-2">
          <div className="flex items-center gap-3 rounded-lg bg-surface-2 p-3">
            <GroupCrest {...crest} size={56} />
            <span className="line-clamp-2 min-w-0 text-[15px] leading-snug font-bold wrap-anywhere text-foreground">
              {crest.name}
            </span>
          </div>
          <span className="px-1 pb-1 text-sm font-medium wrap-anywhere text-ink">{address}</span>
        </div>
      </Sample>
    </div>
  )
}

function Sample({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="text-sm font-semibold text-muted-foreground">{caption}</figcaption>
      {children}
    </figure>
  )
}

export { IdentityPreview }
export type { IdentityPreviewProps }
