import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { iconPath } from "@meujogo/ui/icons"

/* ------------------------------------------------------------------ */
/* Título de seção                                                     */
/* ------------------------------------------------------------------ */

type SectionTitleProps = Omit<React.ComponentProps<"div">, "children" | "title"> & {
  title: React.ReactNode
  /** Link à direita, como "Ver tudo". */
  action?: React.ReactNode
  level?: "h2" | "h3"
}

function SectionTitle({ title, action, level: H = "h2", className, ...props }: SectionTitleProps) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)} {...props}>
      <H className="font-display text-base font-semibold text-ink">{title}</H>
      {action ? <div className="text-sm font-semibold text-ink">{action}</div> : null}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Contêiner                                                           */
/* ------------------------------------------------------------------ */

type ListGroupProps = Omit<React.ComponentProps<"ul">, "title"> & {
  title?: React.ReactNode
  action?: React.ReactNode
}

/** Um só contêiner branco de raio 16 com as linhas dentro, separadas por hairline recuada. */
function ListGroup({ title, action, className, children, ...props }: ListGroupProps) {
  const list = (
    <ul data-slot="list-group" className={cn("overflow-hidden rounded-xl bg-surface", className)} {...props}>
      {children}
    </ul>
  )
  if (!title) return list
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title={title} action={action} />
      {list}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Linha                                                               */
/* ------------------------------------------------------------------ */

const HEIGHTS = {
  compact: "h-12",
  default: "h-row",
  tall: "h-16",
  auto: "min-h-row",
} as const

type ListRowProps = {
  /** Avatar, ícone ou colete. */
  start?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  /** Valor, chip ou ação à direita. */
  end?: React.ReactNode
  chevron?: boolean
  /** A linha do próprio usuário, em roxo 6%. */
  self?: boolean
  /** A linha escolhida, em roxo 6% com o check. */
  selected?: boolean
  /** 48, 56 ou 64 px; 64 com avatar e meta. Com `auto`, os textos longos quebram e a linha cresce. */
  height?: keyof typeof HEIGHTS
  href?: string
  /** Link do roteador do app, para navegar sem recarregar a página. */
  linkComponent?: React.ElementType
  onClick?: () => void
  /** Bloqueia o toque da linha com `onClick` sem tirar o foco: o motivo, no `meta`, continua ao alcance do teclado. */
  disabled?: boolean
  /** O que corrigir na linha com `onClick`, escrito embaixo dela e ligado ao botão. */
  error?: string
  /** O botão da linha com `onClick`, para dar o foco a ele. */
  buttonRef?: React.Ref<HTMLButtonElement>
  className?: string
}

function ListRow({ start, title, meta, end, chevron, self, selected, height = "default", href, linkComponent: Link = "a", onClick, disabled, error, buttonRef, className }: ListRowProps) {
  const errorId = React.useId()
  const isAuto = height === "auto"
  const textClass = isAuto ? "wrap-anywhere" : "truncate"
  const body = (
    <>
      {start ? <span className="flex shrink-0 items-center group-has-aria-disabled/row:opacity-45">{start}</span> : null}
      <span
        className={cn(
          "flex h-full min-w-0 flex-1 items-center justify-between gap-3 border-b border-line pr-4 group-last/row:border-b-0 group-data-invalid/row:border-b-0",
          isAuto && "min-h-[inherit] py-3",
          start && "ml-3"
        )}
      >
        <span className="flex min-w-0 flex-col gap-0.5 text-left">
          <span className={cn("text-[15px] leading-snug font-bold text-foreground group-has-aria-disabled/row:text-muted-foreground", textClass)}>{title}</span>
          {meta ? <span className={cn("text-[13px] leading-tight font-medium text-muted-foreground", textClass)}>{meta}</span> : null}
        </span>
        {end || chevron || selected ? (
          <span className="flex shrink-0 items-center gap-2">
            {end}
            {selected ? <Icon path={iconPath("check")} title="Sua escolha" className="size-5 text-ink" /> : null}
            {chevron ? <Icon path={iconPath("next")} className="size-5 text-muted-foreground" /> : null}
          </span>
        ) : null}
      </span>
    </>
  )
  const rowClass = cn("flex w-full items-center pl-4", HEIGHTS[height], (self || selected) && "bg-tint-6")
  const interactiveClass = cn(rowClass, "outline-none transition-colors duration-150 not-aria-disabled:hover:bg-tint-6 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset")

  return (
    <li data-slot="list-row" data-self={self || undefined} data-invalid={error ? true : undefined} className={cn("group/row", className)}>
      {href ? (
        <Link href={href} onClick={onClick} className={interactiveClass}>
          {body}
        </Link>
      ) : onClick ? (
        <button
          ref={buttonRef}
          type="button"
          aria-current={selected || undefined}
          aria-disabled={disabled || undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={disabled ? undefined : onClick}
          className={cn(interactiveClass, "aria-disabled:cursor-default")}
        >
          {body}
        </button>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
      {error ? (
        <div className="ml-4 border-b border-line pr-4 pb-3 group-last/row:border-b-0">
          <ErrorMessage id={errorId}>{error}</ErrorMessage>
        </div>
      ) : null}
    </li>
  )
}

/* ------------------------------------------------------------------ */
/* Chip de estado                                                      */
/* ------------------------------------------------------------------ */

type StatusChipProps = React.ComponentProps<"span"> & {
  /** Ponto de 8 px: verde para confirmado, neutro para quem não vai. Os outros estados levam ícone. */
  dot?: "confirmed" | "absent"
  icon?: string
}

/** Chip neutro com o estado escrito; a cor viva fica só no ponto. */
function StatusChip({ dot, icon: path, className, children, ...props }: StatusChipProps) {
  return (
    <span
      data-slot="status-chip"
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-xs font-semibold text-foreground group-data-[self]/row:bg-surface",
        className
      )}
      {...props}
    >
      {dot ? (
        <span aria-hidden="true" className={cn("size-2 rounded-full", dot === "confirmed" ? "bg-success" : "bg-muted-foreground")} />
      ) : null}
      {path ? <Icon path={path} className="size-[15px] text-muted-foreground" /> : null}
      {children}
    </span>
  )
}

export { ListGroup, ListRow, StatusChip, SectionTitle }
export type { ListGroupProps, ListRowProps, StatusChipProps, SectionTitleProps }
