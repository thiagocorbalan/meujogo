import { InvitePendingScreen } from "../../../../../features/invite/invite-pending-screen"

export default async function Page({ params, searchParams }: PageProps<"/invite/[token]/pending">) {
  const [{ token }, { group }] = await Promise.all([params, searchParams])

  return <InvitePendingScreen token={token} groupId={typeof group === "string" && group ? group : null} />
}
