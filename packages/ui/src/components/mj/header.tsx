import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import { BrandPattern, type PatternName } from "@meujogo/ui/components/mj/brand-pattern"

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
  /** `primary` só no Início: a marca antes do grupo. */
  brand?: "symbol" | "primary"
  /** `GroupCrest` do grupo: 24 px no Início e 28 px nas outras abas, onde toma o lugar da marca. */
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
  brand = "symbol",
  crest,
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
  const primary = brand === "primary"
  const count = notifications > 9 ? "9+" : String(notifications)

  return (
    <div data-slot="root-header" className={cn(sticky && "contents", className)}>
      <header
        className={cn(
          "flex h-topbar shrink-0 items-center justify-between gap-2 border-b bg-surface px-4",
          collapsed ? "border-line" : "border-transparent",
          sticky && "sticky top-0 z-30"
        )}
      >
        <div className={cn("flex min-w-0 items-center", crest ? "gap-2" : "gap-3")}>
          {primary ? (
            <>
              <BrandMark variant="symbol" className="h-12" />
              <span aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />
            </>
          ) : null}
          <button
            type="button"
            onClick={onSwitchGroup}
            aria-haspopup="dialog"
            aria-label={`Trocar de grupo, ${group}`}
            className={cn(
              "relative flex min-w-0 items-center rounded-full text-ink before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-['']",
              primary ? "gap-1.5 pr-1 font-body text-sm font-semibold" : "-ml-1 gap-2 pr-2 pl-1 font-display text-base font-semibold",
              // Sem esta altura e esta folga, o canto do escudo de 48 px cruzaria o anel de foco.
              !primary && !crest ? "-ml-3 h-12 pl-3" : "h-header-btn",
              focusRing
            )}
          >
            {crest ?? (primary ? null : <BrandMark variant="symbol" label="" className="h-12" />)}
            <span className="truncate">{group}</span>
            <Icon path={iconPath("expand")} className={primary ? "size-[18px]" : "size-5"} />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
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
                  className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple px-1 font-num text-[11px] leading-none font-bold text-white dark:bg-lavender dark:text-purple"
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
  /** No máximo uma ação: um `HeaderButton` (compartilhar ou mais). */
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
          <p className={cn("mt-0.5 truncate text-xs leading-tight font-medium", immersive ? "text-white/70" : "text-muted-foreground")}>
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
