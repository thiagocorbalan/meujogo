import { useEffect } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { LoadingScreen } from "../access/loading-spinner"
import { LoadError } from "../group-shell/load-error"
import { InviteFrame } from "./invite-frame"
import { invitePendingPath } from "./invite-paths"
import { prepareGroup, type Settled } from "./invite-queries"

/** On the way to the group or to the wait, for who has nothing left to choose. */
export function SettledInvite({ token, settled }: { token: string; settled: Settled }) {
  return settled.status === "active" ? (
    <GroupEntry slug={settled.slug} />
  ) : (
    <WaitEntry path={invitePendingPath(token, settled.groupId)} />
  )
}

export function GroupEntry({ slug }: { slug: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { mutate, isError } = useMutation({
    mutationFn: () => prepareGroup(queryClient, slug),
    networkMode: "always",
    onSuccess: (isSignedIn) => {
      if (isSignedIn) router.replace(`/g/${slug}`)
    },
  })

  useEffect(() => mutate(), [mutate, slug])

  if (!isError) return <LoadingScreen />
  return (
    <InviteFrame title="Convite">
      <LoadError onRetry={() => mutate()} />
    </InviteFrame>
  )
}

function WaitEntry({ path }: { path: string }) {
  const router = useRouter()

  useEffect(() => router.replace(path), [router, path])

  return <LoadingScreen />
}
