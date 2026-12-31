import { useEffect, useRef, useState } from "react"
import type { GroupSummary } from "@meujogo/shared"
import Link from "next/link"
import { Icon } from "@meujogo/ui/components/icon"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { errorText, isSessionOver } from "../../lib/api-client"
import { accessQuery } from "../access/access-query"
import { readLastGroup } from "../access/last-group"
import { SaveButton } from "../forms/save-button"
import { EmptyScreen } from "../group-shell/empty-screen"
import { groupLimitQuery, joinProWaitlist } from "./group-limit"

type GroupLimitBlockProps = {
  accountId: string
  groups: readonly GroupSummary[]
  onWaitlist: boolean
}

/** Takes the place of the flow for who cannot own another group. */
export function GroupLimitBlock({ accountId, groups, onWaitlist }: GroupLimitBlockProps) {
  const [lastGroup] = useState(readLastGroup)
  const group = groups.find(({ id }) => id === lastGroup) ?? groups.find(({ role }) => role === "owner") ?? groups[0]

  return (
    <EmptyScreen
      title="O 2º grupo faz parte do plano Pro, que chega em breve"
      description="Você pode participar de quantos grupos quiser. Para ser dono de mais de um, é com o Pro."
      action={
        <>
          <ProWaitlist accountId={accountId} hasJoined={onWaitlist} />
          {group ? (
            <Link href={`/g/${group.slug}`} replace className={buttonVariants({ variant: "link" })}>
              Voltar para o grupo
            </Link>
          ) : null}
        </>
      }
    />
  )
}

function ProWaitlist({ accountId, hasJoined }: { accountId: string; hasJoined: boolean }) {
  const queryClient = useQueryClient()
  // Read at the moment of a tap, because a second one can come before the screen is drawn again.
  const isJoining = useRef(false)
  const { mutate, isPending } = useMutation({
    mutationFn: () => joinProWaitlist(queryClient, accountId),
    networkMode: "always",
  })

  const joinedRef = useRef<HTMLParagraphElement>(null)
  const hadJoined = useRef(hasJoined)
  useEffect(() => {
    if (hadJoined.current === hasJoined) return
    hadJoined.current = hasJoined
    // The button goes away, and the focus with it.
    if (document.activeElement === document.body) joinedRef.current?.focus()
  }, [hasJoined])

  function join() {
    if (isJoining.current) return
    isJoining.current = true
    mutate(undefined, {
      onSuccess: () =>
        queryClient.setQueryData(groupLimitQuery.queryKey, (limit) => limit && { ...limit, onWaitlist: true }),
      onError: (error) => {
        isJoining.current = false
        // There is nothing here to lose, so the person goes to the sign-in and comes back.
        if (isSessionOver(error)) void queryClient.invalidateQueries({ queryKey: accessQuery.queryKey })
        else if (!(error instanceof AccountChangedError)) toast.error(errorText(error))
      },
    })
  }

  return hasJoined ? (
    <p
      ref={joinedRef}
      tabIndex={-1}
      className="rounded-sm text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <Icon path={iconPath("success")} className="mr-2 inline size-5 align-text-bottom text-success-ink" />
      Pronto, a gente te avisa quando o Pro chegar.
    </p>
  ) : (
    <SaveButton className="w-full" isSaving={isPending} onClick={join}>
      Quero receber o aviso
    </SaveButton>
  )
}
