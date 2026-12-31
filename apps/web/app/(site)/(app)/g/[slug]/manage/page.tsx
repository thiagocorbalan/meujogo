import type { Metadata } from "next"
import { GroupHome } from "../../../../../../features/group-shell/group-home"

export const metadata: Metadata = { title: "Grupo" }

export default function Page() {
  return <GroupHome />
}
