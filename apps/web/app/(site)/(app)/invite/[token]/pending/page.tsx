import type { Metadata } from "next"
import { InvitePendingScreen } from "../../../../../../features/invite/invite-pending-screen"

export const metadata: Metadata = { title: "Pedido de entrada" }

export default async function Page({ params, searchParams }: PageProps<"/invite/[token]/pending">) {
  const [{ token }, { group }] = await Promise.all([params, searchParams])

  return <InvitePendingScreen token={token} groupId={typeof group === "string" && group ? group : null} />
}
