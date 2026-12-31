"use client"

import { useEffect, useEffectEvent, useId, useState } from "react"
import {
  countGroupRulesCharacters,
  isBlank,
  MAX_GROUP_RULES,
  saveGroupRulesRequestSchema,
  type GroupSummary,
} from "@meujogo/shared"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { isBlankRules } from "@meujogo/ui/lib/rules-markdown"
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { warnAccountChanged, warnMaybeSaved } from "../../lib/account-notice"
import { fieldErrorsOf } from "../../lib/api-client"
import { isAnotherSignedIn, useAccess } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { isPreviousScreen } from "../group-shell/screen-history"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { ClearRulesDialog } from "./clear-rules-dialog"
import { rulesPath } from "./rules-paths"
import { isSavingRules, rulesQuery, UNSAVED_RULES_TEXT, useSaveRules } from "./rules-queries"

/** The editor is heavy, so only this screen loads it. As a query, a failed download can be tried again. */
const editorQuery = queryOptions({
  queryKey: ["rules-editor"],
  queryFn: async () => (await import("@meujogo/ui/components/mj/rules-editor")).RulesEditor,
  networkMode: "always",
  staleTime: Infinity,
  retry: 1,
})

export function RulesEditScreen() {
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <GroupRulesEditing key={group.slug} group={group} accountId={signedIn.account.id} />
  ) : null
}

function GroupRulesEditing({ group: { slug, role }, accountId }: { group: GroupSummary; accountId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { reload: reloadAccess } = useAccess()
  const errorId = useId()
  const [read, setRead] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [isLeaving, setIsLeaving] = useState(false)
  const [isAskingToClear, setIsAskingToClear] = useState(false)
  const canManage = isAdminRole(role)
  // Another read has nothing to give who is writing, and a refused one would take the screen away.
  const rules = useQuery({
    ...rulesQuery(slug),
    enabled: canManage && draft === null,
    // The text in the cache can be older than what another admin just saved.
    ...(read === null ? { staleTime: 0 } : {}),
  })
  const editor = useQuery({ ...editorQuery, enabled: canManage })
  const save = useSaveRules(slug, accountId)

  if (draft === null && rules.isSuccess && rules.isFetchedAfterMount) {
    const latest = rules.data.rules?.contentMd ?? ""
    if (latest !== read) setRead(latest)
  }
  const saved = read ?? ""
  const text = draft ?? saved
  const content = contentOf(text)
  const isChanged = text !== saved && content !== saved
  const isClearing = isChanged && content === ""
  const count = countGroupRulesCharacters(content)
  const isTooLong = count > MAX_GROUP_RULES
  const guard = useLeaveGuard(isChanged)
  const problem = isTooLong ? problemOf(content) : (fieldErrorsOf(save.error).contentMd ?? null)
  const readingPath = rulesPath(slug)

  const warnLostText = useEffectEvent((writer: string) => {
    // Once saved, the text only waits for the next screen.
    if (isLeaving || !isChanged || !isAnotherSignedIn(queryClient, writer)) return
    if (save.isPending) warnMaybeSaved()
    else warnAccountChanged(UNSAVED_RULES_TEXT)
  })
  // Another account takes this screen away, with what was typed on it.
  useEffect(() => () => warnLostText(accountId), [accountId])

  function edit(markdown: string) {
    setDraft(markdown === saved ? null : markdown)
    if (save.error) save.reset()
  }

  function submit() {
    if (isClearing) setIsAskingToClear(true)
    else send()
  }

  function send() {
    setIsAskingToClear(false)
    if (!isChanged || isTooLong || isLeaving || isSavingRules(queryClient, slug)) return
    save.mutate(saveGroupRulesRequestSchema.parse({ contentMd: content }), {
      onSuccess: () => {
        setIsLeaving(true)
        guard.release()
        toast.success(isClearing ? "Regras apagadas." : "Regras salvas. A turma vai ver o aviso.")
        if (isPreviousScreen(readingPath)) router.back()
        else router.replace(readingPath)
      },
    })
  }

  function retry() {
    reloadAccess()
    if (rules.error) void rules.refetch()
    if (editor.error) void editor.refetch()
  }

  // Losing the role does not take away what was typed.
  if (!canManage && !isChanged) {
    return (
      <DetailScreen title="Editar regras" parentPath={readingPath}>
        <EmptyScreen
          title="Só quem é admin edita as regras."
          action={
            <Link href={readingPath} replace className={buttonVariants()}>
              Ver regras
            </Link>
          }
        />
      </DetailScreen>
    )
  }

  const Editor = editor.data
  const isReady = Editor !== undefined && read !== null
  return (
    <DetailScreen
      title="Editar regras"
      parentPath={readingPath}
      onLeave={guard.onLeave}
      footer={
        isReady ? (
          <ActionBar>
            {problem ? (
              <ErrorMessage id={errorId}>{problem}</ErrorMessage>
            ) : save.error ? (
              <SaveFailure error={save.error} />
            ) : null}
            {!canManage ? (
              <ErrorMessage>
                Você não é mais admin. O que você escreveu continua aqui, mas só um admin pode salvar.
              </ErrorMessage>
            ) : null}
            <SaveButton
              isSaving={save.isPending || isLeaving}
              disabled={!isChanged || isTooLong || !canManage}
              onClick={submit}
            >
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      {isReady ? (
        <Editor
          value={text}
          onChange={edit}
          count={count}
          limit={MAX_GROUP_RULES}
          errorId={problem ? errorId : undefined}
          readOnly={save.isPending || isLeaving}
        />
      ) : rules.error || editor.error ? (
        <LoadError onRetry={retry} />
      ) : (
        <EditorLoading />
      )}
      <ClearRulesDialog open={isAskingToClear} onCancel={() => setIsAskingToClear(false)} onConfirm={send} />
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

/** What the group reads: a text that shows nothing, such as an empty list, is no text. */
function contentOf(text: string): string {
  return isBlank(text) || isBlankRules(text) ? "" : text
}

function problemOf(content: string): string | null {
  return saveGroupRulesRequestSchema.safeParse({ contentMd: content }).error?.issues[0]?.message ?? null
}

function EditorLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Skeleton className="h-10 w-20 rounded-full" />
        <Skeleton className="h-10 w-28 rounded-full" />
      </div>
      <Skeleton className="h-12 rounded-xl" />
      <Skeleton className="h-[50svh] rounded-xl" />
    </div>
  )
}
