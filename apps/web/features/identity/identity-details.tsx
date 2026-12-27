import type { ReactNode } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { crestColors } from "../group-shell/crest-colors"

/** The identity for who does not manage the group. */
export function IdentityDetails({ group, address }: { group: GroupSummary; address: string }) {
  const { name, emblemUrl, accentColor } = group
  return (
    <dl className="rounded-xl bg-surface">
      <Row label="Nome do grupo">{name}</Row>
      <Row label="Endereço do grupo">{address}</Row>
      <Row label="Emblema">
        {emblemUrl ? <GroupCrest name={name} emblem={emblemUrl} {...crestColors(accentColor)} /> : null}
        <span className={emblemUrl ? "sr-only" : undefined}>{emblemUrl ? "Com imagem" : "Nenhum"}</span>
      </Row>
      <Row label="Cor de destaque">
        {accentColor ? (
          <>
            <span aria-hidden="true" style={{ backgroundColor: accentColor }} className="size-5 shrink-0 rounded-full" />
            <span className="font-num text-base font-semibold">{accentColor}</span>
          </>
        ) : (
          "Nenhuma"
        )}
      </Row>
    </dl>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ml-4 flex min-h-row items-center justify-between gap-4 border-b border-line py-2 pr-4 last:border-b-0">
      <dt className="min-w-0 shrink-0 text-[15px] leading-snug font-medium text-fg-2">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2 text-right text-[15px] leading-snug font-bold wrap-anywhere text-foreground">
        {children}
      </dd>
    </div>
  )
}
