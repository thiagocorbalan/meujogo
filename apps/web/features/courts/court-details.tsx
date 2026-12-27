import type { ReactNode } from "react"
import type { Venue, Vest as VestInput } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { SectionTitle, StatusChip } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { iconPath } from "@meujogo/ui/icons"
import { courtName } from "./court-names"

/** The court for who does not manage the group. */
export function CourtDetails({ court }: { court: Venue }) {
  const groups = [
    { title: "Uma cor por time, na ordem", vests: court.vestSet.filter(({ isDefault }) => isDefault), isOrdered: true },
    { title: "Extras para troca", vests: court.vestSet.filter(({ isDefault }) => !isDefault), isOrdered: false },
  ].filter(({ vests }) => vests.length > 0)

  return (
    <div className="flex flex-col gap-6">
      <dl className="flex flex-col gap-4 rounded-xl bg-surface p-4">
        <Detail label="Nome">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 wrap-anywhere">{courtName(court)}</span>
            {court.isDefault ? <StatusChip>Padrão</StatusChip> : null}
          </span>
        </Detail>
        {court.address ? <Detail label="Endereço">{court.address}</Detail> : null}
        {court.mapsUrl && isWebLink(court.mapsUrl) ? (
          <Detail label="Link do mapa">
            <a
              href={court.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "secondary", className: "mt-1.5" })}
            >
              <Icon path={iconPath("external-link")} />
              Abrir no mapa
            </a>
          </Detail>
        ) : null}
      </dl>
      {groups.length > 0 ? (
        <section className="flex flex-col gap-4">
          <SectionTitle title="Coletes" />
          {groups.map(({ title, vests, isOrdered }) => (
            <div key={title} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-foreground">{title}</h3>
              <VestList vests={vests} isOrdered={isOrdered} />
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold wrap-anywhere text-foreground">{children}</dd>
    </div>
  )
}

function VestList({ vests, isOrdered }: { vests: readonly VestInput[]; isOrdered: boolean }) {
  const List = isOrdered ? "ol" : "ul"
  return (
    <List className="rounded-xl bg-surface">
      {vests.map(({ name, hex }, index) => (
        <li
          key={hex}
          className="ml-4 flex min-h-12 items-center gap-2 border-b border-line py-2 pr-4 text-[15px] leading-snug font-bold text-foreground last:border-b-0"
        >
          {isOrdered ? (
            <span className="min-w-4 shrink-0 font-num text-base font-semibold text-muted-foreground">{index + 1}</span>
          ) : null}
          <Vest hex={hex} size="lg" />
          <span className="min-w-0 wrap-anywhere">{name}</span>
        </li>
      ))}
    </List>
  )
}

/** Anything else, such as `javascript:`, would run as the person who taps it. */
function isWebLink(url: string): boolean {
  return /^https?:\/\//i.test(url)
}
