import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Button } from "@meujogo/ui/components/ui/button"
import { Spinner } from "@meujogo/ui/components/ui/spinner"

type JoinRequestRowProps = {
  name: string
  initials: string
  photo?: string
  /** Quem a pessoa disse que é na lista de jogadores. */
  detail: string
  onApprove: () => void
  onDecline: () => void
  /** A resposta desta linha que está a caminho. */
  answering?: "approve" | "decline" | null
  disabled?: boolean
}

/** Pedido de entrada no grupo, dentro de um `ListGroup`. */
function JoinRequestRow({ name, initials, photo, detail, onApprove, onDecline, answering = null, disabled }: JoinRequestRowProps) {
  return (
    <li data-slot="join-request-row" className="group/row flex gap-3 pl-4">
      <span className="pt-3">
        <PlayerAvatar initials={initials} photo={photo} />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3 pr-4 group-last/row:border-b-0">
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
          <span className="line-clamp-2 text-[15px] leading-snug font-bold wrap-anywhere text-foreground">{name}</span>
          <span className="line-clamp-2 text-[13px] leading-tight font-medium wrap-anywhere text-muted-foreground">{detail}</span>
        </div>
        <div className="flex gap-2">
          <AnswerButton label="Aprovar" name={name} variant="secondary" isBusy={answering === "approve"} disabled={disabled} onClick={onApprove} />
          <AnswerButton label="Recusar" name={name} variant="destructive" isBusy={answering === "decline"} disabled={disabled} onClick={onDecline} />
        </div>
      </div>
    </li>
  )
}

type AnswerButtonProps = {
  label: string
  name: string
  variant: "secondary" | "destructive"
  isBusy: boolean
  disabled?: boolean
  onClick: () => void
}

/** Mantém o foco do teclado enquanto a resposta não chega. */
function AnswerButton({ label, name, variant, isBusy, disabled, onClick }: AnswerButtonProps) {
  return (
    <Button
      size="sm"
      variant={variant}
      aria-label={`${label} ${name}`}
      aria-busy={isBusy || undefined}
      disabled={disabled || isBusy}
      focusableWhenDisabled
      className="aria-disabled:opacity-45"
      onClick={onClick}
    >
      {isBusy ? <Spinner aria-hidden="true" role={undefined} aria-label={undefined} /> : null}
      {label}
    </Button>
  )
}

export { JoinRequestRow }
export type { JoinRequestRowProps }
