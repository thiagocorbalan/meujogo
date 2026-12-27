import type { GroupSummary } from "@meujogo/shared"
import { DetailList, DetailRow } from "@meujogo/ui/components/mj/detail-list"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { crestColors } from "../group-shell/crest-colors"

/** The identity for who does not manage the group. */
export function IdentityDetails({ group, address }: { group: GroupSummary; address: string }) {
  const { name, emblemUrl, accentColor } = group
  return (
    <DetailList>
      <DetailRow label="Nome do grupo">{name}</DetailRow>
      <DetailRow label="Endereço do grupo">{address}</DetailRow>
      <DetailRow label="Emblema">
        {emblemUrl ? <GroupCrest name={name} emblem={emblemUrl} {...crestColors(accentColor)} /> : null}
        <span className={emblemUrl ? "sr-only" : undefined}>{emblemUrl ? "Com imagem" : "Nenhum"}</span>
      </DetailRow>
      <DetailRow label="Cor de destaque" isNumber={accentColor !== null}>
        {accentColor ? (
          <>
            <span aria-hidden="true" style={{ backgroundColor: accentColor }} className="size-5 shrink-0 rounded-full" />
            {accentColor}
          </>
        ) : (
          "Nenhuma"
        )}
      </DetailRow>
    </DetailList>
  )
}
