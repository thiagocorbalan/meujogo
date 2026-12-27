"use client"

import { useEffect, useRef, useState } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { RulesText } from "@meujogo/ui/components/mj/rules-text"
import { Alert, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { Card, CardContent } from "@meujogo/ui/components/ui/card"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { errorText } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { LoadingScreen } from "../access/loading-spinner"
import { SaveButton } from "../forms/save-button"
import { isPreviousScreen } from "../group-shell/screen-history"
import { ClosedInviteInApp } from "./closed-invite-in-app"
import { useInviteFlow, type Choice } from "./invite-flow"
import { InviteFrame } from "./invite-frame"
import { invitePath } from "./invite-paths"
import {
  closedReasonOf,
  codeOf,
  inviteOptionsQuery,
  isJoining,
  openOptionsOf,
  settledOf,
  useJoin,
  type OpenOptions,
} from "./invite-queries"
import { sendErrorText } from "./send-error-text"
import { SettledInvite } from "./settled-invite"

export function InviteRulesScreen({ token }: { token: string }) {
  const { access } = useAccess()
  const { choice } = useInviteFlow()
  if (access.status !== "signed_in") return null

  return choice ? (
    <RulesToAccept token={token} email={access.account.email} choice={choice} />
  ) : (
    <BackToChoice token={token} />
  )
}

function RulesToAccept({ token, email, choice }: { token: string; email: string; choice: Choice }) {
  // Read again only by an answer to a tap, so that the text never changes under who is about to agree with it.
  const options = useQuery({
    ...inviteOptionsQuery(token),
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const join = useJoin(token, email)
  const settled = join.data ?? (options.isFetchedAfterMount ? settledOf(options.data) : null)
  const closed = closedReasonOf(options.error) ?? closedReasonOf(join.error)
  const openOptions = options.data && openOptionsOf(options.data)

  if (settled) return <SettledInvite token={token} settled={settled} />
  if (closed) return <ClosedInviteInApp reason={closed} token={token} />
  if (openOptions?.situation === "visitor" && openOptions.rules && codeOf(join.error) !== "account_name_required") {
    return <RulesReading token={token} group={openOptions.group} rules={openOptions.rules} choice={choice} join={join} />
  }
  if (options.isPending) return <LoadingScreen />
  // The choice is still marked there, and what is missing gets asked again.
  return <BackToChoice token={token} />
}

type Visitor = Extract<OpenOptions, { situation: "visitor" }>
type Rules = NonNullable<Visitor["rules"]>

type RulesReadingProps = {
  token: string
  group: Visitor["group"]
  rules: Rules
  choice: Choice
  join: ReturnType<typeof useJoin>
}

function RulesReading({ token, group, rules, choice, join }: RulesReadingProps) {
  const queryClient = useQueryClient()
  const { setChoice } = useInviteFlow()
  const goBack = useGoToChoice(token)
  const [firstVersion] = useState(rules.version)
  const hasChanged = rules.version !== firstVersion

  useEffect(() => {
    if (!hasChanged) return
    window.scrollTo(0, 0)
    document.querySelector("h1")?.focus({ preventScroll: true })
  }, [hasChanged, rules.version])

  function accept() {
    if (isJoining(queryClient, token)) return
    join.mutate(
      { choice, acceptedRulesVersion: rules.version },
      {
        onError: (error) => {
          if (codeOf(error) !== "player_already_claimed") return
          toast.error(errorText(error))
          setChoice(null)
        },
      }
    )
  }

  // The notice on top already says it, once there is a new text to read.
  const isSaidOnTop = hasChanged && codeOf(join.error) === "rules_changed"

  return (
    <InviteFrame
      title="Regras do grupo"
      subtitle={group.name}
      onBack={goBack}
      footer={
        <ActionBar>
          {join.error && !isSaidOnTop ? <ErrorMessage>{sendErrorText(join.error)}</ErrorMessage> : null}
          <SaveButton isSaving={join.isPending} onClick={accept}>
            Li e concordo
          </SaveButton>
        </ActionBar>
      }
    >
      {hasChanged ? (
        <Alert key={rules.version}>
          <Icon path={iconPath("info")} />
          <AlertTitle>As regras do grupo mudaram. Lê de novo antes de entrar.</AlertTitle>
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">Lê com calma: é o combinado da turma.</p>
      <Card>
        <CardContent>
          <RulesText markdown={rules.contentMd} />
        </CardContent>
      </Card>
    </InviteFrame>
  )
}

function BackToChoice({ token }: { token: string }) {
  const goBack = useGoToChoice(token)
  const hasLeft = useRef(false)

  useEffect(() => {
    if (hasLeft.current) return
    hasLeft.current = true
    goBack()
  })

  return <LoadingScreen />
}

/** Without leaving two entries of the same screen in the history. */
function useGoToChoice(token: string): () => void {
  const router = useRouter()
  const path = invitePath(token)

  return () => {
    if (isPreviousScreen(path)) router.back()
    else router.replace(path)
  }
}
