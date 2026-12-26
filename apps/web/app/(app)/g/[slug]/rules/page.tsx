import { tabPath } from "../../../../../features/group-shell/tabs"
import { UpcomingScreen } from "../../../../../features/group-shell/upcoming-screen"

export default async function Page({ params }: PageProps<"/g/[slug]/rules">) {
  const { slug } = await params

  return <UpcomingScreen title="Regras" parentPath={tabPath(slug, "group")} />
}
