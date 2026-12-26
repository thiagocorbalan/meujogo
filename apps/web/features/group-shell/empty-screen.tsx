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
  description?: string
  action?: ReactNode
}

export function EmptyScreen({ title, description, action }: EmptyScreenProps) {
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia>
          <BrandMark variant="symbol" label="" className="h-16 text-ink opacity-20" />
        </EmptyMedia>
        <EmptyTitle>
          <h2>{title}</h2>
        </EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}
