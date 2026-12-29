import type { ReactNode } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@meujogo/ui/components/ui/empty"
import { iconPath } from "@meujogo/ui/icons"

type PlayersMessageProps = {
  icon?: string
  description?: string
  action?: ReactNode
  /** Reads it out at once, for what changed without the person asking. */
  isAlert?: boolean
  children: string
}

/** Takes the place of a list of players that has nobody to show. */
export function PlayersMessage({ icon, description, action, isAlert, children }: PlayersMessageProps) {
  return (
    <Empty role={isAlert ? "alert" : undefined} className="bg-transparent">
      <EmptyHeader>
        {icon ? (
          <EmptyMedia variant="icon">
            <Icon path={iconPath(icon)} />
          </EmptyMedia>
        ) : null}
        <EmptyTitle>{children}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}
