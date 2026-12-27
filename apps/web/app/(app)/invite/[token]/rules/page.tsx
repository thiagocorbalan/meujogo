import { InviteRulesScreen } from "../../../../../features/invite/invite-rules-screen"

export default async function Page({ params }: PageProps<"/invite/[token]/rules">) {
  const { token } = await params

  return <InviteRulesScreen token={token} />
}
