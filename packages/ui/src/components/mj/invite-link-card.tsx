import { Icon } from "@meujogo/ui/components/icon"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { Button, buttonVariants } from "@meujogo/ui/components/ui/button"
import { iconPath } from "@meujogo/ui/icons"

type InviteLinkCardProps = {
  url: string
  /** Endereço que abre o WhatsApp com o link, já codificado. */
  shareHref: string
  onCopy: () => void
  /** Pede outro link, que anula este. */
  onReplace: () => void
  disabled?: boolean
}

/** O link de convite do grupo: compartilhar, copiar e trocar. */
function InviteLinkCard({ url, shareHref, onCopy, onReplace, disabled }: InviteLinkCardProps) {
  return (
    <div data-slot="invite-link-card" className="flex flex-col gap-2">
      <TextField
        label="Link do convite"
        readOnly
        value={url}
        onChange={() => {}}
        onFocus={(event) => event.currentTarget.select()}
        className="text-ellipsis"
      />
      <a href={shareHref} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: "mt-2" })}>
        <Icon path={iconPath("chat")} />
        Compartilhar no WhatsApp
      </a>
      <Button variant="secondary" onClick={onCopy}>
        <Icon path={iconPath("copy")} />
        Copiar link
      </Button>
      <Button variant="ghost" disabled={disabled} onClick={onReplace}>
        <Icon path={iconPath("refresh")} />
        Gerar link novo
      </Button>
    </div>
  )
}

export { InviteLinkCard }
export type { InviteLinkCardProps }
