import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import { BrandPattern, type PatternName } from "@meujogo/ui/components/mj/brand-pattern"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"

const focusRing = "outline-none focus-visible:ring-3 focus-visible:ring-ring"

/* ------------------------------------------------------------------ */
/* Botão redondo do topo                                               */
/* ------------------------------------------------------------------ */

type HeaderButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  /** Path MDI (ver `iconPath()` em `@meujogo/ui/icons`). */
  icon: string
  label: string
  /** `light` no topo branco, `immersive` sobre o roxo, `bare` sem fundo (sino). */
  tone?: "light" | "immersive" | "bare"
  children?: React.ReactNode
}

const BUTTON_TONES = {
  light: "bg-tint-10 text-ink hover:bg-tint-6",
  immersive: "bg-on-hero-14 text-white hover:bg-white/20",
  bare: "text-fg-2 hover:bg-tint-6",
} as const

/** 40 px visíveis, 44 px de área de toque. */
function HeaderButton({ icon: path, label, tone = "light", className, children, type = "button", ...props }: HeaderButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      data-slot="header-button"
      className={cn(
        "relative inline-flex size-header-btn shrink-0 items-center justify-center rounded-full transition-colors duration-150 before:absolute before:-inset-0.5 before:content-['']",
        BUTTON_TONES[tone],
        focusRing,
        className
      )}
      {...props}
    >
      <Icon path={path} className="size-[22px]" />
      {children}
    </button>
  )
}

type ProfileButtonProps = {
  /** Normalmente um `PlayerAvatar` de 32 px. */
  avatar: React.ReactNode
  onClick: () => void
}

/** O avatar que abre "Minha conta", com 44 px de área de toque. */
function ProfileButton({ avatar, onClick }: ProfileButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Minha conta"
      className={cn("relative rounded-full before:absolute before:-inset-1.5 before:content-['']", focusRing)}
    >
      {avatar}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* Raiz: as cinco abas                                                 */
/* ------------------------------------------------------------------ */

type RootHeaderProps = {
  group: string
  /** `GroupCrest` de 24 px; sem ele, as iniciais do grupo. */
  crest?: React.ReactNode
  onSwitchGroup?: () => void
  notifications?: number
  /** Sem ela, o sino não aparece. */
  onNotifications?: () => void
  /** Normalmente um `PlayerAvatar` de 32 px. */
  avatar: React.ReactNode
  onProfile?: () => void
  title?: React.ReactNode
  meta?: React.ReactNode
  /** Na rolagem o título grande sai e a linha de cima ganha hairline. */
  collapsed?: boolean
  /** Prende a linha de cima no topo da página. O título rola junto com o conteúdo, então `collapsed` só liga a hairline. */
  sticky?: boolean
  className?: string
}

function RootHeader({
  group,
  crest = <GroupCrest name={group} size={24} />,
  onSwitchGroup,
  notifications = 0,
  onNotifications,
  avatar,
  onProfile,
  title,
  meta,
  collapsed = false,
  sticky = false,
  className,
}: RootHeaderProps) {
  const count = notifications > 9 ? "9+" : String(notifications)

  return (
    <div data-slot="root-header" className={cn(sticky && "contents", className)}>
      <header
        className={cn(
          // A linha tem altura fixa: figuras e folgas em px, para a fonte maior do navegador crescer só o nome.
          "flex h-topbar shrink-0 items-center justify-between gap-[8px] border-b bg-surface px-4 max-[240px]:px-[8px]",
          collapsed ? "border-line" : "border-transparent",
          sticky && "sticky top-0 z-30"
        )}
      >
        <div className="flex min-w-0 items-center gap-[8px]">
          <BrandMark variant="symbol" className="h-[48px]" />
          <span aria-hidden="true" className="h-[24px] w-px shrink-0 bg-line max-[240px]:hidden" />
          <button
            type="button"
            onClick={onSwitchGroup}
            aria-haspopup="dialog"
            aria-label={`Trocar de grupo, ${group}`}
            className={cn(
              "relative flex h-header-btn min-w-0 items-center gap-[6px] rounded-full pr-[4px] font-body text-sm font-semibold text-ink before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-[''] max-[240px]:**:data-[slot=group-crest]:hidden",
              focusRing
            )}
          >
            {crest}
            <span className="truncate">{group}</span>
            <Icon path={iconPath("expand")} className="size-[18px]" />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-[6px] **:data-[slot=avatar]:size-[32px] **:data-[slot=avatar-fallback]:size-full **:data-[slot=avatar-fallback]:text-[12px]">
          {onNotifications ? (
            <HeaderButton
              tone="bare"
              icon={iconPath("notification-outline")}
              label={notifications > 0 ? `Notificações, ${notifications} novas` : "Notificações"}
              onClick={onNotifications}
            >
              {notifications > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-[4px] right-[4px] flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-purple px-[4px] font-num text-[11px] leading-none font-bold text-white dark:bg-lavender dark:text-purple"
                >
                  {count}
                </span>
              ) : null}
            </HeaderButton>
          ) : null}
          {onProfile ? (
            <ProfileButton avatar={avatar} onClick={onProfile} />
          ) : (
            avatar
          )}
        </div>
      </header>
      {title && (sticky || !collapsed) ? (
        <div className="px-4 pt-3">
          <h1 tabIndex={-1} className={cn("w-fit max-w-full rounded-sm font-display text-[26px] leading-tight font-semibold text-foreground", focusRing)}>{title}</h1>
          {meta ? <div className="mt-0.5 text-sm font-medium text-muted-foreground">{meta}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Detalhe: telas empilhadas                                           */
/* ------------------------------------------------------------------ */

type CenteredHeaderProps = {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** Sem ela, o botão de voltar não aparece. */
  onBack?: () => void
  backLabel?: string
  /** Um `HeaderButton`; dois só no resultado da sessão, com compartilhar e mais opções. */
  action?: React.ReactNode
  className?: string
}

function CenteredHeader({
  title,
  subtitle,
  onBack,
  backLabel = "Voltar",
  action,
  className,
  immersive,
}: CenteredHeaderProps & { immersive: boolean }) {
  return (
    <header className={cn("flex h-topbar items-center justify-between gap-3", className)}>
      {onBack ? (
        <HeaderButton tone={immersive ? "immersive" : "light"} icon={iconPath("back")} label={backLabel} onClick={onBack} />
      ) : (
        <span aria-hidden="true" className="size-header-btn shrink-0" />
      )}
      <div className="flex min-w-0 flex-col items-center text-center">
        <h1
          tabIndex={-1}
          className={cn(
            "max-w-full truncate rounded-sm font-display text-[17px] leading-tight font-semibold",
            immersive ? "text-white" : "text-foreground",
            focusRing
          )}
        >
          {title}
        </h1>
        {subtitle ? (
          <p className={cn("mt-0.5 max-w-full truncate text-xs leading-tight font-medium", immersive ? "text-white/70" : "text-muted-foreground")}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {action ?? <span aria-hidden="true" className="size-header-btn shrink-0" />}
    </header>
  )
}

function DetailHeader({ className, ...props }: CenteredHeaderProps) {
  return <CenteredHeader {...props} immersive={false} className={cn("bg-surface px-4", className)} />
}

/* ------------------------------------------------------------------ */
/* Imersivo: dentro do bloco roxo                                      */
/* ------------------------------------------------------------------ */

function ImmersiveHeader(props: CenteredHeaderProps) {
  return <CenteredHeader {...props} immersive />
}

type ImmersiveBlockProps = React.ComponentProps<"section"> & {
  pattern?: PatternName
}

/** Bloco roxo de ponta a ponta que leva o `ImmersiveHeader`; a `ImmersiveSheet` sobe 24 px sobre ele. */
function ImmersiveBlock({ pattern = "impulse", className, children, ...props }: ImmersiveBlockProps) {
  return (
    <section
      data-slot="immersive-block"
      className={cn("relative w-full overflow-hidden bg-hero px-4 pt-3 pb-16 text-white", className)}
      {...props}
    >
      <BrandPattern
        pattern={pattern}
        fade={pattern === "impulse" ? "diagonal" : "corner"}
        position={pattern === "impulse" ? "-top-10 -right-[60px] size-[400px]" : undefined}
      />
      <div className="relative">{children}</div>
    </section>
  )
}

function ImmersiveSheet({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="immersive-sheet"
      className={cn("relative -mt-6 flex flex-col gap-4 rounded-t-3xl bg-surface px-4 pt-5 pb-6", className)}
      {...props}
    />
  )
}

export { HeaderButton, ProfileButton, RootHeader, DetailHeader, ImmersiveHeader, ImmersiveBlock, ImmersiveSheet }
export type { HeaderButtonProps, ProfileButtonProps, RootHeaderProps, CenteredHeaderProps as DetailHeaderProps, ImmersiveBlockProps }
