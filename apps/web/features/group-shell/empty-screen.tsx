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
  /** For a control that the title describes. */
  titleId?: string
  /** `h1` on a page without a header. */
  level?: "h1" | "h2"
  description?: string
  action?: ReactNode
}

export function EmptyScreen({ title, titleId, level: Heading = "h2", description, action }: EmptyScreenProps) {
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia>
          <BrandMark variant="symbol" label="" className="h-20" />
        </EmptyMedia>
        <EmptyTitle>
          <Heading id={titleId}>{title}</Heading>
        </EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}
