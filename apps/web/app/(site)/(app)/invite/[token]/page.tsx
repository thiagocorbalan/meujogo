import type { Metadata } from "next"
import { InviteScreen } from "../../../../../features/invite/invite-screen"

export const metadata: Metadata = { title: "Convite" }

export default async function Page({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params

  return <InviteScreen key={token} token={token} />
}
