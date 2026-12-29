"use client"

import { useRef, useState } from "react"
import type { GroupSummary, Member } from "@meujogo/shared"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { Button } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { InviteSheet } from "../group-shell/invite-sheet"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole, ROLE_LABELS } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { joinRequestsQuery } from "./join-request-queries"
import { JoinRequests } from "./join-requests"
import { MemberAvatar } from "./member-avatar"
import { optionsFor } from "./member-options"
import { membersQuery } from "./member-queries"
import { MemberSheet } from "./member-sheet"
import { memberName, playerLine } from "./member-texts"

export function MembersScreen() {
  const { group } = useCurrentGroup()

  return group ? <GroupMembers group={group} /> : null
}

function GroupMembers({ group }: { group: GroupSummary }) {
  const { reload: reloadAccess } = useAccess()
  const { data: members, error, refetch } = useQuery(membersQuery(group.slug))
  const requests = useQuery({ ...joinRequestsQuery(group.slug), enabled: isAdminRole(group.role) })
  const [isInviting, setIsInviting] = useState(false)
  const canInvite = isAdminRole(group.role)
  const hasRequests = canInvite && requests.data !== undefined && requests.data.length > 0
  const isAlone = members?.length === 1 && canInvite && requests.isSuccess && !hasRequests
  const invite = () => setIsInviting(true)

  function retry() {
    reloadAccess()
    void refetch()
  }

  return (
    <DetailScreen
      title="Membros"
      subtitle={members ? <MemberCount count={members.length} /> : undefined}
      action={canInvite ? <HeaderButton icon={iconPath("invite")} label="Convidar para o grupo" onClick={invite} /> : undefined}
      parentPath={tabPath(group.slug, "group")}
    >
      {members ? (
        <div className="flex flex-1 flex-col gap-6">
          {canInvite ? <JoinRequests slug={group.slug} requests={requests} /> : null}
          <MembersList title={hasRequests ? "Membros" : undefined} group={group} members={members} />
          {isAlone ? (
            <EmptyScreen
              title="Só você no grupo por enquanto."
              action={<Button onClick={invite}>Convidar para o grupo</Button>}
            />
          ) : null}
        </div>
      ) : error ? (
        <LoadError onRetry={retry} />
      ) : (
        <MembersLoading />
      )}
      {canInvite ? <InviteSheet slug={group.slug} open={isInviting} onOpenChange={setIsInviting} /> : null}
    </DetailScreen>
  )
}

function MemberCount({ count }: { count: number }) {
  return (
    <>
      <span className="font-num font-semibold">{count}</span> {count === 1 ? "membro" : "membros"}
    </>
  )
}

type MembersListProps = {
  /** Only next to another list, because the screen already has this title. */
  title?: string
  group: GroupSummary
  members: readonly Member[]
}

function MembersList({ title, group, members }: MembersListProps) {
  const listRef = useRef<HTMLElement>(null)
  const [opened, setOpened] = useState<{ id: string | null; isOpen: boolean }>({ id: null, isOpen: false })

  return (
    <section
      ref={listRef}
      tabIndex={-1}
      aria-label="Lista de membros"
      className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <ListGroup title={title}>
        {members.map((member) => {
          const canOpen = optionsFor(group.role, member, members) !== null
          return (
            <ListRow
              key={member.id}
              height="tall"
              start={<MemberAvatar member={member} />}
              title={memberName(member)}
              meta={playerLine(member)}
              end={<StatusChip>{ROLE_LABELS[member.role]}</StatusChip>}
              chevron={canOpen}
              onClick={canOpen ? () => setOpened({ id: member.id, isOpen: true }) : undefined}
            />
          )
        })}
      </ListGroup>
      <MemberSheet
        group={group}
        members={members}
        memberId={opened.id}
        isOpen={opened.isOpen}
        onClose={() => setOpened((current) => ({ ...current, isOpen: false }))}
        listRef={listRef}
      />
    </section>
  )
}

function MembersLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col rounded-xl bg-surface">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex h-16 items-center gap-3 px-4">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-40" />
          </div>
          <Skeleton className="h-7 w-20 rounded-full" />
        </div>
      ))}
    </div>
  )
}
