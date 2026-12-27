import type { Metadata } from "next"
import { InviteFlowProvider } from "../../../../features/invite/invite-flow"

export const metadata: Metadata = { title: "Convite", robots: { index: false, follow: false } }

export default async function InviteLayout({ params, children }: LayoutProps<"/invite/[token]">) {
  const { token } = await params

  return <InviteFlowProvider key={token}>{children}</InviteFlowProvider>
}
