"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import type { GroupSummary, Venue } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { courtName, courtsScreenPath } from "./court-names"
import { courtsQuery } from "./court-queries"

/** The most teams a group can have. */
const MAX_VESTS_IN_ROW = 6

export function CourtsScreen() {
  const { group } = useCurrentGroup()

  return group ? <GroupCourts group={group} /> : null
}

function GroupCourts({ group }: { group: GroupSummary }) {
  const router = useRouter()
  const { reload: reloadAccess } = useAccess()
  const { data: courts, error, refetch } = useQuery(courtsQuery(group.slug))
  const canManage = isAdminRole(group.role)
  const newPath = `${courtsScreenPath(group.slug)}/new`

  function retry() {
    reloadAccess()
    void refetch()
  }

  return (
    <DetailScreen
      title="Quadras"
      action={
        canManage ? (
          <HeaderButton icon={iconPath("add")} label="Nova quadra" onClick={() => router.push(newPath)} />
        ) : undefined
      }
      parentPath={tabPath(group.slug, "group")}
    >
      {courts ? (
        courts.length > 0 ? (
          <CourtsList slug={group.slug} courts={courts} canManage={canManage} />
        ) : (
          <EmptyScreen
            title="Nenhuma quadra ainda."
            action={
              canManage ? (
                <Link href={newPath} className={buttonVariants()}>
                  Adicionar quadra
                </Link>
              ) : undefined
            }
          />
        )
      ) : error ? (
        <LoadError onRetry={retry} />
      ) : (
        <CourtsLoading />
      )}
    </DetailScreen>
  )
}

type CourtsListProps = { slug: string; courts: readonly Venue[]; canManage: boolean }

function CourtsList({ slug, courts, canManage }: CourtsListProps) {
  const sorted = courts.toSorted(
    (one, other) =>
      Number(other.isDefault) - Number(one.isDefault) || courtName(one).localeCompare(courtName(other), "pt-BR")
  )
  const sections = [
    { title: "Ativas", courts: sorted.filter(({ isArchived }) => !isArchived) },
    { title: "Arquivadas", courts: sorted.filter(({ isArchived }) => isArchived) },
  ].filter((section) => section.courts.length > 0)

  return (
    <div className="flex flex-col gap-6">
      {sections.map((section) => (
        <ListGroup key={section.title} title={section.title}>
          {section.courts.map((court) => (
            <ListRow
              key={court.id}
              height="tall"
              start={<Icon path={iconPath("court")} className="size-5 text-ink" />}
              title={courtName(court)}
              meta={court.name === null && canManage ? "Completar" : court.address}
              end={
                // One over the other, or six vests and the chip would leave no room for the name on a phone.
                <span className="flex flex-col items-end gap-1">
                  {court.isDefault ? <StatusChip className="h-6">Padrão</StatusChip> : null}
                  <DefaultVests court={court} />
                </span>
              }
              chevron
              href={`${courtsScreenPath(slug)}/${court.id}`}
              linkComponent={Link}
            />
          ))}
        </ListGroup>
      ))}
    </div>
  )
}

function DefaultVests({ court }: { court: Venue }) {
  const vests = court.vestSet.filter(({ isDefault }) => isDefault)
  if (vests.length === 0) return null
  const hiddenCount = vests.length - MAX_VESTS_IN_ROW

  return (
    <span className="flex items-center gap-1">
      <span className="sr-only">Coletes: {vests.map(({ name }) => name).join(", ")}</span>
      {vests.slice(0, MAX_VESTS_IN_ROW).map(({ hex }) => (
        <Vest key={hex} hex={hex} size="sm" />
      ))}
      {hiddenCount > 0 ? (
        <span aria-hidden="true" className="font-num text-sm font-semibold text-muted-foreground">
          +{hiddenCount}
        </span>
      ) : null}
    </span>
  )
}

function CourtsLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-2">
      <Skeleton className="h-5 w-16" />
      <div className="flex flex-col rounded-xl bg-surface">
        {Array.from({ length: 2 }, (_, index) => (
          <div key={index} className="flex h-16 items-center gap-3 px-4">
            <Skeleton className="size-5 rounded-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
