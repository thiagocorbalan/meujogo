import { cn } from "@meujogo/ui/lib/utils"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { Avatar, AvatarFallback, AvatarImage } from "@meujogo/ui/components/ui/avatar"

const SIZES = {
  32: "size-8 text-xs",
  40: "size-10 text-sm",
  56: "size-14 text-lg",
} as const

type PlayerAvatarProps = {
  initials: string
  /** Path MDI que entra quando não há iniciais: um nome só com emoji ou pontuação. */
  icon?: string
  photo?: string
  /** Texto alternativo da foto; sem ele o avatar é decorativo, porque o nome já está ao lado. */
  alt?: string
  size?: keyof typeof SIZES
  /** `purple` são iniciais sobre roxo; `light` é o círculo neutro que faz as vezes de foto. */
  tone?: "purple" | "light"
  /** O anel ouro, só para quem foi campeão da noite. */
  champion?: boolean
  className?: string
}

function PlayerAvatar({ initials, icon = iconPath("account"), photo, alt, size = 40, tone = "purple", champion = false, className }: PlayerAvatarProps) {
  return (
    <Avatar
      aria-hidden={alt ? undefined : true}
      data-champion={champion || undefined}
      className={cn("after:hidden", SIZES[size], champion && "ring-2 ring-gold ring-offset-2 ring-offset-surface", className)}
    >
      {photo ? <AvatarImage src={photo} alt={alt ?? ""} /> : null}
      <AvatarFallback
        className={cn(
          "font-display font-semibold",
          SIZES[size],
          tone === "purple" ? "bg-purple text-white" : "bg-line text-ink"
        )}
      >
        {initials || <Icon path={icon} className="size-3/5" />}
      </AvatarFallback>
    </Avatar>
  )
}

export { PlayerAvatar }
export type { PlayerAvatarProps }
