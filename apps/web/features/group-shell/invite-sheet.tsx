import { useEffect, useRef, useState } from "react"
import type { GroupInvite, GroupSettings } from "@meujogo/shared"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { InviteLinkCard } from "@meujogo/ui/components/mj/invite-link-card"
import { SwitchField } from "@meujogo/ui/components/mj/switch-field"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { groupInviteQuery, isCreatingInvite, useCreateInvite } from "../invite/group-invite-queries"
import { invitePath } from "../invite/invite-paths"
import { isSavingSettings, settingsQuery, useRequireApproval } from "../settings/settings-queries"

type InviteSheetProps = { slug: string; open: boolean; onOpenChange: (open: boolean) => void }

/** For the owner and the admins only. */
export function InviteSheet({ slug, open, onOpenChange }: InviteSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl gap-0 overflow-hidden">
        <SheetHeader className="pr-14">
          <SheetTitle>Convidar para o grupo</SheetTitle>
          <SheetDescription>
            Manda no grupo do WhatsApp. Quem abrir escolhe o próprio nome na lista.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <InviteTools slug={slug} />
        </div>
      </SheetContent>
    </Sheet>
  )
}

function InviteTools({ slug }: { slug: string }) {
  const { access } = useAccess()
  const invite = useQuery(groupInviteQuery(slug))
  const settings = useQuery({ ...settingsQuery(slug), staleTime: 0 })
  const accountId = access.status === "signed_in" ? access.account.id : ""
  const missing = [invite, settings].filter(({ data }) => data === undefined)

  if (invite.data !== undefined && settings.data) {
    return (
      <>
        <InviteLink slug={slug} accountId={accountId} invite={invite.data} />
        <ApprovalSwitch slug={slug} accountId={accountId} settings={settings.data} />
      </>
    )
  }
  if (missing.some(({ isError }) => isError)) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorMessage>Não deu para carregar o convite.</ErrorMessage>
        <SaveButton
          variant="secondary"
          isSaving={missing.some(({ isFetching }) => isFetching)}
          onClick={() => missing.forEach(({ refetch }) => void refetch())}
        >
          Tentar de novo
        </SaveButton>
      </div>
    )
  }
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-3">
      <Skeleton className="h-input rounded-lg" />
      <Skeleton className="h-button rounded-full" />
      <Skeleton className="h-button rounded-full" />
    </div>
  )
}

type InviteLinkProps = { slug: string; accountId: string; invite: GroupInvite["invite"] }

function InviteLink({ slug, accountId, invite }: InviteLinkProps) {
  const queryClient = useQueryClient()
  const cardRef = useRef<HTMLDivElement>(null)
  const creation = useCreateInvite(slug, accountId)
  const [isAsking, setIsAsking] = useState(false)
  const hasInvite = invite !== null
  const hadInvite = useRef(hasInvite)

  useEffect(() => {
    // The button that made the link gives its place, and the focus, to it.
    if (hasInvite && !hadInvite.current) cardRef.current?.querySelector("input")?.focus()
    hadInvite.current = hasInvite
  }, [hasInvite])

  function create(replaced: string | null) {
    if (isCreatingInvite(queryClient, slug)) return
    creation.mutate(replaced, {
      onSuccess: () => {
        if (replaced === null) return
        setIsAsking(false)
        toast.success("Link novo gerado.")
      },
    })
  }

  if (!invite) {
    return (
      <div className="flex flex-col gap-3">
        {creation.error ? <SaveFailure error={creation.error} /> : null}
        <SaveButton isSaving={creation.isPending} onClick={() => create(null)}>
          Gerar link
        </SaveButton>
      </div>
    )
  }

  const url = window.location.origin + invitePath(invite.token)
  return (
    <div ref={cardRef}>
      <InviteLinkCard
        url={url}
        shareHref={`https://wa.me/?text=${encodeURIComponent(url)}`}
        onCopy={() => void copy(url)}
        onReplace={() => {
          creation.reset()
          setIsAsking(true)
        }}
      />
      <AlertDialog open={isAsking} onOpenChange={(open) => (open || creation.isPending ? undefined : setIsAsking(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Gerar um link novo?</AlertDialogTitle>
            <AlertDialogDescription>O link atual para de funcionar na hora.</AlertDialogDescription>
          </AlertDialogHeader>
          {creation.error ? <SaveFailure error={creation.error} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={creation.isPending}>Cancelar</AlertDialogCancel>
            <SaveButton isSaving={creation.isPending} onClick={() => create(invite.token)}>
              Gerar link novo
            </SaveButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link copiado.")
  } catch {
    toast.error("Não deu para copiar. Toque no link e copie por lá.")
  }
}

function ApprovalSwitch({ slug, accountId, settings }: { slug: string; accountId: string; settings: GroupSettings }) {
  const queryClient = useQueryClient()
  const change = useRequireApproval(slug, accountId)

  return (
    <div className="flex flex-col gap-2">
      {/* Not disabled while it saves, or it would lose the keyboard focus. */}
      <SwitchField
        label="Aprovar quem entra"
        description="Novos membros esperam você liberar."
        isOn={change.isPending ? change.variables : settings.requiresApproval}
        onChange={(isOn) => {
          if (!isSavingSettings(queryClient, slug)) change.mutate(isOn)
        }}
      />
      {change.error ? <SaveFailure error={change.error} /> : null}
    </div>
  )
}
