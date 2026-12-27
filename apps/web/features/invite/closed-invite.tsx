import type { ReactNode } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { iconPath } from "@meujogo/ui/icons"
import { InviteFrame } from "./invite-frame"
import type { ClosedReason } from "./invite-queries"

const TEXTS: Record<ClosedReason, string> = {
  invite_expired: "Convite expirado, peça um novo ao organizador",
  group_unavailable: "Este grupo está indisponível.",
}

/** Never says which group it was. */
export function ClosedInvite({ reason, children }: { reason: ClosedReason; children?: ReactNode }) {
  return (
    <InviteFrame title="Convite">
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon path={iconPath("warning")} />
          </EmptyMedia>
          <EmptyTitle>
            <h2>{TEXTS[reason]}</h2>
          </EmptyTitle>
        </EmptyHeader>
        {children ? <EmptyContent>{children}</EmptyContent> : null}
      </Empty>
    </InviteFrame>
  )
}
