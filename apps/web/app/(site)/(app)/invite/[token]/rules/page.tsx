import type { Metadata } from "next"
import { InviteRulesScreen } from "../../../../../../features/invite/invite-rules-screen"

export const metadata: Metadata = { title: "Regras do grupo" }

export default async function Page({ params }: PageProps<"/invite/[token]/rules">) {
  const { token } = await params

  return <InviteRulesScreen token={token} />
}
