import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { iconPath } from "@meujogo/ui/icons"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"

type LoadErrorProps = {
  reason?: string
  /** For a control that the reason describes. */
  reasonId?: string
  onRetry: () => void
}

/** Takes the place of the content of a detail screen that could not be read. */
export function LoadError({ reason = CONNECTION_ERROR_TEXT, reasonId, onRetry }: LoadErrorProps) {
  return (
    <Empty role="alert" className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon path={iconPath("error")} className="text-error-ink" />
        </EmptyMedia>
        <EmptyTitle id={reasonId}>{reason}</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry}>Tentar de novo</Button>
      </EmptyContent>
    </Empty>
  )
}
