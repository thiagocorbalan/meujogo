import type { ReactNode } from "react"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@meujogo/ui/components/ui/empty"

type EmptyScreenProps = {
  title: string
  /** `h1` on a page without a header. */
  level?: "h1" | "h2"
  description?: string
  action?: ReactNode
}

export function EmptyScreen({ title, level: Heading = "h2", description, action }: EmptyScreenProps) {
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia>
          <BrandMark variant="symbol" label="" className="h-16 text-ink opacity-20" />
        </EmptyMedia>
        <EmptyTitle>
          <Heading>{title}</Heading>
        </EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}
