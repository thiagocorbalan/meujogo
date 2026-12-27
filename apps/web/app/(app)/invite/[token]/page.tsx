import { InviteScreen } from "../../../../features/invite/invite-screen"

export default async function Page({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params

  return <InviteScreen key={token} token={token} />
}
