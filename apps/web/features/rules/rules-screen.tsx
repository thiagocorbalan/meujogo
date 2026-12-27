"use client"

import { useEffect, useRef } from "react"
import type { GroupRules, GroupSummary } from "@meujogo/shared"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { RulesText } from "@meujogo/ui/components/mj/rules-text"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Card, CardContent } from "@meujogo/ui/components/ui/card"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAccess } from "../access/access-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { rulesEditPath } from "./rules-paths"
import { markRulesSeen, rulesQuery } from "./rules-queries"

export function RulesScreen() {
  const { group } = useCurrentGroup()

  return group ? <GroupRulesReading key={group.slug} group={group} /> : null
}

function GroupRulesReading({ group: { slug, role } }: { group: GroupSummary }) {
  const router = useRouter()
  const { reload: reloadAccess } = useAccess()
  const { data, error, refetch } = useQuery(rulesQuery(slug))
  useMarkSeen(slug, data)
  const canManage = isAdminRole(role)
  const rules = data?.rules

  function retry() {
    reloadAccess()
    void refetch()
  }

  return (
    <DetailScreen
      title="Regras"
      subtitle={rules ? <VersionLine version={rules.version} updatedAt={rules.updatedAt} /> : undefined}
      parentPath={tabPath(slug, "group")}
      action={
        rules && canManage ? (
          <HeaderButton icon={iconPath("edit")} label="Editar regras" onClick={() => router.push(rulesEditPath(slug))} />
        ) : undefined
      }
    >
      {rules ? (
        <Card>
          <CardContent>
            <RulesText markdown={rules.contentMd} />
          </CardContent>
        </Card>
      ) : data ? (
        <EmptyScreen
          title="O grupo ainda não tem regras."
          action={
            canManage ? (
              <Link href={rulesEditPath(slug)} className={buttonVariants()}>
                Escrever as regras
              </Link>
            ) : undefined
          }
        />
      ) : error ? (
        <LoadError onRetry={retry} />
      ) : (
        <RulesLoading />
      )}
    </DetailScreen>
  )
}

/** Tells the API, once for each version, that the one on the screen was opened. */
function useMarkSeen(slug: string, data: GroupRules | undefined) {
  const queryClient = useQueryClient()
  const markedVersion = useRef<number>(null)
  const newVersion = data?.hasUnseenVersion ? data.rules?.version : undefined

  useEffect(() => {
    if (newVersion === undefined || markedVersion.current === newVersion) return
    markedVersion.current = newVersion
    void markRulesSeen(queryClient, slug, newVersion)
  }, [queryClient, slug, newVersion])
}

const DAY_AND_MONTH = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" })

function VersionLine({ version, updatedAt }: { version: number; updatedAt: string }) {
  return (
    <>
      Versão <span className="font-num font-semibold">{version}</span> ·{" "}
      <time dateTime={updatedAt} className="font-num font-semibold">
        {DAY_AND_MONTH.format(new Date(updatedAt))}
      </time>
    </>
  )
}

function RulesLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="mt-3 h-6 w-40" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  )
}
