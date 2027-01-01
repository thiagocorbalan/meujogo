import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"

const ICONS = {
  offline: iconPath("offline"),
  reconnecting: iconPath("syncing"),
  sending: iconPath("syncing"),
}

type ConnectionKind = keyof typeof ICONS

type ConnectionStatusProps = { kind: ConnectionKind; children: string } | { kind?: undefined; children?: undefined }

/**
 * Band that says how the connection is. With nothing to say it takes no space, but stays on the page: a live region
 * that arrives with its text is not read out.
 */
function ConnectionStatus({ kind, children }: ConnectionStatusProps) {
  return (
    <div
      role="status"
      aria-label="Conexão"
      data-slot="connection-status"
      className={
        kind
          ? "flex min-h-11 items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 font-body text-sm leading-snug font-semibold text-foreground"
          : "sr-only"
      }
    >
      {kind ? (
        <>
          <Icon path={ICONS[kind]} className="size-5 text-ink" />
          <span className="min-w-0 wrap-anywhere">{children}</span>
        </>
      ) : null}
    </div>
  )
}

export { ConnectionStatus }
export type { ConnectionKind, ConnectionStatusProps }
