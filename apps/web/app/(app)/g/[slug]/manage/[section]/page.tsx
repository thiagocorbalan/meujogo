import { notFound } from "next/navigation"
import { tabPath } from "../../../../../../features/group-shell/tabs"
import { UpcomingScreen } from "../../../../../../features/group-shell/upcoming-screen"

const TITLES = new Map([
  ["players", "Jogadores"],
  ["members", "Membros"],
  ["settings", "Configuração"],
  ["identity", "Identidade"],
  ["courts", "Quadras"],
])

export default async function Page({ params }: PageProps<"/g/[slug]/manage/[section]">) {
  const { slug, section } = await params
  const title = TITLES.get(section)
  if (!title) notFound()

  return <UpcomingScreen title={title} parentPath={tabPath(slug, "group")} />
}
