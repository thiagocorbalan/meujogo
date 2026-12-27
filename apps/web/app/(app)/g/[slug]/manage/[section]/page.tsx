import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { MANAGE_SECTIONS } from "../../../../../../features/group-shell/manage-sections"
import { tabPath } from "../../../../../../features/group-shell/tabs"
import { UpcomingScreen } from "../../../../../../features/group-shell/upcoming-screen"

type Props = PageProps<"/g/[slug]/manage/[section]">

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const known = findSection((await params).section)
  // An undefined title would erase the one of the app.
  return known ? { title: known.title } : {}
}

export default async function Page({ params }: Props) {
  const { slug, section } = await params
  const known = findSection(section)
  if (!known) notFound()

  return <UpcomingScreen title={known.title} parentPath={tabPath(slug, "group")} />
}

function findSection(section: string) {
  return MANAGE_SECTIONS.find(({ id }) => id === section)
}
