import { notFound } from "next/navigation"
import { MANAGE_SECTIONS } from "../../../../../../features/group-shell/manage-sections"
import { tabPath } from "../../../../../../features/group-shell/tabs"
import { UpcomingScreen } from "../../../../../../features/group-shell/upcoming-screen"

export default async function Page({ params }: PageProps<"/g/[slug]/manage/[section]">) {
  const { slug, section } = await params
  const known = MANAGE_SECTIONS.find(({ id }) => id === section)
  if (!known) notFound()

  return <UpcomingScreen title={known.title} parentPath={tabPath(slug, "group")} />
}
