import type { RefObject } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { iconPath } from "@meujogo/ui/icons"

export function CanceledNotice({ ref }: { ref?: RefObject<HTMLDivElement | null> }) {
  return (
    <Alert
      ref={ref}
      role="status"
      tabIndex={-1}
      className="outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <Icon path={iconPath("info")} />
      <AlertTitle>Este jogo foi cancelado.</AlertTitle>
      <AlertDescription>Ele saiu da agenda.</AlertDescription>
    </Alert>
  )
}
